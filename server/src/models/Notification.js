const mongoose = require('mongoose');
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['expiry', 'expired', 'low_stock', 'budget', 'system'], required: true },
    title: { type: String, required: true, maxlength: 120 },
    message: { type: String, required: true, maxlength: 500 },
    link: { type: String, default: '' },
    read: { type: Boolean, default: false },
    dedupeKey: { type: String }, // prevents duplicate alerts for the same event
  },
  { timestamps: true }
);
schema.index({ user: 1, read: 1, createdAt: -1 });
schema.index({ user: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });
module.exports = mongoose.model('Notification', schema);
