const InventoryItem = require('../models/InventoryItem');
const UserPreference = require('../models/UserPreference');
const FavouriteRecipe = require('../models/FavouriteRecipe');
const MealPlan = require('../models/MealPlan');
const NutritionRecord = require('../models/NutritionRecord');
const Activity = require('../models/Activity');
const Expense = require('../models/Expense');
const Notification = require('../models/Notification');
const { ok } = require('../utils/response');
const { startOfDay, endOfDay, startOfWeek } = require('../utils/dates');
const { decorate } = require('../services/inventoryService');
const { sum } = require('../services/nutritionService');
const engine = require('../services/recommendationEngine');
const { scanIfStale } = require('../services/expiryService');
const { round } = require('../utils/text');

/** Everything on the dashboard is computed from the user's own records. */
exports.get = async (req, res) => {
  const userId = req.user._id;
  await scanIfStale(req.user, 30);
  const prefs = await UserPreference.forUser(userId);
  const [items, favCount, plan, todayRecords, activities, weekSpend, unread] = await Promise.all([
    InventoryItem.find({ user: userId }).lean(),
    FavouriteRecipe.countDocuments({ user: userId }),
    MealPlan.findOne({ user: userId, status: 'active', startDate: { $lte: endOfDay() }, endDate: { $gte: startOfDay() } }).sort({ createdAt: -1 }).populate('days.meals.recipe', 'title imageUrl prepTime cookTime nutrition').lean(),
    NutritionRecord.find({ user: userId, date: { $gte: startOfDay(), $lte: endOfDay() } }).lean(),
    Activity.find({ user: userId }).sort({ createdAt: -1 }).limit(8).lean(),
    Expense.aggregate([{ $match: { user: userId, date: { $gte: startOfWeek() } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
    Notification.countDocuments({ user: userId, read: false }),
  ]);

  const decorated = items.map((i) => decorate(i, prefs.expiryAlertDays));
  const expiring = decorated.filter((i) => i.status === 'expiring_soon').sort((a, b) => a.daysLeft - b.daysLeft);
  const today = plan?.days.find((d) => startOfDay(d.date).getTime() === startOfDay().getTime());
  const spent = round(weekSpend[0]?.total || 0);
  const plannedWeek = plan ? round(plan.days.filter((d) => d.date >= startOfWeek()).reduce((a, d) => a + d.meals.filter((m) => m.status === 'planned').reduce((s, m) => s + (m.estimatedCost || 0), 0), 0)) : 0;
  const recs = await engine.recommend(userId, prefs, { limit: 4 });

  ok(res, {
    greetingName: req.user.name.split(' ')[0],
    isNewUser: items.length === 0 && !plan && favCount === 0,
    onboardingCompleted: prefs.onboardingCompleted,
    currency: prefs.currency,
    stats: {
      totalIngredients: items.length,
      expiringSoon: expiring.length,
      expired: decorated.filter((i) => i.status === 'expired').length,
      lowStock: decorated.filter((i) => i.flags.includes('low_stock')).length,
      savedRecipes: favCount,
      unreadNotifications: unread,
    },
    budget: {
      weeklyBudget: prefs.weeklyBudget,
      dailyBudget: prefs.dailyBudget,
      spentThisWeek: spent,
      plannedRemaining: plannedWeek,
      remaining: round(Math.max(0, prefs.weeklyBudget - spent)),
      usage: prefs.weeklyBudget ? round((spent / prefs.weeklyBudget) * 100, 0) : null,
      estimated: true,
    },
    expiringItems: expiring.slice(0, 5).map((i) => ({ _id: i._id, name: i.name, quantity: i.quantity, unit: i.unit, daysLeft: i.daysLeft, category: i.category })),
    todaysPlan: today ? { planId: plan._id, date: today.date, totalCost: today.totalCost, meals: today.meals } : null,
    nutrition: { today: sum(todayRecords), targets: prefs.nutritionTargets, mealsLogged: todayRecords.length },
    recentActivity: activities,
    recommendations: recs.items,
  });
};
