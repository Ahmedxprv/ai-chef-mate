/**
 * LLM adapter. AI_PROVIDER selects the backend:
 *   anthropic - Claude via the official SDK (this file)
 *   gemini    - Google Gemini via REST (./geminiClient.js, free tier available)
 *   none      - AI disabled
 *
 * - isConfigured(): false when AI_PROVIDER=none or no credentials -> callers return a clear
 *   503 AI_NOT_CONFIGURED and the UI shows manual fallbacks. Nothing is faked.
 * - generateJSON(): structured output constrained by a JSON schema, then re-validated with zod.
 * - chat(): plain conversational completion.
 *
 * Model defaults to claude-opus-5-5 (override with ANTHROPIC_MODEL). Server-side refusal
 * fallbacks are enabled by default (AI_ENABLE_FALLBACKS=false to disable).
 */
const Anthropic = require('@anthropic-ai/sdk');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const gemini = require('./geminiClient');

const useGemini = () => !testClient && env.ai.provider === 'gemini';

let client = null;
let testClient = null; // injected by tests

function hasCredentials() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE || ['1', 'true'].includes(String(process.env.AI_USE_SDK_DEFAULT_CREDENTIALS).toLowerCase()));
}

function isConfigured() {
  if (testClient) return true;
  if (env.ai.provider === 'gemini') return gemini.isConfigured();
  return env.ai.provider === 'anthropic' && hasCredentials();
}

function getClient() {
  if (testClient) return testClient;
  if (!isConfigured()) throw ApiError.unavailable('AI features are not configured on this server. Set GEMINI_API_KEY or ANTHROPIC_API_KEY (see README) - manual options are still available.', 'AI_NOT_CONFIGURED');
  if (!client) client = new Anthropic({ timeout: env.ai.timeoutMs, maxRetries: 1 });
  return client;
}

/** Map SDK errors to safe, user-facing API errors. */
function mapError(err) {
  if (err instanceof ApiError) return err;
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new ApiError(504, 'The AI service took too long to respond. Please try again.', 'AI_TIMEOUT');
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return ApiError.unavailable('The AI service credentials are invalid or lack permission.', 'AI_MISCONFIGURED');
  if (err instanceof Anthropic.RateLimitError) return new ApiError(429, 'The AI service is busy. Please try again in a minute.', 'AI_RATE_LIMITED');
  if (err instanceof Anthropic.BadRequestError) return new ApiError(502, 'The AI service rejected the request.', 'AI_BAD_REQUEST');
  if (err instanceof Anthropic.APIConnectionError) return ApiError.unavailable('Could not reach the AI service.', 'AI_UNAVAILABLE');
  if (err instanceof Anthropic.APIError) return new ApiError(502, 'The AI service returned an error.', 'AI_ERROR');
  return err;
}

function baseParams() {
  const p = { model: env.ai.model };
  if (env.ai.enableFallbacks) Object.assign(p, { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  return p;
}

async function createMessage(params) {
  const c = getClient();
  try {
    const res = await c.beta.messages.create({ ...baseParams(), ...params });
    if (res.stop_reason === 'refusal') throw new ApiError(422, 'The AI declined this request. Try rephrasing it.', 'AI_REFUSED');
    if (res.stop_reason === 'max_tokens') throw new ApiError(502, 'The AI response was cut off. Please try again.', 'AI_TRUNCATED');
    return res;
  } catch (err) {
    throw mapError(err);
  }
}

const textOf = (res) => res.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();

/**
 * Structured generation. `jsonSchema` constrains decoding; `zodSchema` re-validates the
 * parsed result so malformed or out-of-range values never reach the database or UI.
 */
async function generateJSON({ system, content, jsonSchema, zodSchema, effort = 'medium', maxTokens = 8000 }) {
  if (useGemini()) return gemini.generateJSON({ system, content, jsonSchema, zodSchema, maxTokens });
  const res = await createMessage({
    max_tokens: maxTokens,
    system,
    output_config: { effort, format: { type: 'json_schema', schema: jsonSchema } },
    messages: [{ role: 'user', content }],
  });
  let data;
  try {
    data = JSON.parse(textOf(res));
  } catch {
    throw new ApiError(502, 'The AI returned an unreadable response.', 'AI_INVALID_RESPONSE');
  }
  const parsed = zodSchema.safeParse(data);
  if (!parsed.success) throw new ApiError(502, 'The AI response failed validation.', 'AI_INVALID_RESPONSE', parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join('.'), message: i.message })));
  return parsed.data;
}

async function chat({ system, messages, effort = 'low', maxTokens = 4000 }) {
  if (useGemini()) return gemini.chat({ system, messages, maxTokens });
  const res = await createMessage({ max_tokens: maxTokens, system, output_config: { effort }, messages });
  return textOf(res);
}

module.exports = {
  isConfigured,
  generateJSON,
  chat,
  mapError,
  status: () => ({ provider: env.ai.provider, configured: isConfigured(), model: isConfigured() ? (useGemini() ? gemini.model() : env.ai.model) : null }),
  __setClientForTests: (c) => { testClient = c; },
};
