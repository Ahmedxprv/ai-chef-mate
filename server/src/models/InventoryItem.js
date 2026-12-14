const mongoose = require('mongoose');
const { CATEGORIES } = require('./Ingredient');

const STORAGE = ['fridge', 'freezer', 'pantry', 'counter'];

const inventorySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient' },
    name: { type: String, required: true, trim: true, lowercase: true, maxlength: 80 },
    category: { type: String, enum: CATEGORIES, default: 'other' },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, required: true, default: 'g' },
    initialQuantity: { type: Number, min: 0 },
    lowStockThreshold: { type: Number, min: 0, default: 0 },
    purchaseDate: { type: Date, default: Date.now },
    expiryDate: { type: Date },
    storageLocation: { type: String, enum: STORAGE, default: 'pantry' },
    cost: { type: Number, min: 0 }, // price paid (user currency), optional
    imageUrl: { type: String, default: '' },
    notes: { type: String, maxlength: 500, default: '' },
    source: { type: String, enum: ['manual', 'recognition', 'grocery', 'receipt'], default: 'manual' },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

inventorySchema.index({ user: 1, expiryDate: 1 });
inventorySchema.index({ user: 1, name: 1 });
inventorySchema.statics.STORAGE = STORAGE;

module.exports = mongoose.model('InventoryItem', inventorySchema);
