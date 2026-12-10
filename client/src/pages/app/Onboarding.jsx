import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import { ArrowLeft, ArrowRight, Check, Salad, ShieldAlert, Globe2, ChefHat, Wallet, Apple, Bell } from 'lucide-react'
import { Button, Card, cx } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { apiError } from '../../services/api'
import {
  DietPicker, RestrictionFields, CuisinePicker, CookingFields, BudgetFields, NutritionFields, AlertFields,
  pickEditable, validatePrefs, useCuisines,
} from '../../components/settings/PreferenceFields'

const STEPS = [
  { key: 'diet', title: 'How do you eat?', text: 'We only recommend recipes that match your diet.', icon: Salad, fields: [] },
  { key: 'restrictions', title: 'Allergies and dislikes', text: 'Recipes with these ingredients are left out of suggestions and plans.', icon: ShieldAlert, fields: [] },
  { key: 'cuisines', title: 'Favourite cuisines', text: 'Pick a few. Matching recipes get a small boost.', icon: Globe2, fields: [] },
  { key: 'cooking', title: 'Your cooking style', text: 'Time, skill and how many people you cook for.', icon: ChefHat, fields: ['maxCookingTime', 'householdSize'] },
  { key: 'budget', title: 'Food budget', text: 'Used for meal plans and estimated costs.', icon: Wallet, fields: ['dailyBudget', 'weeklyBudget', 'currencyRate'] },
  { key: 'nutrition', title: 'Nutrition goal', text: 'Optional daily targets for tracking.', icon: Apple, fields: ['calories', 'protein', 'carbs', 'fat', 'fiber'] },
  { key: 'alerts', title: 'Expiry alerts', text: 'Choose when to be reminded about food.', icon: Bell, fields: ['expiryAlertDays'] },
]

export default function Onboarding() {
  const { preferences, savePreferences, user } = useAuth()
  const navigate = useNavigate()
  const cuisines = useCuisines()
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const [value, setValue] = useState(() => pickEditable(preferences || {}))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const onChange = (patch) => { setValue((v) => ({ ...v, ...patch })); setErrors({}) }
  const current = STEPS[step]
  const last = step === STEPS.length - 1

  const save = async (complete) => {
    setSaving(true)
    try {
      await savePreferences(complete ? { ...value, onboardingCompleted: true } : { onboardingCompleted: true })
      toast.success(complete ? 'Your kitchen is set up!' : 'You can update preferences any time in Settings')
      navigate('/app', { replace: true })
    } catch (err) {
      toast.error(apiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  const next = () => {
    const all = validatePrefs(value)
    const stepErrs = Object.fromEntries(Object.entries(all).filter(([k]) => current.fields.includes(k)))
    if (Object.keys(stepErrs).length) { setErrors(stepErrs); return }
    if (last) {
      if (Object.keys(all).length) { toast.error('Please fix the highlighted values'); return }
      save(true)
      return
    }
    setDir(1); setStep(step + 1)
  }
  const back = () => { setDir(-1); setStep(Math.max(0, step - 1)) }

  const body = {
    diet: <DietPicker value={value.dietType} onChange={(dietType) => onChange({ dietType })} />,
    restrictions: <RestrictionFields value={value} onChange={onChange} />,
    cuisines: <CuisinePicker value={value.favouriteCuisines} onChange={(favouriteCuisines) => onChange({ favouriteCuisines })} cuisines={cuisines} />,
    cooking: <CookingFields value={value} onChange={onChange} errors={errors} />,
    budget: <BudgetFields value={value} onChange={onChange} errors={errors} />,
    nutrition: <NutritionFields value={value} onChange={onChange} errors={errors} />,
    alerts: <AlertFields value={value} onChange={onChange} errors={errors} />,
  }[current.key]

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand">Welcome{user?.name ? `, ${user.name.split(' ')[0]}` : ''}</p>
          <h1 className="mt-1 font-display text-3xl text-ink">Let's personalise your kitchen</h1>
        </div>
        <Button variant="ghost" size="sm" onClick={() => save(false)} disabled={saving}>Skip for now</Button>
      </div>

      <ol className="mb-6 flex gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex-1">
            <button type="button" onClick={() => i < step && (setDir(-1), setStep(i))} disabled={i >= step} aria-label={`Step ${i + 1}: ${s.title}`}
              className={cx('h-1.5 w-full rounded-full transition-colors', i <= step ? 'bg-brand' : 'bg-surface-3', i < step && 'cursor-pointer hover:opacity-80')} />
          </li>
        ))}
      </ol>

      <Card className="overflow-hidden p-6 sm:p-8">
        <AnimatePresence mode="wait" custom={dir}>
          <motion.div key={current.key} custom={dir} initial={{ opacity: 0, x: dir * 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -30 }} transition={{ duration: 0.22 }}>
            <div className="mb-6 flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><current.icon className="size-5" /></span>
              <div>
                <p className="text-xs font-medium text-muted">Step {step + 1} of {STEPS.length}</p>
                <h2 className="font-display text-2xl text-ink">{current.title}</h2>
                <p className="mt-0.5 text-sm text-muted">{current.text}</p>
              </div>
            </div>
            {body}
          </motion.div>
        </AnimatePresence>

        <div className="mt-8 flex items-center justify-between border-t border-line pt-5">
          <Button variant="ghost" icon={ArrowLeft} onClick={back} disabled={step === 0 || saving}>Back</Button>
          <Button onClick={next} loading={saving} iconRight={last ? Check : ArrowRight}>{last ? 'Finish setup' : 'Continue'}</Button>
        </div>
      </Card>
    </div>
  )
}
