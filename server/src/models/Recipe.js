const mongoose = require('mongoose');

const recipeIngredientSchema = new mongoose.Schema(
  {
    ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Ingredient' },
    name: { type: String, required: true, lowercase: true, trim: true },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, required: true },
    optional: { type: Boolean, default: false },
    note: { type: String, default: '' },
  },
  { _id: false }
);

const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'];

const recipeSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true },
    description: { type: String, default: '', maxlength: 600 },
    imageUrl: { type: String, default: '' },
    cuisine: { type: String, default: 'International' },
    mealTypes: [{ type: String, enum: MEAL_TYPES }],
    tags: [{ type: String, lowercase: true }],
    servings: { type: Number, min: 1, default: 2 },
    prepTime: { type: Number, min: 0, default: 10 },
    cookTime: { type: Number, min: 0, default: 20 },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'easy' },
    ingredients: { type: [recipeIngredientSchema], validate: (v) => v.length > 0 },
    steps: [{ type: String, maxlength: 1000 }],
    substitutions: [{ ingredient: String, alternatives: [String], _id: false }],
    // Derived diet info (computed from ingredients on save)
    diet: { vegetarian: Boolean, vegan: Boolean, pescatarian: Boolean },
    allergens: [{ type: String, lowercase: true }],
    // Per-serving nutrition computed from the ingredient database
    nutrition: {
      calories: Number, protein: Number, carbs: Number, fat: Number, fiber: Number, sugar: Number,
      completeness: { type: Number, min: 0, max: 1 }, // share of ingredient mass with known nutrition data
    },
    source: { type: String, enum: ['seed', 'ai', 'user'], default: 'seed' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // null = public catalog recipe
    isPublic: { type: Boolean, default: true },
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

recipeSchema.virtual('totalTime').get(function totalTime() { return (this.prepTime || 0) + (this.cookTime || 0); });
recipeSchema.index({ title: 'text', description: 'text', tags: 'text', cuisine: 'text' });
recipeSchema.index({ 'ingredients.name': 1 });
recipeSchema.index({ createdBy: 1, isPublic: 1 });
recipeSchema.statics.MEAL_TYPES = MEAL_TYPES;

module.exports = mongoose.model('Recipe', recipeSchema);
