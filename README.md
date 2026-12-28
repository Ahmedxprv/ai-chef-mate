# AI Chef Mate

**An AI-powered smart kitchen, personalised meal planning and food waste reduction platform** (MERN stack, final-year project).

AI Chef Mate keeps track of the food in your kitchen. It recommends recipes that use what you already have, especially items close to expiry, and builds budget-aware daily or weekly meal plans. It generates grocery lists that are checked against your inventory and tracks nutrition, spending and waste. Optional AI features add ingredient recognition from photos, AI recipe generation and a cooking assistant.

> **Honesty principles built into the app**
> - Costs are **estimates** from an editable reference price database. No live grocery prices are fetched or invented.
> - Nutrition values are **approximate** (per 100 g reference data) and show a completeness score. The app is **not** a medical or diagnostic tool.
> - Image recognition, AI recipes and the assistant only run when an AI provider is configured. Otherwise the UI says so and offers a manual path.
> - Recommendation explanations come only from the scoring components that actually contributed. The app never claims to have "learned" a preference without stored interaction data.
> - Demo data is created only by `npm run seed:demo` and is labelled as demo/sample data in the UI.

---

## Features

| Module | What it does |
|---|---|
| Authentication | Register, login and logout with JWT and bcrypt, protected routes, change password, "log out all devices" (token versioning), forgot/reset password (SMTP or a dev fallback link). |
| Profile & preferences | Diet (omnivore/vegetarian/vegan/pescatarian), allergies, dislikes, cuisines, cooking time, skill, household size, currency, daily and weekly budget, meals per day, nutrition goal and targets, expiry alert days. |
| Dashboard | Computed from your data: inventory stats, expiring items, budget usage, today's plan, nutrition today, recommendations, recent activity. Empty state for new users. |
| Inventory | CRUD, search, filters, sorting, pagination, image upload, consume/discard with unit conversion. Statuses: **Fresh, Expiring Soon, Expired, Low Stock**. |
| Ingredient recognition | Photo upload or camera capture, then Claude vision detections with confidence, editable corrections, and confirmation before saving to inventory. Manual bulk entry is always available. |
| Grocery receipt scan | Photograph a shop receipt (Scan ingredients, "From a receipt" tab): the AI reads each line, translates local names (ANDAY -> eggs, PYAZ -> onion), works out the total quantity bought ("MILK 1L x2" -> 2 l) and flags non-food lines. Prices are copied from the receipt only, never guessed - an unreadable price stays empty. You review and edit everything; saving adds the items to inventory and records the real prices as spending. Warnings appear if the line prices don't add up to the receipt total or the currency differs from yours. |
| Recipes | 42 seeded recipes plus user and AI recipes. Search and filters, favourites, ratings and reviews, substitutions, missing-ingredient detection, servings scaling, "cook this" (deducts inventory, logs nutrition). |
| Recommendation engine | Rule-based weighted scoring: pantry match, expiry rescue, budget, cuisine, interaction affinity, nutrition fit, time, plus hard constraints (diet, allergens, dislikes). Each result explains its score. |
| Dish to recipe (photo) | Photograph any cooked dish: the AI identifies it (with confidence and alternatives) and reconstructs the recipe - ingredients with quantities, steps, timings. Nutrition, cost, pantry match and diet/allergy warnings come from our own database. Save it or send missing items to the grocery list. |
| Adapt a recipe with AI | "Adapt with AI" on any recipe rewrites it for a goal: vegetarian, vegan, cheaper, healthier, use my kitchen, quicker, Roman Urdu steps or your own request. You see what changed and why, plus a before -> after comparison (cost, calories, protein, time, pantry match) calculated by the app from our own data. Diet and allergies are re-checked; a version that breaks them is rejected. Nothing is saved until you click "Save as my recipe". |
| AI recipe generation | Claude or Gemini produces structured JSON. It is schema-validated, matched to the ingredient catalogue and re-checked against your diet and allergies before you can save it. |
| Meal planner | Daily and weekly plans with a greedy budget-aware planner. Uses inventory first, carries budget over between days, offers per-meal replacement and cheaper alternatives, plus lock, cooked and skipped states. |
| Grocery list | Generated from a plan minus what you already have, with shopping-friendly rounding. Manual items, checkboxes, and purchasing adds items to inventory and the expense ledger. |
| Expiry & waste | Hourly expiry scanner with de-duplicated notifications, rescue recipes, waste and consumption ledger, waste value and rate. |
| Nutrition | Daily and weekly logs vs targets, with data completeness and a disclaimer. |
| Cooking mode | "Start cooking" on any recipe opens a full-screen, step-by-step view: an ingredient prep checklist scaled to your servings, one large step at a time (swipe, arrow keys or buttons), the ingredients used in each step, one-tap timers found in the step text (for example "6–8 minutes" gives an 8 min timer) plus custom timers that beep and vibrate when done, the screen kept awake (Screen Wake Lock, where supported), steps read aloud, and hands-free voice commands ("next", "back", "repeat", "start timer", "stop"). The finish screen offers "Log as cooked" to update inventory and nutrition. **Ask Chef:** a button (or saying "Chef, ..." in hands-free mode) asks the AI a question while cooking; it knows the recipe, the servings and the step you are on, and spoken questions are answered aloud. |
| AI assistant | Chat with your kitchen context (inventory, expiring items, preferences, plan). Saved conversations. A floating chat button (bottom-left, on every app page) opens a quick chat that knows which page you are on and keeps the conversation as you move between pages; drag it anywhere on screen (double-click to reset). **Voice chat:** tap the mic to speak (English or Urdu), and switch on the speaker to hear replies read aloud. This uses the browser's free Web Speech API: voice input works in Chrome, Edge and Safari (not Firefox, where the mic is hidden), needs internet and https/localhost, and in Chrome the audio is transcribed by Google. |
| Weekly AI report | Top of Analytics: this week vs last week - spending, used vs wasted, meals cooked, protein, items expiring. "Write my report" asks the AI for a short summary with wins, things to watch, tips and one focus for next week (English or Roman Urdu), written only from these numbers. Cached for 12 hours; Refresh to rewrite. |
| Analytics | Monthly spend, budget vs spend, waste trend, top and most wasted ingredients, category consumption, top recipes, nutrition history (with chart/table toggle). |
| Notifications | Expiry, expired, low stock, budget and system alerts, with a bell dropdown and a full page. |

## Tech stack

- **Frontend:** React 19, Vite, React Router 7, Tailwind CSS v4, Framer Motion, Recharts, Lucide icons, Axios, Sonner, react-markdown.
- **Backend:** Node.js, Express 5, Mongoose 9, Zod validation, JWT, bcryptjs, Helmet, CORS, express-rate-limit, Multer.
- **Database:** MongoDB.
- **Integrations (optional):** an AI provider for LLM and vision: **Google Gemini** (REST, free tier) or **Anthropic Claude** (`@anthropic-ai/sdk`). Also Cloudinary (image storage) and SMTP via Nodemailer (password reset).

## Architecture

```
client/                     React SPA
  src/components/ui         design-system primitives (Button, Card, Modal, ...)
  src/components/charts     chart kit (validated palette, table view)
  src/layouts               Public / Auth / App shells (sidebar, top bar, mobile nav)
  src/pages                 landing, auth, app pages
  src/services/api.js       axios client + response envelope helpers
server/
  src/config                env + database
  src/models                Mongoose schemas (16 collections, indexed)
  src/middleware            auth, validation, sanitisation, rate limits, uploads, errors
  src/validators            Zod schemas (validators/index.js)
  src/services              domain logic: catalog, pricing, nutrition, inventory,
                            recommendationEngine, mealPlanner, grocery, expiry,
                            analytics, storage, email, ai/(llmClient, vision, recipes, assistant)
  src/controllers, routes   REST API under /api
  src/data                  seed catalogue (96 ingredients), 42 recipes, substitutions
  src/scripts/seed.js       catalogue + optional demo account
  tests/                    node:test + supertest integration tests
```

All responses use the envelope `{ success, data, message?, meta? }`. Errors use `{ success:false, error:{ code, message, details? } }`.

## Getting started

### Prerequisites
- Node.js 20+ (tested on Node 22/24)
- MongoDB 6+ running locally, or a MongoDB Atlas connection string

### 1. Install
```bash
npm run install:all          # installs server/ and client/
```

### 2. Configure
```bash
cp server/.env.example server/.env
# edit server/.env: at minimum set MONGO_URI and a long random JWT_SECRET
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # generates a secret
```
`client/.env.example` is optional. In development, Vite proxies `/api` to `http://localhost:5000`.

### 3. Seed the database
```bash
npm run db:check     # verify the MongoDB connection + collection counts
npm run seed         # ingredient catalogue (96) + recipe library (42); safe to re-run
npm run seed:demo    # also creates the DEMO account with sample history
```
**Demo account** (only after `seed:demo`): `demo@aichefmate.app` / `DemoChef123`. The demo user has about 25 inventory items (some expiring or expired) and five months of sample consumption, waste, expense and nutrition history, so the analytics have something to show. This is sample data and is labelled as such in the app.

### 4. Run
```bash
npm run dev          # starts BOTH (API :5000 + app :5173) - or run them separately:
npm run dev:server   # API on http://localhost:5000
npm run dev:client   # app on http://localhost:5173
```

### Production build
```bash
npm run build                         # builds client/dist
NODE_ENV=production npm start         # Express serves the API and client/dist
```

## Environment variables (`server/.env`)

| Variable | Required | Description |
|---|---|---|
| `PORT` | no | API port (default 5000) |
| `MONGO_URI` | **yes** | MongoDB connection string |
| `JWT_SECRET` | **yes** (prod) | Long random secret. The server refuses to start in production without it |
| `JWT_EXPIRES_IN` | no | Token lifetime (default `7d`) |
| `CLIENT_URL` | no | Frontend URL (CORS and reset links) |
| `CORS_ORIGINS` | no | Comma-separated allowed origins |
| `AI_PROVIDER` | no | `gemini`, `anthropic` or `none` |
| `GEMINI_API_KEY` | for AI (gemini) | Free key from https://aistudio.google.com ("Get API key") |
| `GEMINI_MODEL` | no | Default `gemini-3.5-flash-lite` |
| `GEMINI_FALLBACK_MODELS` | no | Models tried when the main one is overloaded (503) or times out |
| `ANTHROPIC_API_KEY` | for AI (anthropic) | Claude key from the Anthropic Console |
| `AI_USE_SDK_DEFAULT_CREDENTIALS` | no | `true` to use `ant auth login` credentials locally instead of a key |
| `ANTHROPIC_MODEL` | no | Default `claude-opus-5-5` |
| `AI_ENABLE_FALLBACKS` | no | Server-side refusal fallbacks (beta), default `true`. Set `false` if your platform rejects it |
| `AI_TIMEOUT_MS` | no | AI request timeout |
| `VISION_PROVIDER` | no | `ai` (use the AI_PROVIDER model's vision) or `none` |
| `UPLOAD_MAX_MB` | no | Max image size (default 5) |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` / `_FOLDER` | no | Cloud image storage. Without them, images go to `server/uploads` |
| `SMTP_HOST` / `_PORT` / `_SECURE` / `_USER` / `_PASS`, `MAIL_FROM` | no | Password-reset email. Without them, see the dev fallback below |
| `PRICE_BASE_CURRENCY` | no | Currency of the seeded reference prices (USD) |
| `EXPIRY_SCAN_INTERVAL_MINUTES` | no | Background expiry scan interval (default 60) |

**No secret is ever sent to the browser.** The client only calls `/api`. `GET /api/health` reports which capabilities are configured (true/false), never the keys.

## What requires configuration

| Feature | Without configuration | To enable |
|---|---|---|
| AI recipe generation | Clear "AI not configured" notice, manual recipe form and rule-based recommendations | `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` |
| AI assistant | Disabled with a notice and links to recommendations and the planner | `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` |
| Ingredient recognition | API returns `503 VISION_NOT_CONFIGURED`. The Scan page offers manual bulk entry | an AI key with `VISION_PROVIDER=ai` |
| Image storage | Saved to `server/uploads`, served at `/uploads` | `CLOUDINARY_*` |
| Password reset email | In non-production, the reset link is logged to the server console **and** returned to the UI, labelled as development mode. In production the link is never returned | `SMTP_*` |

**Free option - Google Gemini:** create a key at https://aistudio.google.com ("Get API key", no card needed), then in `server/.env` set `AI_PROVIDER=gemini` and `GEMINI_API_KEY=...`. Free-tier models are sometimes briefly overloaded; the server retries and falls back to `GEMINI_FALLBACK_MODELS` automatically, and returns a clear "busy, try again" message if all of them are busy.

**Setting up Claude credentials (paid):** set `AI_PROVIDER=anthropic`. for local development the simplest option is `ant auth login` (Anthropic CLI browser sign-in) plus `AI_USE_SDK_DEFAULT_CREDENTIALS=true`. Otherwise create an API key in the Anthropic Console and set `ANTHROPIC_API_KEY`. AI output is requested as JSON-schema structured output and re-validated with Zod on the server, so malformed output is rejected rather than shown.

Recognition confidence values are estimated by the vision model and are not calibrated probabilities. The UI says so and always lets the user edit the results before saving.

## Testing
```bash
npm test     # server: 89 integration/unit tests (node:test + supertest)
```
The tests use the database `ai-chef-mate-test` on your local MongoDB and blank out all AI, Cloudinary and SMTP variables. AI behaviour is tested with an injected fake client. They cover: units, auth (including reset and token invalidation), cross-user isolation and ownership, inventory status and consumption, recommendation constraints and scoring, the planner within budget and replacement, AI validation and constraint violations, expiry notifications and nutrition.

## Deployment (Vercel frontend + Render backend)

The client and the API deploy separately. The client calls the API through `VITE_API_URL`; the API allows the client's origin through `CLIENT_URL` (CORS). Auth uses a bearer token, not cookies, so the two can live on different domains.

**1. Database: MongoDB Atlas (free M0)**
1. Create a free cluster, a database user, and under *Network Access* allow `0.0.0.0/0` (Render's free tier has no fixed IP).
2. Copy the connection string and add the database name: `mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/ai-chef-mate?retryWrites=true&w=majority`.
3. Load the catalogue and demo data once from your computer: `cd server`, then `MONGO_URI="<atlas uri>" npm run seed` (PowerShell: `$env:MONGO_URI="<atlas uri>"; npm run seed`).

**2. Backend: Render**
1. Render → *New* → *Blueprint* → pick this repository. `render.yaml` creates the `ai-chef-mate-api` web service (root `server`, `npm ci`, `npm start`, health check `/api/health`) and generates `JWT_SECRET`.
2. Fill in the secrets it asks for: `MONGO_URI`, `GEMINI_API_KEY`, `CLIENT_URL` (enter a placeholder for now and update it after step 3), and optionally the three `CLOUDINARY_*` values.
3. When it is live, open `https://<service>.onrender.com/api/health` and check `"database":"connected"`.

**3. Frontend: Vercel**
1. Vercel → *Add New Project* → import this repository → set **Root Directory** to `client` (Vite is detected; `vercel.json` adds the SPA rewrite so deep links such as `/app/recipes` work on refresh).
2. Environment variables: `VITE_API_URL=https://<service>.onrender.com/api` and `VITE_ASSET_URL=https://<service>.onrender.com`.
3. Deploy, then set `CLIENT_URL` on Render to the Vercel URL (for example `https://ai-chef-mate.vercel.app`) and let Render redeploy.

**Limits of the free tiers**
- Render's free service sleeps after about 15 minutes without traffic. The first request after that takes roughly 30–60 seconds. Open the health URL before a demo.
- Render's free disk is wiped on every restart or deploy, so photos stored in `server/uploads` disappear. Set the Cloudinary variables (free tier) to keep uploaded and dish photos.
- `VITE_*` values are baked in at build time. Redeploy the client on Vercel after changing them.
- Vercel preview deployments have their own URLs. To use them, add those URLs to `CORS_ORIGINS` on Render (comma-separated).

## Security

- bcrypt password hashing. JWT with a `tokenVersion` check, so logout-all and password changes invalidate old tokens.
- Helmet, a CORS allowlist, a 1 MB JSON limit, and rate limits (global, auth, AI and upload).
- Zod validation on every input, and NoSQL operator/dotted-key sanitisation.
- Upload validation: MIME allowlist, size limit and a **magic-byte check** of the file contents.
- Every query is scoped to `req.user._id`, so other users' documents return 404.
- Reset tokens are stored hashed with a 30-minute expiry. Forgot-password does not reveal whether an account exists.
- Production error responses hide internals.

## API reference

Base URL `/api`. All routes except those marked *public* need `Authorization: Bearer <token>`.

**Health & auth**
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | *public*. DB status and capability flags |
| POST | `/auth/register` | *public*. `{name, email, password}` returns `{token, user, preferences}` |
| POST | `/auth/login` | *public*. `{email, password}` |
| POST | `/auth/forgot-password` | *public*. `{email}` (dev: `data.devResetLink`) |
| POST | `/auth/reset-password` | *public*. `{token, password}` |
| GET | `/auth/me` | current user and preferences |
| PATCH | `/auth/profile` | `{name?, avatarUrl?}` |
| POST | `/auth/change-password` | `{currentPassword, newPassword}` |
| POST | `/auth/logout-all` | invalidates all tokens |

**Preferences, prices, ingredients, dashboard**
| Method | Path | Notes |
|---|---|---|
| GET/PUT | `/preferences` | partial updates allowed |
| GET | `/prices` | reference prices with your overrides |
| PUT | `/prices/:ingredientId` | `{price}` per catalogue price unit, or `{price:null}` to reset |
| GET | `/ingredients?q=` | catalogue search |
| GET | `/ingredients/meta` | categories, units, storage |
| GET | `/ingredients/match?name=` | fuzzy match to the catalogue |
| GET | `/ingredients/:id` | |
| GET | `/dashboard` | aggregated dashboard |

**Inventory & recognition**
| Method | Path | Notes |
|---|---|---|
| GET | `/inventory` | `search, category, status, storage, sort, page, limit` |
| GET | `/inventory/summary` | counts by status |
| POST | `/inventory` | create item |
| POST | `/inventory/bulk` | `{items:[...]}` (recognition or manual) |
| POST | `/inventory/upload-image` | multipart `image` |
| GET/PATCH/DELETE | `/inventory/:id` | |
| POST | `/inventory/:id/consume` | `{quantity, unit, reason?}` |
| POST | `/inventory/:id/discard` | `{quantity?, reason?, action?: discarded or expired}` |
| GET | `/recognition/status` | configured? |
| POST | `/recognition` | multipart `image`, returns detections (503 if not configured) |
| POST | `/recognition/receipt` | multipart `image`: reads a grocery receipt and returns editable lines (prices only as printed) and warnings; nothing is saved |

**Recipes**
| Method | Path | Notes |
|---|---|---|
| GET | `/recipes` | `search, cuisine, mealType, difficulty, maxTime, diet, favourites, mine, respectPreferences, sort, page, limit` |
| GET | `/recipes/cuisines` | |
| GET | `/recipes/favourites` | |
| GET | `/recipes/recommendations` | `mealType, maxTime, cuisine, expiringOnly, budgetOnly, limit` |
| GET | `/recipes/expiring` | rescue recipes |
| POST | `/recipes/ai-generate` | AI draft, validated (503 / 422) |
| POST | `/recipes/from-photo` | multipart `image` (+ `servings`, `hint`): identify a cooked dish and return an unsaved recipe draft with analysis and warnings |
| POST | `/recipes` | create a user recipe |
| GET/PUT/DELETE | `/recipes/:id` | detail includes analysis, substitutions, reviews |
| POST | `/recipes/:id/favourite` | toggle |
| POST | `/recipes/:id/rate` | `{rating 1-5, review?}` |
| POST | `/recipes/:id/reject` | "not for me" signal |
| POST | `/recipes/:id/adapt` | `{goal, note?}`: AI-adapted unsaved draft with changes and a before/after comparison (503 / 422) |
| POST | `/recipes/:id/cook` | `{servings, deductInventory, logNutrition, mealType}` |

**Meal plans & grocery**
| Method | Path | Notes |
|---|---|---|
| POST | `/meal-plans/generate` | `{type: daily or weekly, startDate?}` |
| GET | `/meal-plans` / `/meal-plans/current` | |
| GET/DELETE | `/meal-plans/:id` | |
| POST | `/meal-plans/:id/regenerate` | keeps locked meals |
| PATCH | `/meal-plans/:id/meals/:mealId` | `{status?, servings?, locked?}` |
| GET | `/meal-plans/:id/meals/:mealId/alternatives?cheaper=true` | |
| POST | `/meal-plans/:id/meals/:mealId/replace` | `{recipeId?, reject?}` |
| GET/POST | `/grocery-lists` | |
| POST | `/grocery-lists/from-plan` | `{mealPlanId}` |
| GET/PATCH/DELETE | `/grocery-lists/:id` | |
| POST | `/grocery-lists/:id/items` | manual item |
| PATCH/DELETE | `/grocery-lists/:id/items/:itemId` | `{purchased, addToInventory, quantity, ...}` |

**Nutrition, analytics, assistant, notifications**
| Method | Path | Notes |
|---|---|---|
| POST | `/nutrition` | log an entry (manual or `recipeId`) |
| GET | `/nutrition` | `from, to, days` |
| GET | `/nutrition/daily?date=` | totals vs targets |
| GET | `/nutrition/weekly?days=` | |
| DELETE | `/nutrition/:id` | |
| GET | `/analytics/overview?months=3,6 or 12` | |
| GET | `/analytics/waste` | |
| GET | `/insights/weekly` | this week's facts and any cached report (no AI call) |
| POST | `/insights/weekly` | `{refresh?, language?: en or roman_urdu}`: AI weekly report (503 if not configured) |
| GET | `/analytics/ledger?action=` | consumed, discarded or expired |
| GET | `/assistant/status` | configured and suggestions |
| GET | `/assistant/conversations` | |
| POST | `/assistant/messages` | `{message, conversationId?, page?, cooking?}` (`cooking` = recipe, step and servings from cooking mode) |
| POST | `/assistant/speech-text` | `{text}` - Urdu reply in Devanagari script, only so a Hindi voice can read it aloud (Chrome has no Urdu voice); nothing is stored |
| GET/DELETE | `/assistant/conversations/:id` | |
| GET | `/notifications` | `unread, page, limit` |
| GET | `/notifications/unread-count` | |
| POST | `/notifications/read-all` | |
| PATCH | `/notifications/:id/read` | |
| DELETE | `/notifications/:id` | |

## Data sources & limitations

- **Nutrition:** approximate per-100 g values based on USDA FoodData Central reference data, compiled into the seed catalogue. Accuracy depends on unit conversions (for example grams per piece) and on which ingredients match the catalogue. Unmatched ingredients lower the completeness score shown with every value.
- **Prices:** estimated USD reference prices in the seed catalogue. Users can override any price and set their currency and conversion rate. **Not live market data.**
- **Recipe images:** Unsplash photography (hot-linked).
- Recommendations are rule-based and explainable. Interaction signals (favourites, ratings, cooks, rejections) adjust an affinity component only when such data exists.
