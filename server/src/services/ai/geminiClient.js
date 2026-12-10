/**
 * Google Gemini adapter (REST, no SDK) with the same interface as the Claude adapter:
 *   generateJSON({ system, content, jsonSchema, zodSchema, maxTokens })
 *   chat({ system, messages, maxTokens })
 *
 * `content` / `messages` use the same block format the rest of the app already produces
 * ({type:'text'} and {type:'image', source:{media_type, data}}), converted here to Gemini parts.
 * JSON mode is used and the target JSON schema is included in the instructions; every result is
 * re-validated with zod (with one automatic retry) so malformed output never reaches the app.
 *
 * Configure with GEMINI_API_KEY (free tier available at https://aistudio.google.com) and
 * optionally GEMINI_MODEL (default: gemini-3.5-flash-lite). Free-tier models are sometimes
 * overloaded (HTTP 503), so a request is retried and then falls back to GEMINI_FALLBACK_MODELS.
 */
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const isConfigured = () => Boolean(env.ai.gemini.apiKey);

/** Anthropic-style content (string | blocks[]) -> Gemini parts[] */
function toParts(content) {
  if (typeof content === 'string') return [{ text: content }];
  return content.map((b) => {
    if (b.type === 'text') return { text: b.text };
    if (b.type === 'image' && b.source?.type === 'base64') return { inlineData: { mimeType: b.source.media_type, data: b.source.data } };
    throw new ApiError(500, `Unsupported content block for Gemini: ${b.type}`, 'AI_BAD_REQUEST');
  });
}

function mapHttpError(status, body, model = env.ai.gemini.model) {
  const msg = body?.error?.message || '';
  if (status === 400 && /api key/i.test(msg)) return ApiError.unavailable('The Gemini API key is invalid.', 'AI_MISCONFIGURED');
  if (status === 401 || status === 403) return ApiError.unavailable('The Gemini API key is invalid or lacks permission.', 'AI_MISCONFIGURED');
  if (status === 404) return ApiError.unavailable(`Gemini model "${model}" is not available. Check GEMINI_MODEL.`, 'AI_MISCONFIGURED');
  if (status === 429) return new ApiError(429, 'The free AI quota is used up for now. Please wait a minute and try again.', 'AI_RATE_LIMITED');
  if (status === 400) return new ApiError(502, 'The AI service rejected the request.', 'AI_BAD_REQUEST');
  if (status >= 500) return ApiError.unavailable('The free AI service is busy right now. Please try again in a moment.', 'AI_UNAVAILABLE');
  return new ApiError(502, 'The AI service returned an error.', 'AI_ERROR');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One HTTP call to one model. Throws ApiError; `retryable` marks overload/timeout/missing-model errors. */
async function callModel(model, body, timeoutMs) {
  let res;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.ai.gemini.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const e = err.name === 'TimeoutError' || err.name === 'AbortError'
      ? new ApiError(504, 'The AI service took too long to respond. Please try again.', 'AI_TIMEOUT')
      : ApiError.unavailable('Could not reach the AI service.', 'AI_UNAVAILABLE');
    e.retryable = true;
    throw e;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = mapHttpError(res.status, data, model);
    e.retryable = res.status >= 500 || res.status === 404;
    throw e;
  }
  return data;
}

async function generate({ system, contents, maxTokens = 4000, json = false }) {
  if (!isConfigured()) throw ApiError.unavailable('AI features are not configured on this server. Set GEMINI_API_KEY (see README) - manual options are still available.', 'AI_NOT_CONFIGURED');
  const body = {
    contents,
    generationConfig: {
      // Thinking tokens count toward the output limit on current Gemini models, so leave headroom.
      maxOutputTokens: Math.max(8192, maxTokens * 2),
      temperature: json ? 0.4 : 0.7,
      ...(json ? { responseMimeType: 'application/json' } : {}),
    },
  };
  if (system) body.systemInstruction = { parts: [{ text: system }] };

  // Free-tier models are often briefly overloaded (503) and capacity differs per model, so rotate
  // through the main model and the fallbacks with a growing back-off until the overall deadline.
  const { model, fallbackModels } = env.ai.gemini;
  const models = [...new Set([model, ...fallbackModels])];
  const deadline = Date.now() + env.ai.timeoutMs;
  let data;
  let lastErr;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const remaining = deadline - Date.now();
    if (remaining < 4000) break;
    // main, main, then rotate through every model
    const m = attempt < 2 ? model : models[(attempt - 1) % models.length];
    try {
      data = await callModel(m, body, Math.min(remaining, 25000));
      break;
    } catch (err) {
      lastErr = err;
      if (!err.retryable) throw err;
      await sleep(Math.min(4000, 600 * (attempt + 1)));
    }
  }
  if (!data) throw lastErr || new ApiError(504, 'The AI service took too long to respond. Please try again.', 'AI_TIMEOUT');

  if (data.promptFeedback?.blockReason) throw new ApiError(422, 'The AI declined this request. Try rephrasing it.', 'AI_REFUSED');
  const cand = data.candidates?.[0];
  const reason = cand?.finishReason;
  if (['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'].includes(reason)) throw new ApiError(422, 'The AI declined this request. Try rephrasing it.', 'AI_REFUSED');
  if (reason === 'MAX_TOKENS') throw new ApiError(502, 'The AI response was cut off. Please try again.', 'AI_TRUNCATED');
  const text = (cand?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('').trim();
  if (!text) throw new ApiError(502, 'The AI returned an empty response.', 'AI_INVALID_RESPONSE');
  return text;
}

const stripFences = (t) => t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();

async function generateJSON({ system, content, jsonSchema, zodSchema, maxTokens = 8000 }) {
  const instructions = `${system}\n\nRespond ONLY with a single JSON object (no markdown, no commentary) that conforms to this JSON Schema:\n${JSON.stringify(jsonSchema)}`;
  const contents = [{ role: 'user', parts: toParts(content) }];
  let lastIssues = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const text = await generate({ system: instructions, contents, maxTokens, json: true });
    let data;
    try {
      data = JSON.parse(stripFences(text));
    } catch {
      lastIssues = [{ path: '', message: 'Response was not valid JSON' }];
      continue;
    }
    const parsed = zodSchema.safeParse(data);
    if (parsed.success) return parsed.data;
    lastIssues = parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join('.'), message: i.message }));
    if (!env.isProd && !env.isTest) console.warn('[ai] model JSON failed validation:', JSON.stringify(lastIssues));
  }
  throw new ApiError(502, 'The AI response failed validation.', 'AI_INVALID_RESPONSE', lastIssues);
}

async function chat({ system, messages, maxTokens = 4000 }) {
  const contents = messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: toParts(m.content) }));
  return generate({ system, contents, maxTokens });
}

module.exports = { isConfigured, generateJSON, chat, model: () => env.ai.gemini.model };
