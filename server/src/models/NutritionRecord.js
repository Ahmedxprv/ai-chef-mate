const mongoose = require('mongoose');

// One record per meal actually eaten (food log).
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: Date, required: true, default: Date.now },
    mealType: { type: String, enum: ['breakfast', 'lunch', 'dinner', 'snack'], required: true },
    recipe: { type: mongoose.Schema.Types.ObjectId, ref: 'Recipe' },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    servings: { type: Number, min: 0.25, default: 1 },
    calories: { type: Number, min: 0, default: 0 },
    protein: { type: Number, min: 0, default: 0 },
    carbs: { type: Number, min: 0, default: 0 },
    fat: { type: Number, min: 0, default: 0 },
    fiber: { type: Number, min: 0, default: 0 },
    cost: { type: Number, min: 0, default: 0 },
    isEstimated: { type: Boolean, default: true },
    dataCompleteness: { type: Number, min: 0, max: 1, default: 1 },
    mealPlan: { type: mongoose.Schema.Types.ObjectId, ref: 'MealPlan' },
    notes: { type: String, maxlength: 300, default: '' },
  },
  { timestamps: true }
);
schema.index({ user: 1, date: -1 });
module.exports = mongoose.model('NutritionRecord', schema);
