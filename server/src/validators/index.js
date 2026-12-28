const { z } = require('zod');
const { CATEGORIES } = require('../models/Ingredient');
const { SUPPORTED_UNITS, unitInfo } = require('../utils/units');

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const unit = z.string().trim().toLowerCase().refine((u) => Boolean(unitInfo(u)), { message: `Unit must be one of: ${SUPPORTED_UNITS.join(', ')}` });
const str = (max) => z.string().trim().max(max);
const dateish = z.coerce.date();
const strList = (max = 30) => z.array(str(60).toLowerCase()).max(max).transform((a) => [...new Set(a.filter(Boolean))]);

// ---------- auth ----------
const password = z.string().min(8, 'Password must be at least 8 characters').max(128).regex(/[A-Za-z]/, 'Password needs a letter').regex(/\d/, 'Password needs a number');
const register = z.object({ name: str(80).min(2, 'Name is too short'), email: z.string().trim().toLowerCase().email('Enter a valid email'), password });
const login = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(128) });
const forgotPassword = z.object({ email: z.string().trim().toLowerCase().email() });
const resetPassword = z.object({ token: z.string().min(20).max(200), password });
const changePassword = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
const updateProfile = z.object({ name: str(80).min(2).optional(), avatarUrl: z.string().url().max(500).or(z.literal('')).optional() });

// ---------- preferences ----------
const preferences = z.object({
  dietType: z.enum(['omnivore', 'vegetarian', 'vegan', 'pescatarian']),
  allergies: strList(),
  dislikedIngredients: strList(),
  favouriteCuisines: z.array(str(40)).max(20),
  maxCookingTime: z.number().int().min(5).max(600),
  skillLevel: z.enum(['easy', 'medium', 'hard']),
  householdSize: z.number().int().min(1).max(20),
  currency: str(5).toUpperCase().min(1),
  currencyRate: z.number().min(0.0001).max(100000),
  dailyBudget: z.number().min(0).max(100000),
  weeklyBudget: z.number().min(0).max(1000000),
  mealsPerDay: z.number().int().min(2).max(4),
  includeSnacks: z.boolean(),
  nutritionGoal: z.enum(['maintain', 'lose_weight', 'gain_muscle', 'eat_healthier']),
  nutritionTargets: z.object({
    calories: z.number().min(0).max(10000), protein: z.number().min(0).max(1000), carbs: z.number().min(0).max(2000),
    fat: z.number().min(0).max(1000), fiber: z.number().min(0).max(300),
  }).partial(),
  expiryAlertDays: z.number().int().min(1).max(14),
  notifications: z.object({ expiry: z.boolean(), lowStock: z.boolean(), budget: z.boolean() }).partial(),
  onboardingCompleted: z.boolean(),
}).partial();
const priceOverride = z.object({ price: z.number().min(0).max(100000).nullable() });

// ---------- inventory ----------
const inventoryBase = {
  name: str(80).min(1).toLowerCase(),
  category: z.enum(CATEGORIES).optional(),
  quantity: z.number().min(0).max(1000000),
  unit,
  lowStockThreshold: z.number().min(0).max(1000000).optional(),
  purchaseDate: dateish.optional(),
  expiryDate: dateish.nullable().optional(),
  storageLocation: z.enum(['fridge', 'freezer', 'pantry', 'counter']).optional(),
  imageUrl: z.string().max(500).optional(),
  notes: str(500).optional(),
  cost: z.number().min(0).max(100000).nullable().optional(),
};
const inventoryCreate = z.object({ ...inventoryBase, source: z.enum(['manual', 'recognition', 'grocery', 'receipt']).optional() });
const inventoryUpdate = z.object(inventoryBase).partial();
const inventoryBulk = z.object({ items: z.array(inventoryCreate).min(1).max(50) });
const inventoryQuery = z.object({
  search: str(60).optional(),
  category: z.enum(CATEGORIES).optional(),
  status: z.enum(['fresh', 'expiring_soon', 'expired', 'low_stock']).optional(),
  storage: z.enum(['fridge', 'freezer', 'pantry', 'counter']).optional(),
  sort: z.enum(['expiry', 'name', 'recent', 'quantity']).default('expiry'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
const consume = z.object({ quantity: z.number().positive().max(1000000).optional(), unit: unit.optional(), reason: str(200).optional() });
const discard = z.object({ quantity: z.number().positive().max(1000000).optional(), reason: str(200).optional(), action: z.enum(['discarded', 'expired']).optional() });

// ---------- recipes ----------
const recipeIngredient = z.object({ name: str(60).min(1), quantity: z.number().positive().max(100000), unit, optional: z.boolean().optional(), note: str(100).optional() });
const recipeCreate = z.object({
  title: str(120).min(3),
  description: str(600).optional().default(''),
  imageUrl: z.string().max(500).optional().default(''),
  cuisine: str(40).optional().default('International'),
  mealTypes: z.array(z.enum(['breakfast', 'lunch', 'dinner', 'snack'])).min(1),
  tags: z.array(str(30).toLowerCase()).max(10).optional().default([]),
  servings: z.number().int().min(1).max(50),
  prepTime: z.number().int().min(0).max(1000),
  cookTime: z.number().int().min(0).max(1000),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  ingredients: z.array(recipeIngredient).min(1).max(40),
  steps: z.array(str(1000).min(2)).min(1).max(30),
  substitutions: z.array(z.object({ ingredient: str(60), alternatives: z.array(str(80)).max(5) })).max(10).optional().default([]),
  source: z.enum(['user', 'ai']).optional().default('user'),
});
const recipeQuery = z.object({
  search: str(80).optional(),
  cuisine: str(40).optional(),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  maxTime: z.coerce.number().int().min(1).max(1000).optional(),
  diet: z.enum(['vegetarian', 'vegan', 'pescatarian']).optional(),
  favourites: z.enum(['true', 'false']).optional(),
  mine: z.enum(['true', 'false']).optional(),
  respectPreferences: z.enum(['true', 'false']).default('true'),
  sort: z.enum(['popular', 'rating', 'time', 'calories', 'newest', 'cost']).default('popular'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});
const recommendQuery = z.object({
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional(),
  maxTime: z.coerce.number().int().min(1).max(1000).optional(),
  cuisine: str(40).optional(),
  expiringOnly: z.enum(['true', 'false']).optional(),
  budgetOnly: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});
const rate = z.object({ rating: z.number().int().min(1).max(5), review: str(500).optional() });
const cook = z.object({
  servings: z.number().min(0.5).max(50).optional(),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional(),
  deductInventory: z.boolean().default(true),
  logNutrition: z.boolean().default(true),
  date: dateish.optional(),
});
const aiGenerate = z.object({
  ingredients: z.array(str(60)).max(15).optional(),
  useInventory: z.boolean().optional(),
  prioritiseExpiring: z.boolean().optional(),
  cuisine: str(40).optional(),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']).optional(),
  maxTime: z.number().int().min(5).max(600).optional(),
  servings: z.number().int().min(1).max(12).optional(),
  notes: str(300).optional(),
});

const recipeAdapt = z.object({
  goal: z.enum(['vegetarian', 'vegan', 'cheaper', 'healthier', 'pantry', 'quicker', 'roman_urdu', 'custom']),
  note: str(300).optional(),
});

const weeklyReport = z.object({ refresh: z.boolean().optional(), language: z.enum(['en', 'roman_urdu']).optional() });

// ---------- meal plans ----------
const planGenerate = z.object({ type: z.enum(['daily', 'weekly']), startDate: dateish.optional(), name: str(80).optional(), keepLocked: z.boolean().optional() });
const planMealUpdate = z.object({ status: z.enum(['planned', 'cooked', 'skipped']).optional(), servings: z.number().int().min(1).max(50).optional(), locked: z.boolean().optional() });
const planReplace = z.object({ recipeId: objectId.optional(), reject: z.boolean().optional() });

// ---------- grocery ----------
const groceryItem = z.object({ name: str(80).min(1).toLowerCase(), quantity: z.number().min(0).max(100000).default(1), unit: unit.default('pc'), category: z.enum(CATEGORIES).optional(), note: str(200).optional(), estimatedCost: z.number().min(0).max(100000).optional() });
const groceryCreate = z.object({ name: str(80).optional(), items: z.array(groceryItem).max(200).optional() });
const groceryFromPlan = z.object({ mealPlanId: objectId, name: str(80).optional() });
const groceryItemUpdate = z.object({ quantity: z.number().min(0).max(100000).optional(), unit: unit.optional(), purchased: z.boolean().optional(), note: str(200).optional(), estimatedCost: z.number().min(0).max(100000).optional(), addToInventory: z.boolean().optional() });
const groceryUpdate = z.object({ name: str(80).optional(), status: z.enum(['active', 'completed', 'archived']).optional() });

// ---------- nutrition ----------
const nutritionLog = z.object({
  date: dateish.optional(),
  mealType: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
  recipeId: objectId.optional(),
  name: str(120).optional(),
  servings: z.number().min(0.25).max(20).default(1),
  calories: z.number().min(0).max(10000).optional(),
  protein: z.number().min(0).max(1000).optional(),
  carbs: z.number().min(0).max(2000).optional(),
  fat: z.number().min(0).max(1000).optional(),
  fiber: z.number().min(0).max(300).optional(),
  notes: str(300).optional(),
}).refine((v) => v.recipeId || v.name, { message: 'Provide a recipe or a food name' });
const rangeQuery = z.object({ from: dateish.optional(), to: dateish.optional(), days: z.coerce.number().int().min(1).max(90).default(7) });

// ---------- assistant ----------
// Text to be read aloud (the client asks for a script a voice on the device can read).
const speechText = z.object({ text: str(4000).min(1) });

const chatMessage = z.object({
  message: str(2000).min(1),
  conversationId: objectId.optional(),
  page: str(60).optional(),
  // Cooking mode: what the user is cooking right now (recipe, current step, ingredients).
  cooking: z.object({
    recipe: str(120).min(1),
    step: z.number().int().min(0).max(50).optional(),
    totalSteps: z.number().int().min(0).max(50).optional(),
    stepText: str(600).optional(),
    ingredients: z.array(str(80)).max(30).optional(),
    servings: z.number().min(0.5).max(50).optional(),
  }).optional(),
});

// ---------- ingredients catalog ----------
const ingredientCreate = z.object({
  name: str(60).min(2).toLowerCase(),
  category: z.enum(CATEGORIES),
  price: z.number().min(0).max(100000),
  priceUnit: unit,
  defaultUnit: unit.optional(),
  gramsPerPiece: z.number().min(0).max(100000).optional(),
  nutritionPer100g: z.object({ calories: z.number().min(0).max(1000), protein: z.number().min(0).max(100), carbs: z.number().min(0).max(100), fat: z.number().min(0).max(100), fiber: z.number().min(0).max(100).optional(), sugar: z.number().min(0).max(100).optional() }).optional(),
  allergens: z.array(z.enum(['dairy', 'egg', 'gluten', 'nuts', 'peanuts', 'soy', 'fish', 'shellfish', 'sesame'])).optional(),
  isVegetarian: z.boolean().optional(),
  isVegan: z.boolean().optional(),
  shelfLifeDays: z.number().int().min(0).max(3650).optional(),
});

module.exports = {
  recipeAdapt, weeklyReport,
  objectId, register, login, forgotPassword, resetPassword, changePassword, updateProfile, preferences, priceOverride,
  inventoryCreate, inventoryUpdate, inventoryBulk, inventoryQuery, consume, discard,
  recipeCreate, recipeQuery, recommendQuery, rate, cook, aiGenerate,
  planGenerate, planMealUpdate, planReplace,
  groceryItem, groceryCreate, groceryFromPlan, groceryItemUpdate, groceryUpdate,
  nutritionLog, rangeQuery, chatMessage, speechText, ingredientCreate,
};
