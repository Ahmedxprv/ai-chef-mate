const mongoose = require('mongoose');
const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, maxlength: 20000 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, default: 'New conversation', maxlength: 100 },
    messages: [messageSchema],
  },
  { timestamps: true }
);
schema.index({ user: 1, updatedAt: -1 });
module.exports = mongoose.model('ChatConversation', schema);
