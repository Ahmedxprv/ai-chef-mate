const mongoose = require('mongoose');

// Signals used by the personalised recommender.
const TYPES = ['view', 'favourite', 'unfavourite', 'rate', 'cook', 'reject', 'plan_select', 'plan_replace'];
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipe: { type: mongoose.Schema.Types.ObjectId, ref: 'Recipe', required: true },
    type: { type: String, enum: TYPES, required: true },
    value: { type: Number },
  },
  { timestamps: true }
);
schema.index({ user: 1, type: 1, createdAt: -1 });
schema.index({ user: 1, recipe: 1 });
schema.statics.TYPES = TYPES;
module.exports = mongoose.model('UserInteraction', schema);
