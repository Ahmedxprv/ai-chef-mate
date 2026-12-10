/**
 * Seed script.
 *   npm run seed        -> ingredient catalog + recipe library (idempotent upserts)
 *   npm run seed:demo   -> also (re)creates the DEMO account with sample kitchen data & history
 *
 * Everything created for the demo account is SAMPLE DATA for demonstration purposes.
 */
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const Ingredient = require('../models/Ingredient');
const Recipe = require('../models/Recipe');
const User = require('../models/User');
const UserPreference = require('../models/UserPreference');
const InventoryItem = require('../models/InventoryItem');
const FoodConsumption = require('../models/FoodConsumption');
const Expense = require('../models/Expense');
const NutritionRecord = require('../models/NutritionRecord');
const UserInteraction = require('../models/UserInteraction');
const FavouriteRecipe = require('../models/FavouriteRecipe');
const RecipeRating = require('../models/RecipeRating');
const MealPlan = require('../models/MealPlan');
const GroceryList = require('../models/GroceryList');
const Notification = require('../models/Notification');
const Activity = require('../models/Activity');
const ChatConversation = require('../models/ChatConversation');
const ingredientRows = require('../data/ingredients');
const recipeRows = require('../data/recipes');
const catalogService = require('../services/catalogService');
const { buildRecipe, parseSeedLines } = require('../services/recipeBuilder');
const { costOf } = require('../services/pricingService');
const { addDays, startOfDay } = require('../utils/dates');

const DEMO_EMAIL = 'demo@aichefmate.app';
const DEMO_PASSWORD = 'DemoChef123';

async function seedCatalog() {
  const ops = ingredientRows.map((row) => ({ updateOne: { filter: { name: row.name }, update: { $set: row }, upsert: true } }));
  await Ingredient.bulkWrite(ops);
  catalogService.invalidate();
  console.log(`[seed] ingredients: ${ingredientRows.length}`);

  let count = 0;
  for (const r of recipeRows) {
    const { doc, unmatched } = await buildRecipe({
      title: r.t, description: r.d, imageUrl: r.img, cuisine: r.cu, mealTypes: r.m, servings: r.sv, prepTime: r.p, cookTime: r.c,
      difficulty: r.df, tags: r.tags, ingredients: parseSeedLines(r.ing), steps: r.steps,
      substitutions: (r.subs || []).map(([ingredient, alternatives]) => ({ ingredient, alternatives })), source: 'seed', isPublic: true,
    }, { unique: false });
    if (unmatched.length) console.warn(`[seed] ${r.t}: unmatched ingredients ${unmatched.join(', ')}`);
    const { ratingAvg, ratingCount, ...rest } = doc; // never overwrite real ratings on re-seed
    await Recipe.updateOne({ slug: doc.slug }, { $set: rest, $setOnInsert: { ratingAvg: 0, ratingCount: 0 } }, { upsert: true });
    count += 1;
  }
  console.log(`[seed] recipes: ${count}`);
}

async function seedDemo() {
  const existing = await User.findOne({ email: DEMO_EMAIL });
  if (existing) {
    const uid = existing._id;
    await Promise.all([UserPreference, InventoryItem, FoodConsumption, Expense, NutritionRecord, UserInteraction, FavouriteRecipe, RecipeRating, MealPlan, GroceryList, Notification, Activity, ChatConversation].map((M) => M.deleteMany({ user: uid })));
    await existing.deleteOne();
  }
  const user = await User.create({ name: 'Demo Chef', email: DEMO_EMAIL, password: DEMO_PASSWORD, isDemo: true });
  const prefs = await UserPreference.create({
    user: user._id, dietType: 'omnivore', allergies: ['peanuts'], dislikedIngredients: ['mushroom'], favouriteCuisines: ['Indian', 'Italian', 'Mediterranean'],
    maxCookingTime: 45, householdSize: 2, currency: 'USD', dailyBudget: 18, weeklyBudget: 110, mealsPerDay: 3, nutritionGoal: 'eat_healthier', onboardingCompleted: true,
  });
  const catalog = await catalogService.load(true);
  const today = startOfDay();

  // ---- kitchen inventory (some items intentionally expiring soon / expired) ----
  const inv = [
    ['milk', 1000, 'ml', 1], ['tomato', 5, 'pc', 2], ['spinach', 150, 'g', 1], ['eggs', 8, 'pc', 12], ['chicken breast', 500, 'g', 2],
    ['onion', 6, 'pc', 25], ['garlic', 12, 'clove', 40], ['rice', 2, 'kg', 300], ['pasta', 500, 'g', 400], ['canned tomatoes', 800, 'g', 500],
    ['yogurt', 400, 'g', 4], ['banana', 3, 'pc', -1], ['bell pepper', 2, 'pc', 6], ['cheddar cheese', 200, 'g', 20], ['olive oil', 500, 'ml', 300],
    ['red lentils', 500, 'g', 250], ['chickpeas', 480, 'g', 300], ['bread', 10, 'slice', 3], ['lemon', 3, 'pc', 14], ['ginger', 60, 'g', 15],
    ['garam masala', 50, 'g', 200], ['cumin', 40, 'g', 200], ['avocado', 2, 'pc', 2], ['carrot', 4, 'pc', 12], ['butter', 150, 'g', 25],
  ];
  for (const [name, quantity, unit, days] of inv) {
    const ing = catalogService.matchSync(catalog, name);
    const purchaseDate = addDays(today, -Math.max(1, Math.min(10, (ing?.shelfLifeDays || 7) - days)));
    const item = await InventoryItem.create({
      user: user._id, ingredient: ing?._id, name, quantity, unit, initialQuantity: quantity, category: ing?.category || 'other',
      storageLocation: ing?.defaultStorage || 'pantry', purchaseDate, expiryDate: addDays(today, days),
      lowStockThreshold: ['eggs', 'milk', 'rice', 'olive oil'].includes(name) ? (unit === 'pc' ? 4 : unit === 'kg' ? 0.5 : 250) : 0,
      notes: 'Demo data',
    });
    const amount = costOf(quantity, unit, ing, prefs);
    if (amount) await Expense.create({ user: user._id, amount, date: purchaseDate, source: 'inventory', description: name, category: item.category, estimated: true, ref: `inv:${item._id}` });
  }

  // ---- 5 months of sample history: expenses, consumption, waste, nutrition, interactions ----
  const recipes = await Recipe.find({ createdBy: null }).lean();
  const rnd = (seed) => { let s = seed; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; };
  const r = rnd(42);
  const staples = ['tomato', 'onion', 'rice', 'eggs', 'milk', 'chicken breast', 'spinach', 'pasta', 'banana', 'bread', 'yogurt', 'carrot', 'potato', 'bell pepper', 'cheddar cheese'];
  const consumption = [];
  const expenses = [];
  const nutrition = [];
  const interactions = [];
  for (let d = 150; d >= 1; d -= 1) {
    const date = addDays(today, -d);
    date.setHours(12);
    const monthsAgo = Math.floor(d / 30);
    if (d % 3 === 0) {
      for (let k = 0; k < 4; k += 1) {
        const name = staples[Math.floor(r() * staples.length)];
        const ing = catalogService.matchSync(catalog, name);
        const qty = ing?.defaultUnit === 'pc' ? 2 : ing?.defaultUnit === 'slice' ? 4 : 250;
        const unit = ing?.defaultUnit || 'g';
        consumption.push({ user: user._id, ingredient: ing?._id, name, category: ing?.category, quantity: qty, unit, action: 'consumed', estimatedValue: costOf(qty, unit, ing, prefs) || 0, rescued: r() < 0.25, date, reason: 'Demo data' });
      }
    }
    // Waste declines over time to show the waste-reduction trend
    if (r() < 0.05 + monthsAgo * 0.05) {
      const name = ['spinach', 'banana', 'milk', 'bread', 'tomato', 'yogurt'][Math.floor(r() * 6)];
      const ing = catalogService.matchSync(catalog, name);
      const qty = ing?.defaultUnit === 'pc' ? 2 : ing?.defaultUnit === 'slice' ? 4 : 200;
      consumption.push({ user: user._id, ingredient: ing?._id, name, category: ing?.category, quantity: qty, unit: ing?.defaultUnit || 'g', action: r() < 0.6 ? 'expired' : 'discarded', estimatedValue: costOf(qty, ing?.defaultUnit || 'g', ing, prefs) || 0, date, reason: 'Demo data' });
    }
    if (d % 4 === 0) expenses.push({ user: user._id, amount: Math.round((18 + r() * 30) * 100) / 100, date, source: 'grocery', description: 'Weekly groceries (demo)', estimated: true });
    if (d <= 21) {
      for (const meal of ['breakfast', 'lunch', 'dinner']) {
        if (r() < 0.2) continue;
        const pool = recipes.filter((x) => x.mealTypes.includes(meal));
        const rec = pool[Math.floor(r() * pool.length)];
        const n = rec.nutrition || {};
        nutrition.push({ user: user._id, date: new Date(date.getTime() + { breakfast: -4, lunch: 0, dinner: 7 }[meal] * 3600000), mealType: meal, recipe: rec._id, name: rec.title, servings: 1, calories: n.calories, protein: n.protein, carbs: n.carbs, fat: n.fat, fiber: n.fiber, isEstimated: true, dataCompleteness: n.completeness ?? 1, notes: 'Demo data' });
        if (r() < 0.35) interactions.push({ user: user._id, recipe: rec._id, type: 'cook', createdAt: date, updatedAt: date });
      }
    }
  }
  await FoodConsumption.insertMany(consumption);
  await Expense.insertMany(expenses);
  await NutritionRecord.insertMany(nutrition);
  await UserInteraction.insertMany(interactions);

  // favourites & ratings
  const pick = (title) => recipes.find((x) => x.title === title);
  for (const t of ['Butter Chicken', 'Red Lentil Dal', 'Shakshuka', 'Mediterranean Grain Bowl']) await FavouriteRecipe.create({ user: user._id, recipe: pick(t)._id });
  for (const [t, rating, review] of [['Butter Chicken', 5, 'Restaurant quality at home!'], ['Red Lentil Dal', 5, 'Cheap, filling and delicious.'], ['Penne Arrabbiata', 4, ''], ['Vegetable Fried Rice', 4, 'Great way to use leftover rice.']]) {
    await RecipeRating.create({ user: user._id, recipe: pick(t)._id, rating, review });
  }
  for (const rec of await Recipe.find({ createdBy: null })) {
    const agg = await RecipeRating.aggregate([{ $match: { recipe: rec._id } }, { $group: { _id: null, avg: { $avg: '$rating' }, c: { $sum: 1 } } }]);
    if (agg[0]) { rec.ratingAvg = Math.round(agg[0].avg * 10) / 10; rec.ratingCount = agg[0].c; await rec.save(); }
  }

  await Activity.insertMany([
    { user: user._id, type: 'account', message: 'Demo account created with sample data', createdAt: addDays(new Date(), -2) },
    { user: user._id, type: 'inventory_add', message: 'Added 25 ingredients to your kitchen', link: '/app/inventory', createdAt: addDays(new Date(), -1) },
  ]);
  console.log(`[seed] demo account ready -> ${DEMO_EMAIL} / ${DEMO_PASSWORD} (sample data)`);
}

if (require.main === module) (async () => {
  try {
    await connectDB();
    await seedCatalog();
    if (process.argv.includes('--demo')) await seedDemo();
    await mongoose.disconnect();
    console.log('[seed] done');
  } catch (e) {
    console.error('[seed] failed:', e);
    process.exit(1);
  }
})();

module.exports = { DEMO_EMAIL, DEMO_PASSWORD, seedCatalog, seedDemo };
