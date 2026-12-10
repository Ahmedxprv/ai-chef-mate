const mongoose = require('mongoose');

// Food spending ledger. Written when groceries are marked purchased or items are added to the
// kitchen. `ref` makes writes idempotent (e.g. toggling a grocery item twice).
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amount: { type: Number, min: 0, required: true },
    date: { type: Date, default: Date.now },
    source: { type: String, enum: ['inventory', 'grocery', 'manual'], required: true },
    description: { type: String, maxlength: 120, default: '' },
    category: { type: String, default: 'other' },
    estimated: { type: Boolean, default: true }, // true when derived from the price database
    ref: { type: String },
  },
  { timestamps: true }
);
schema.index({ user: 1, date: -1 });
schema.index({ user: 1, ref: 1 }, { unique: true, partialFilterExpression: { ref: { $type: 'string' } } });
module.exports = mongoose.model('Expense', schema);
