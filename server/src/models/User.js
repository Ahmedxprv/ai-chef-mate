const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 160 },
    password: { type: String, required: true, minlength: 8, select: false },
    avatarUrl: { type: String, default: '' },
    isDemo: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 }, // bump to invalidate existing JWTs (password reset)
    resetPasswordTokenHash: { type: String, select: false },
    resetPasswordExpires: { type: Date, select: false },
    lastExpiryScanAt: { type: Date },
  },
  { timestamps: true }
);

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 12);
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toJSON = function toJSON() {
  const o = this.toObject();
  delete o.password; delete o.resetPasswordTokenHash; delete o.resetPasswordExpires; delete o.tokenVersion; delete o.__v;
  return o;
};

module.exports = mongoose.model('User', userSchema);
