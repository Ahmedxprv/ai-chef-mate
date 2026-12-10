const mongoose = require('mongoose');
// Human-readable activity feed for the dashboard.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true }, // inventory_add, inventory_consume, recipe_save, plan_create, ...
    message: { type: String, required: true, maxlength: 200 },
    link: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
schema.index({ user: 1, createdAt: -1 });
schema.statics.log = function log(user, type, message, link = '') {
  return this.create({ user, type, message, link }).catch(() => null);
};
module.exports = mongoose.model('Activity', schema);
