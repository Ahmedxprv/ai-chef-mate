const express = require('express');
const v = require('../validators');
const validate = require('../middleware/validate');
const { protect } = require('../middleware/auth');
const { authLimiter, aiLimiter, uploadLimiter } = require('../middleware/rateLimit');
const { imageUpload, verifyImage } = require('../middleware/upload');

const auth = require('../controllers/authController');
const prefs = require('../controllers/preferenceController');
const ingredients = require('../controllers/ingredientController');
const inventory = require('../controllers/inventoryController');
const recognition = require('../controllers/recognitionController');
const insights = require('../controllers/insightsController');
const recipes = require('../controllers/recipeController');
const plans = require('../controllers/mealPlanController');
const grocery = require('../controllers/groceryController');
const nutrition = require('../controllers/nutritionController');
const analytics = require('../controllers/analyticsController');
const assistant = require('../controllers/assistantController');
const notifications = require('../controllers/notificationController');
const dashboard = require('../controllers/dashboardController');
const health = require('../controllers/healthController');

const router = express.Router();
const id = validate(require('zod').z.object({ id: v.objectId }).passthrough(), 'params');

// ---- public ----
router.get('/health', health.health);
router.post('/auth/register', authLimiter, validate(v.register), auth.register);
router.post('/auth/login', authLimiter, validate(v.login), auth.login);
router.post('/auth/forgot-password', authLimiter, validate(v.forgotPassword), auth.forgotPassword);
router.post('/auth/reset-password', authLimiter, validate(v.resetPassword), auth.resetPassword);

// ---- everything below requires a valid JWT ----
router.use(protect);

router.get('/auth/me', auth.me);
router.patch('/auth/profile', validate(v.updateProfile), auth.updateProfile);
router.post('/auth/change-password', authLimiter, validate(v.changePassword), auth.changePassword);
router.post('/auth/logout-all', auth.logoutAll);

router.get('/preferences', prefs.get);
router.put('/preferences', validate(v.preferences), prefs.update);
router.get('/prices', prefs.listPrices);
router.put('/prices/:ingredientId', validate(require('zod').z.object({ ingredientId: v.objectId }), 'params'), validate(v.priceOverride), prefs.setPrice);

router.get('/ingredients', ingredients.search);
router.get('/ingredients/meta', ingredients.meta);
router.get('/ingredients/match', ingredients.match);
router.get('/ingredients/:id', id, ingredients.get);

router.get('/dashboard', dashboard.get);

router.get('/inventory', validate(v.inventoryQuery, 'query'), inventory.list);
router.get('/inventory/summary', inventory.summary);
router.post('/inventory', validate(v.inventoryCreate), inventory.create);
router.post('/inventory/bulk', validate(v.inventoryBulk), inventory.bulkCreate);
router.post('/inventory/upload-image', uploadLimiter, imageUpload.single('image'), verifyImage, inventory.uploadImage);
router.get('/inventory/:id', id, inventory.get);
router.patch('/inventory/:id', id, validate(v.inventoryUpdate), inventory.update);
router.delete('/inventory/:id', id, inventory.remove);
router.post('/inventory/:id/consume', id, validate(v.consume), inventory.consume);
router.post('/inventory/:id/discard', id, validate(v.discard), inventory.discard);

router.get('/recognition/status', recognition.status);
router.post('/recognition/receipt', aiLimiter, uploadLimiter, imageUpload.single('image'), verifyImage, recognition.receipt);
router.post('/recognition', aiLimiter, uploadLimiter, imageUpload.single('image'), verifyImage, recognition.recognize);

router.get('/recipes', validate(v.recipeQuery, 'query'), recipes.list);
router.get('/recipes/cuisines', recipes.cuisines);
router.get('/recipes/favourites', recipes.favourites);
router.get('/recipes/recommendations', validate(v.recommendQuery, 'query'), recipes.recommendations);
router.get('/recipes/expiring', recipes.expiringRecommendations);
router.post('/recipes/ai-generate', aiLimiter, validate(v.aiGenerate), recipes.aiGenerate);
router.post('/recipes/from-photo', aiLimiter, uploadLimiter, imageUpload.single('image'), verifyImage, recipes.fromPhoto);
router.post('/recipes', validate(v.recipeCreate), recipes.create);
router.get('/recipes/:id', id, recipes.get);
router.put('/recipes/:id', id, validate(v.recipeCreate), recipes.update);
router.delete('/recipes/:id', id, recipes.remove);
router.post('/recipes/:id/favourite', id, recipes.toggleFavourite);
router.post('/recipes/:id/rate', id, validate(v.rate), recipes.rate);
router.post('/recipes/:id/reject', id, recipes.reject);
router.post('/recipes/:id/cook', id, validate(v.cook), recipes.cook);
router.post('/recipes/:id/adapt', id, aiLimiter, validate(v.recipeAdapt), recipes.adapt);

router.post('/meal-plans/generate', validate(v.planGenerate), plans.generate);
router.get('/meal-plans', plans.list);
router.get('/meal-plans/current', plans.current);
router.get('/meal-plans/:id', id, plans.get);
router.delete('/meal-plans/:id', id, plans.remove);
router.post('/meal-plans/:id/regenerate', id, plans.regenerate);
router.patch('/meal-plans/:id/meals/:mealId', id, validate(v.planMealUpdate), plans.updateMeal);
router.post('/meal-plans/:id/meals/:mealId/replace', id, validate(v.planReplace), plans.replaceMeal);
router.get('/meal-plans/:id/meals/:mealId/alternatives', id, plans.alternatives);

router.get('/grocery-lists', grocery.list);
router.post('/grocery-lists', validate(v.groceryCreate), grocery.create);
router.post('/grocery-lists/from-plan', validate(v.groceryFromPlan), grocery.fromPlan);
router.get('/grocery-lists/:id', id, grocery.get);
router.patch('/grocery-lists/:id', id, validate(v.groceryUpdate), grocery.update);
router.delete('/grocery-lists/:id', id, grocery.remove);
router.post('/grocery-lists/:id/items', id, validate(v.groceryItem), grocery.addItem);
router.patch('/grocery-lists/:id/items/:itemId', id, validate(v.groceryItemUpdate), grocery.updateItem);
router.delete('/grocery-lists/:id/items/:itemId', id, grocery.removeItem);

router.post('/nutrition', validate(v.nutritionLog), nutrition.log);
router.get('/nutrition', validate(v.rangeQuery, 'query'), nutrition.list);
router.get('/nutrition/daily', nutrition.daily);
router.get('/nutrition/weekly', nutrition.weekly);
router.delete('/nutrition/:id', id, nutrition.remove);

router.get('/analytics/overview', analytics.overview);
router.get('/analytics/waste', analytics.waste);
router.get('/analytics/ledger', analytics.ledger);

router.get('/insights/weekly', insights.weekly);
router.post('/insights/weekly', aiLimiter, validate(v.weeklyReport), insights.generateWeekly);

router.get('/assistant/status', assistant.status);
router.get('/assistant/conversations', assistant.list);
router.post('/assistant/messages', aiLimiter, validate(v.chatMessage), assistant.send);
router.post('/assistant/speech-text', aiLimiter, validate(v.speechText), assistant.speechText);
router.get('/assistant/conversations/:id', id, assistant.get);
router.delete('/assistant/conversations/:id', id, assistant.remove);

router.get('/notifications', notifications.list);
router.get('/notifications/unread-count', notifications.unreadCount);
router.post('/notifications/read-all', notifications.markAllRead);
router.patch('/notifications/:id/read', id, notifications.markRead);
router.delete('/notifications/:id', id, notifications.remove);

module.exports = router;
