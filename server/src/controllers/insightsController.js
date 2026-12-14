const UserPreference = require('../models/UserPreference');
const { ok } = require('../utils/response');
const llm = require('../services/ai/llmClient');
const weekly = require('../services/ai/weeklyReportService');

const lang = (v) => (v === 'roman_urdu' ? 'roman_urdu' : 'en');

/** GET /api/insights/weekly - the real numbers for the week, plus today's AI report if one exists. No AI call. */
exports.weekly = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const facts = await weekly.facts(req.user._id, prefs);
  const hit = weekly.cached(req.user._id, facts.to, lang(req.query.language));
  ok(res, { facts, report: hit?.report || null, generatedAt: hit?.generatedAt || null, configured: llm.isConfigured() });
};

/** POST /api/insights/weekly { refresh?, language? } - write (or reuse today's) AI report. */
exports.generateWeekly = async (req, res) => {
  const prefs = await UserPreference.forUser(req.user._id);
  const result = await weekly.generate(req.user, prefs, { refresh: Boolean(req.body.refresh), language: lang(req.body.language) });
  ok(res, { ...result, configured: true }, { message: result.cached ? 'Today\'s report' : 'Weekly report ready' });
};
