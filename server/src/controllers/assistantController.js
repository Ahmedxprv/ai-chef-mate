const ChatConversation = require('../models/ChatConversation');
const UserPreference = require('../models/UserPreference');
const ApiError = require('../utils/ApiError');
const { ok, created } = require('../utils/response');
const assistant = require('../services/ai/assistantService');
const llm = require('../services/ai/llmClient');

const SUGGESTIONS = [
  'What can I cook with my available ingredients?',
  'Suggest an affordable dinner',
  'Give me a quick breakfast recipe',
  'What can I use instead of butter?',
  'How can I use ingredients before they expire?',
  'Suggest meals within my remaining budget',
];

exports.status = async (req, res) => ok(res, { ...llm.status(), suggestions: SUGGESTIONS });

/** Devanagari version of an Urdu reply, only so a Hindi voice can read it aloud. Nothing is stored. */
exports.speechText = async (req, res) => ok(res, { text: await assistant.toDevanagari(req.body.text), script: 'devanagari' });

exports.list = async (req, res) => {
  const items = await ChatConversation.find({ user: req.user._id }, 'title updatedAt createdAt').sort({ updatedAt: -1 }).limit(50).lean();
  ok(res, items);
};

exports.get = async (req, res) => {
  const convo = await ChatConversation.findOne({ _id: req.params.id, user: req.user._id }).lean();
  if (!convo) throw ApiError.notFound('Conversation not found');
  ok(res, convo);
};

exports.remove = async (req, res) => {
  const convo = await ChatConversation.findOneAndDelete({ _id: req.params.id, user: req.user._id });
  if (!convo) throw ApiError.notFound('Conversation not found');
  ok(res, { id: convo._id }, { message: 'Conversation deleted' });
};

/**
 * Send a message. The user message is stored first; if the AI is unavailable the API returns
 * a clear error and the conversation keeps the user's message so they can retry.
 */
exports.send = async (req, res) => {
  const { message, conversationId, page, cooking } = req.body;
  let convo;
  if (conversationId) {
    convo = await ChatConversation.findOne({ _id: conversationId, user: req.user._id });
    if (!convo) throw ApiError.notFound('Conversation not found');
  } else {
    if (!llm.isConfigured()) throw ApiError.unavailable('The AI assistant is not configured on this server. Try the recipe recommendations or expiry suggestions instead.', 'AI_NOT_CONFIGURED');
    convo = new ChatConversation({ user: req.user._id, title: message.slice(0, 60), messages: [] });
  }
  convo.messages.push({ role: 'user', content: message });
  await convo.save();
  const prefs = await UserPreference.forUser(req.user._id);
  const reply = await assistant.reply(req.user, prefs, convo.messages, { page, cooking });
  convo.messages.push({ role: 'assistant', content: reply });
  await convo.save();
  (conversationId ? ok : created)(res, { conversationId: convo._id, title: convo.title, reply: convo.messages[convo.messages.length - 1] });
};
