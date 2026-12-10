const mongoose = require('mongoose');
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recipe: { type: mongoose.Schema.Types.ObjectId, ref: 'Recipe', required: true },
    rating: { type: Number, min: 1, max: 5, required: true },
    review: { type: String, maxlength: 500, default: '' },
  },
  { timestamps: true }
);
schema.index({ user: 1, recipe: 1 }, { unique: true });
schema.index({ recipe: 1 });
module.exports = mongoose.model('RecipeRating', schema);
