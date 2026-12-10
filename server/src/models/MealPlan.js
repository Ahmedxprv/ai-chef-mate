const mongoose = require('mongoose');

// Meal entries are embedded: they are always read and edited together with their plan,
// and they have no meaning outside of it.
const mealEntrySchema = new mongoose.Schema({
  mealType: { type: String, enum: ['breakfast', 'lunch', 'dinner', 'snack'], required: true },
  recipe: { type: mongoose.Schema.Types.ObjectId, ref: 'Recipe', required: true },
  servings: { type: Number, min: 1, default: 1 },
  estimatedCost: { type: Number, min: 0, default: 0 }, // cost of ingredients still to buy, user currency
  fullCost: { type: Number, min: 0, default: 0 }, // cost if every ingredient had to be bought
  calories: { type: Number, default: 0 },
  protein: { type: Number, default: 0 },
  carbs: { type: Number, default: 0 },
  fat: { type: Number, default: 0 },
  missingIngredients: [{ type: String }],
  reason: { type: String, default: '' },
  status: { type: String, enum: ['planned', 'cooked', 'skipped'], default: 'planned' },
  locked: { type: Boolean, default: false },
});

const daySchema = new mongoose.Schema({
  date: { type: Date, required: true },
  meals: [mealEntrySchema],
  totalCost: { type: Number, default: 0 },
  totalCalories: { type: Number, default: 0 },
});

const mealPlanSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, default: 'My meal plan', maxlength: 80 },
    type: { type: String, enum: ['daily', 'weekly'], required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    days: [daySchema],
    currency: { type: String, default: 'USD' },
    budget: { type: Number, min: 0, default: 0 },
    totalCost: { type: Number, default: 0 },
    warnings: [{ type: String }],
    status: { type: String, enum: ['active', 'archived'], default: 'active' },
  },
  { timestamps: true }
);

mealPlanSchema.index({ user: 1, startDate: -1 });
module.exports = mongoose.model('MealPlan', mealPlanSchema);
