const mongoose = require('mongoose');

// Ledger of what happened to inventory: eaten (consumed) or wasted (discarded / expired).
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    inventoryItem: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryItem' },
    ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient' },
    name: { type: String, required: true, lowercase: true },
    category: { type: String, default: 'other' },
    quantity: { type: Number, min: 0, required: true },
    unit: { type: String, required: true },
    action: { type: String, enum: ['consumed', 'discarded', 'expired'], required: true },
    estimatedValue: { type: Number, min: 0, default: 0 }, // user currency
    rescued: { type: Boolean, default: false }, // consumed within the expiry alert window
    recipe: { type: mongoose.Schema.Types.ObjectId, ref: 'Recipe' },
    reason: { type: String, maxlength: 200, default: '' },
    date: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
schema.index({ user: 1, date: -1 });
schema.index({ user: 1, action: 1, date: -1 });
module.exports = mongoose.model('FoodConsumption', schema);
