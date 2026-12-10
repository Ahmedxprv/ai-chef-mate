const mongoose = require('mongoose');

const DIETS = ['omnivore', 'vegetarian', 'vegan', 'pescatarian']; // vegetarian = ovo-lacto; add "egg" to allergies to exclude eggs
const GOALS = ['maintain', 'lose_weight', 'gain_muscle', 'eat_healthier'];

const prefSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    dietType: { type: String, enum: DIETS, default: 'omnivore' },
    allergies: [{ type: String, lowercase: true, trim: true }],
    dislikedIngredients: [{ type: String, lowercase: true, trim: true }],
    favouriteCuisines: [{ type: String, trim: true }],
    maxCookingTime: { type: Number, min: 5, max: 600, default: 60 },
    skillLevel: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    householdSize: { type: Number, min: 1, max: 20, default: 1 },
    currency: { type: String, default: 'USD', maxlength: 5 },
    // Multiplier from the price database base currency to the user's currency.
    currencyRate: { type: Number, min: 0.0001, default: 1 },
    dailyBudget: { type: Number, min: 0, default: 15 },
    weeklyBudget: { type: Number, min: 0, default: 100 },
    mealsPerDay: { type: Number, min: 2, max: 4, default: 3 },
    includeSnacks: { type: Boolean, default: false },
    nutritionGoal: { type: String, enum: GOALS, default: 'maintain' },
    nutritionTargets: {
      calories: { type: Number, min: 0, default: 2000 },
      protein: { type: Number, min: 0, default: 75 },
      carbs: { type: Number, min: 0, default: 250 },
      fat: { type: Number, min: 0, default: 65 },
      fiber: { type: Number, min: 0, default: 28 },
    },
    expiryAlertDays: { type: Number, min: 1, max: 14, default: 3 },
    notifications: {
      expiry: { type: Boolean, default: true },
      lowStock: { type: Boolean, default: true },
      budget: { type: Boolean, default: true },
    },
    // User-specific overrides for the editable price database: { ingredientId: pricePerUnit }
    priceOverrides: { type: Map, of: Number, default: {} },
    onboardingCompleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

prefSchema.statics.DIETS = DIETS;
prefSchema.statics.GOALS = GOALS;
prefSchema.statics.forUser = async function forUser(userId) {
  return (await this.findOne({ user: userId })) || this.create({ user: userId });
};

module.exports = mongoose.model('UserPreference', prefSchema);
