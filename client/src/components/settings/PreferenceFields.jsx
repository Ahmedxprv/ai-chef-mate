import { useEffect, useState } from 'react'
import { Leaf, Fish, Drumstick, Sprout, Check } from 'lucide-react'
import { Input, Select, TagInput, Toggle, Segmented, cx } from '../ui'
import { get } from '../../services/api'
import { CURRENCIES } from '../../utils/format'

export const DIETS = [
  { value: 'omnivore', label: 'Omnivore', icon: Drumstick, text: 'Everything, including meat and fish' },
  { value: 'pescatarian', label: 'Pescatarian', icon: Fish, text: 'Vegetarian plus fish and seafood' },
  { value: 'vegetarian', label: 'Vegetarian', icon: Leaf, text: 'No meat or fish. Includes eggs and dairy' },
  { value: 'vegan', label: 'Vegan', icon: Sprout, text: 'No animal products at all' },
]
export const GOALS = [
  { value: 'maintain', label: 'Maintain', text: 'Balanced everyday eating' },
  { value: 'eat_healthier', label: 'Eat healthier', text: 'More fibre and whole foods' },
  { value: 'lose_weight', label: 'Lose weight', text: 'Lighter, lower-calorie meals' },
  { value: 'gain_muscle', label: 'Gain muscle', text: 'Higher-protein meals' },
]
export const ALLERGY_SUGGESTIONS = ['peanut', 'tree nut', 'milk', 'egg', 'gluten', 'soy', 'fish', 'shellfish', 'sesame']
const DISLIKE_SUGGESTIONS = ['mushroom', 'cilantro', 'olives', 'eggplant', 'onion', 'coconut']
const FALLBACK_CUISINES = ['American', 'Chinese', 'French', 'Indian', 'Italian', 'Japanese', 'Mediterranean', 'Mexican', 'Middle Eastern', 'Pakistani', 'Thai']

/** Only the fields the preferences endpoint accepts (avoids sending server-managed fields back). */
export const EDITABLE_KEYS = ['dietType', 'allergies', 'dislikedIngredients', 'favouriteCuisines', 'maxCookingTime', 'skillLevel', 'householdSize', 'currency', 'currencyRate',
  'dailyBudget', 'weeklyBudget', 'mealsPerDay', 'includeSnacks', 'nutritionGoal', 'nutritionTargets', 'expiryAlertDays', 'notifications']

export function pickEditable(prefs) {
  const out = {}
  EDITABLE_KEYS.forEach((k) => { if (prefs?.[k] !== undefined) out[k] = prefs[k] })
  if (out.nutritionTargets) { const { calories, protein, carbs, fat, fiber } = out.nutritionTargets; out.nutritionTargets = { calories, protein, carbs, fat, fiber } }
  if (out.notifications) { const { expiry, lowStock, budget } = out.notifications; out.notifications = { expiry, lowStock, budget } }
  return out
}

/** Returns an error map for numeric fields, empty when valid. */
export function validatePrefs(v) {
  const e = {}
  const n = (x) => typeof x === 'number' && Number.isFinite(x)
  if (!n(v.maxCookingTime) || v.maxCookingTime < 5 || v.maxCookingTime > 600) e.maxCookingTime = 'Between 5 and 600 minutes'
  if (!n(v.householdSize) || v.householdSize < 1 || v.householdSize > 20) e.householdSize = 'Between 1 and 20 people'
  if (!n(v.dailyBudget) || v.dailyBudget < 0) e.dailyBudget = 'Enter a positive amount'
  if (!n(v.weeklyBudget) || v.weeklyBudget < 0) e.weeklyBudget = 'Enter a positive amount'
  if (!n(v.currencyRate) || v.currencyRate <= 0) e.currencyRate = 'Must be greater than 0'
  if (!n(v.expiryAlertDays) || v.expiryAlertDays < 1 || v.expiryAlertDays > 14) e.expiryAlertDays = 'Between 1 and 14 days'
  ;['calories', 'protein', 'carbs', 'fat', 'fiber'].forEach((k) => { if (!n(v.nutritionTargets?.[k]) || v.nutritionTargets[k] < 0) e[k] = 'Invalid' })
  return e
}

const numVal = (e) => (e.target.value === '' ? NaN : Number(e.target.value))

export function useCuisines() {
  const [list, setList] = useState(FALLBACK_CUISINES)
  useEffect(() => {
    get('/recipes/cuisines').then(({ data }) => { if (data?.length) setList([...new Set([...data, ...FALLBACK_CUISINES])].sort()) }).catch(() => {})
  }, [])
  return list
}

export function DietPicker({ value, onChange }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {DIETS.map((d) => {
        const active = value === d.value
        return (
          <button type="button" key={d.value} onClick={() => onChange(d.value)} aria-pressed={active}
            className={cx('flex items-start gap-3 rounded-2xl border p-4 text-left transition-all', active ? 'border-brand bg-brand-soft ring-4 ring-brand/10' : 'border-line bg-surface hover:border-line-strong')}>
            <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl', active ? 'bg-brand text-brand-ink' : 'bg-surface-2 text-ink-2')}><d.icon className="size-5" /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold text-ink">{d.label}</span><span className="mt-0.5 block text-xs text-muted">{d.text}</span></span>
            {active && <Check className="size-4 text-brand" />}
          </button>
        )
      })}
    </div>
  )
}

export function RestrictionFields({ value, onChange }) {
  return (
    <div className="space-y-6">
      <div>
        <p className="mb-1.5 text-sm font-medium text-ink-2">Allergies & intolerances</p>
        <TagInput value={value.allergies || []} onChange={(allergies) => onChange({ allergies })} placeholder="e.g. peanut, gluten" suggestions={ALLERGY_SUGGESTIONS} />
        <p className="mt-1.5 text-xs text-muted">Recipes containing these are excluded from recommendations and plans. Always double-check labels yourself.</p>
      </div>
      <div>
        <p className="mb-1.5 text-sm font-medium text-ink-2">Ingredients you dislike</p>
        <TagInput value={value.dislikedIngredients || []} onChange={(dislikedIngredients) => onChange({ dislikedIngredients })} placeholder="e.g. mushroom" suggestions={DISLIKE_SUGGESTIONS} />
      </div>
    </div>
  )
}

export function CuisinePicker({ value = [], onChange, cuisines }) {
  const toggle = (c) => onChange(value.includes(c) ? value.filter((x) => x !== c) : [...value, c].slice(0, 20))
  return (
    <div className="flex flex-wrap gap-2">
      {cuisines.map((c) => {
        const on = value.includes(c)
        return (
          <button type="button" key={c} onClick={() => toggle(c)} aria-pressed={on}
            className={cx('inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium transition', on ? 'border-brand bg-brand text-brand-ink' : 'border-line-strong bg-surface text-ink-2 hover:border-brand hover:text-brand')}>
            {on && <Check className="size-3.5" />}{c}
          </button>
        )
      })}
    </div>
  )
}

export function CookingFields({ value, onChange, errors = {} }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Input label="Max cooking time (minutes)" type="number" min={5} max={600} value={Number.isNaN(value.maxCookingTime) ? '' : value.maxCookingTime} onChange={(e) => onChange({ maxCookingTime: numVal(e) })} error={errors.maxCookingTime} />
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-ink-2">Skill level</p>
        <Segmented value={value.skillLevel} onChange={(skillLevel) => onChange({ skillLevel })} options={[{ value: 'easy', label: 'Beginner' }, { value: 'medium', label: 'Home cook' }, { value: 'hard', label: 'Confident' }]} />
      </div>
      <Input label="Household size" type="number" min={1} max={20} value={Number.isNaN(value.householdSize) ? '' : value.householdSize} onChange={(e) => onChange({ householdSize: numVal(e) })} error={errors.householdSize} hint="Recipe servings and plan costs scale to this" />
      <Select label="Meals per day" value={value.mealsPerDay} onChange={(e) => onChange({ mealsPerDay: Number(e.target.value) })} options={[{ value: 2, label: '2 (lunch & dinner)' }, { value: 3, label: '3 (breakfast, lunch, dinner)' }, { value: 4, label: '4 (with a snack)' }]} />
    </div>
  )
}

export function BudgetFields({ value, onChange, errors = {}, baseCurrency = 'USD' }) {
  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-3">
        <Select label="Currency" value={value.currency} onChange={(e) => onChange({ currency: e.target.value })} options={[...new Set([...CURRENCIES, value.currency].filter(Boolean))]} />
        <Input label={`Daily budget (${value.currency})`} type="number" min={0} step="0.5" value={Number.isNaN(value.dailyBudget) ? '' : value.dailyBudget} onChange={(e) => onChange({ dailyBudget: numVal(e) })} error={errors.dailyBudget} />
        <Input label={`Weekly budget (${value.currency})`} type="number" min={0} step="1" value={Number.isNaN(value.weeklyBudget) ? '' : value.weeklyBudget} onChange={(e) => onChange({ weeklyBudget: numVal(e) })} error={errors.weeklyBudget} />
      </div>
      <Input label={`Exchange rate: 1 ${baseCurrency} = ? ${value.currency}`} type="number" min={0.0001} step="any" value={Number.isNaN(value.currencyRate) ? '' : value.currencyRate} onChange={(e) => onChange({ currencyRate: numVal(e) })} error={errors.currencyRate}
        hint={`Reference prices are stored in ${baseCurrency}. Enter your own rate; it is not fetched live. Use 1 if your currency is ${baseCurrency}.`} />
      <Toggle checked={!!value.includeSnacks} onChange={(includeSnacks) => onChange({ includeSnacks })} label="Include snacks in meal plans" description="Adds a snack slot when the plan has room in the budget" />
    </div>
  )
}

export function NutritionFields({ value, onChange, errors = {} }) {
  const t = value.nutritionTargets || {}
  const setT = (k) => (e) => onChange({ nutritionTargets: { ...t, [k]: numVal(e) } })
  const v = (x) => (Number.isNaN(x) || x == null ? '' : x)
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {GOALS.map((g) => {
          const on = value.nutritionGoal === g.value
          return (
            <button type="button" key={g.value} onClick={() => onChange({ nutritionGoal: g.value })} aria-pressed={on}
              className={cx('rounded-2xl border p-3.5 text-left transition', on ? 'border-brand bg-brand-soft ring-4 ring-brand/10' : 'border-line bg-surface hover:border-line-strong')}>
              <span className="block text-sm font-semibold text-ink">{g.label}</span><span className="block text-xs text-muted">{g.text}</span>
            </button>
          )
        })}
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <Input label="Calories" type="number" min={0} value={v(t.calories)} onChange={setT('calories')} error={errors.calories} />
        <Input label="Protein (g)" type="number" min={0} value={v(t.protein)} onChange={setT('protein')} error={errors.protein} />
        <Input label="Carbs (g)" type="number" min={0} value={v(t.carbs)} onChange={setT('carbs')} error={errors.carbs} />
        <Input label="Fat (g)" type="number" min={0} value={v(t.fat)} onChange={setT('fat')} error={errors.fat} />
        <Input label="Fibre (g)" type="number" min={0} value={v(t.fiber)} onChange={setT('fiber')} error={errors.fiber} />
      </div>
      <p className="text-xs text-muted">Daily targets used for tracking only. They are general reference values, not medical advice. Consult a qualified professional for personalised dietary guidance.</p>
    </div>
  )
}

export function AlertFields({ value, onChange, errors = {} }) {
  const n = value.notifications || {}
  return (
    <div className="space-y-5">
      <Input label="Warn me this many days before expiry" type="number" min={1} max={14} value={Number.isNaN(value.expiryAlertDays) ? '' : value.expiryAlertDays} onChange={(e) => onChange({ expiryAlertDays: numVal(e) })} error={errors.expiryAlertDays} containerClass="max-w-xs" />
      <div className="space-y-4 rounded-2xl border border-line p-4">
        <Toggle checked={n.expiry !== false} onChange={(expiry) => onChange({ notifications: { ...n, expiry } })} label="Expiry alerts" description="Items expiring soon and items that have expired" />
        <Toggle checked={n.lowStock !== false} onChange={(lowStock) => onChange({ notifications: { ...n, lowStock } })} label="Low stock alerts" description="When an item drops below its low-stock threshold" />
        <Toggle checked={n.budget !== false} onChange={(budget) => onChange({ notifications: { ...n, budget } })} label="Budget alerts" description="When a generated meal plan's estimated cost is over your budget" />
      </div>
    </div>
  )
}
