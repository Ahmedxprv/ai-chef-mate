const mongoose = require('mongoose');

// Master food database: nutrition per 100 g, estimated price and conversion hints.
const CATEGORIES = ['vegetables', 'fruits', 'dairy', 'meat', 'seafood', 'grains', 'legumes', 'bakery', 'spices', 'condiments', 'oils', 'nuts', 'beverages', 'frozen', 'other'];

const ingredientSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, lowercase: true, trim: true },
    aliases: [{ type: String, lowercase: true, trim: true }],
    category: { type: String, enum: CATEGORIES, default: 'other' },
    defaultUnit: { type: String, default: 'g' },
    // Estimated price in the price DB base currency for ONE `priceUnit` (e.g. per kg, per l, per pc)
    price: { type: Number, min: 0, default: 0 },
    priceUnit: { type: String, default: 'kg' },
    gramsPerPiece: { type: Number, min: 0 },
    densityGPerMl: { type: Number, min: 0 },
    nutritionPer100g: {
      calories: Number, protein: Number, carbs: Number, fat: Number, fiber: Number, sugar: Number,
    },
    allergens: [{ type: String, lowercase: true }], // e.g. dairy, gluten, nuts, peanuts, egg, soy, shellfish, fish, sesame
    isVegetarian: { type: Boolean, default: true },
    isVegan: { type: Boolean, default: true },
    isPescatarianOk: { type: Boolean, default: true },
    shelfLifeDays: { type: Number, min: 0, default: 7 },
    defaultStorage: { type: String, enum: ['fridge', 'freezer', 'pantry', 'counter'], default: 'pantry' },
    dataSource: { type: String, default: 'Approximate values derived from USDA FoodData Central (seed)' },
  },
  { timestamps: true }
);

ingredientSchema.index({ aliases: 1 });
ingredientSchema.statics.CATEGORIES = CATEGORIES;

module.exports = mongoose.model('Ingredient', ingredientSchema);
