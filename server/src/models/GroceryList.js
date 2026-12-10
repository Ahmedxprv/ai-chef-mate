const mongoose = require('mongoose');

const groceryItemSchema = new mongoose.Schema({
  ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient' },
  name: { type: String, required: true, lowercase: true, trim: true, maxlength: 80 },
  category: { type: String, default: 'other' },
  quantity: { type: Number, min: 0, default: 1 },
  unit: { type: String, default: 'pc' },
  estimatedCost: { type: Number, min: 0, default: 0 },
  purchased: { type: Boolean, default: false },
  purchasedAt: { type: Date },
  manual: { type: Boolean, default: false },
  inventoryItem: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryItem' }, // created when purchased
  note: { type: String, default: '' },
});

const groceryListSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, default: 'Shopping list', maxlength: 80 },
    mealPlan: { type: mongoose.Schema.Types.ObjectId, ref: 'MealPlan' },
    items: [groceryItemSchema],
    currency: { type: String, default: 'USD' },
    status: { type: String, enum: ['active', 'completed', 'archived'], default: 'active' },
    completedAt: { type: Date },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

groceryListSchema.virtual('estimatedTotal').get(function total() {
  return Math.round(this.items.reduce((s, i) => s + (i.estimatedCost || 0), 0) * 100) / 100;
});
groceryListSchema.virtual('purchasedCount').get(function count() { return this.items.filter((i) => i.purchased).length; });

module.exports = mongoose.model('GroceryList', groceryListSchema);
