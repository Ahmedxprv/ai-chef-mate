import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { PlayCircle, Wand2,
  ArrowLeft, Clock, Users, Flame, Heart, Star, ChefHat, Check, Minus, Plus, ShoppingCart, AlertTriangle, Pencil, Trash2, Sparkles, Repeat, Info, CircleCheck, CircleDashed, UtensilsCrossed,
} from 'lucide-react'
import { get, post, put, del, apiError } from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext'
import { Button, Badge, Card, CardHeader, Modal, Select, Toggle, Textarea, SmartImage, ErrorState, Skeleton, ProgressBar, useConfirm, cx } from '../../components/ui'
import { EstimateNote } from '../../components/shared'
import RecipeForm from '../../components/recipes/RecipeForm'
import CookingMode from '../../components/recipes/CookingMode'
import AdaptRecipe from '../../components/recipes/AdaptRecipe'
import { addToGroceryList, MEAL_OPTIONS } from '../../components/recipes/helpers'
import { money, minutes, qty, capitalize, relativeTime } from '../../utils/format'

function Stars({ value, onChange, size = 'size-6' }) {
  const [hover, setHover] = useState(0)
  return (
    <div className="flex gap-0.5" onMouseLeave={() => setHover(0)} role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onMouseEnter={() => setHover(n)} onClick={() => onChange(n)} className="p-0.5">
          <Star className={cx(size, (hover || value) >= n ? 'fill-[var(--series-5)] text-[var(--series-5)]' : 'text-line-strong')} />
        </button>
      ))}
    </div>
  )
}

function CookModal({ open, onClose, recipe, servings, onDone }) {
  const [form, setForm] = useState({ servings, mealType: recipe.mealTypes?.[0] || 'dinner', deductInventory: true, logNutrition: true })
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const submit = async () => {
    setBusy(true)
    try {
      const { data, message } = await post(`/recipes/${recipe._id}/cook`, { ...form, servings: Number(form.servings) })
      setResult(data)
      toast.success(message)
      window.dispatchEvent(new Event('acm:notifications'))
      onDone?.()
    } catch (e) { toast.error(apiError(e).message) } finally { setBusy(false) }
  }
  const close = () => { setResult(null); onClose() }
  return (
    <Modal open={open} onClose={close} title={result ? 'Enjoy your meal!' : `Cook ${recipe.title}`} size="sm"
      footer={result ? <Button onClick={close}>Done</Button> : <><Button variant="secondary" onClick={close}>Cancel</Button><Button icon={ChefHat} loading={busy} onClick={submit}>I cooked this</Button></>}>
      {!result ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="mb-1.5 text-sm font-medium text-ink-2">Servings</p>
              <div className="flex h-10 items-center justify-between rounded-xl border border-line-strong px-1">
                <button type="button" aria-label="Fewer servings" onClick={() => setForm({ ...form, servings: Math.max(0.5, form.servings - (form.servings > 1 ? 1 : 0.5)) })} className="grid size-8 place-items-center rounded-lg hover:bg-surface-2"><Minus className="size-4" /></button>
                <span className="text-sm font-semibold tabular-nums">{form.servings}</span>
                <button type="button" aria-label="More servings" onClick={() => setForm({ ...form, servings: Math.min(50, form.servings + 1) })} className="grid size-8 place-items-center rounded-lg hover:bg-surface-2"><Plus className="size-4" /></button>
              </div>
            </div>
            <Select label="Meal" value={form.mealType} onChange={(e) => setForm({ ...form, mealType: e.target.value })} options={MEAL_OPTIONS} />
          </div>
          <Toggle checked={form.deductInventory} onChange={(v) => setForm({ ...form, deductInventory: v })} label="Update my kitchen inventory" description="Subtracts the ingredients used from matching inventory items." />
          <Toggle checked={form.logNutrition} onChange={(v) => setForm({ ...form, logNutrition: v })} label="Log to nutrition tracker" description="Adds one serving to today's log (estimated values)." />
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          {result.deducted?.length > 0 ? (
            <div>
              <p className="mb-2 font-medium text-ink">Updated in your kitchen</p>
              <ul className="space-y-1">{result.deducted.map((d, i) => <li key={i} className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-1.5"><span className="capitalize text-ink-2">{d.name}</span><span className="tabular-nums text-muted">−{qty(d.quantity, d.unit)}</span></li>)}</ul>
            </div>
          ) : <p className="text-muted">No inventory changes were made.</p>}
          {result.notInKitchen?.length > 0 && (
            <div className="rounded-xl bg-warning-soft/60 p-3">
              <p className="font-medium text-ink">Not found in your kitchen</p>
              <p className="mt-0.5 text-ink-2">{result.notInKitchen.join(', ')}</p>
            </div>
          )}
          {result.nutritionRecord && <p className="flex items-center gap-1.5 text-muted"><CircleCheck className="size-4 text-good" />Logged {Math.round(result.nutritionRecord.calories)} kcal to your nutrition tracker.</p>}
        </div>
      )}
    </Modal>
  )
}

export default function RecipeDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const { user, currency } = useAuth()
  const { data, loading, error, reload, refresh, setData } = useApi(() => get(`/recipes/${id}`), [id])
  const [servings, setServings] = useState(null)
  const [done, setDone] = useState({})
  const [cookOpen, setCookOpen] = useState(false)
  const [cooking, setCooking] = useState(false)
  const [adaptOpen, setAdaptOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [review, setReview] = useState(null)
  const [busy, setBusy] = useState('')

  const recipe = data?.recipe
  const analysis = data?.analysis
  const baseServings = recipe?.servings || 1
  const sv = servings ?? analysis?.servings ?? baseServings
  const scale = sv / baseServings
  const missingNames = useMemo(() => new Set((analysis?.missing || []).map((m) => m.name)), [analysis])
  const isOwner = recipe && recipe.createdBy && String(recipe.createdBy) === String(user?._id || user?.id)

  if (loading) return (
    <div className="space-y-6">
      <Skeleton className="h-72 w-full rounded-3xl" />
      <div className="grid gap-6 lg:grid-cols-3"><Skeleton className="h-96 lg:col-span-1" /><Skeleton className="h-96 lg:col-span-2" /></div>
    </div>
  )
  if (error) return <ErrorState error={error} onRetry={reload} title={error.status === 404 ? 'Recipe not found' : undefined} />
  if (!recipe) return null

  const toggleFav = async () => {
    try {
      const { data: d, message } = await post(`/recipes/${id}/favourite`)
      setData((s) => ({ ...s, isFavourite: d.isFavourite }))
      toast.success(message)
    } catch (e) { toast.error(apiError(e).message) }
  }
  const rate = async (rating, text) => {
    setBusy('rate')
    try {
      const { data: d, message } = await post(`/recipes/${id}/rate`, { rating, ...(text ? { review: text } : {}) })
      setData((s) => ({ ...s, myRating: { rating, review: text || s.myRating?.review || '' }, recipe: { ...s.recipe, ratingAvg: d.ratingAvg, ratingCount: d.ratingCount } }))
      toast.success(message)
      setReview(null)
      refresh()
    } catch (e) { toast.error(apiError(e).message) } finally { setBusy('') }
  }
  const addMissing = async () => {
    setBusy('grocery')
    try {
      const items = (analysis?.missing || []).map((m) => ({ ...m, quantity: (m.quantity / (analysis.servings || sv)) * sv }))
      const listId = await addToGroceryList(items, `For ${recipe.title}`.slice(0, 80))
      toast.success(`${items.length} item${items.length > 1 ? 's' : ''} added to your grocery list`, { action: { label: 'View', onClick: () => navigate(`/app/grocery/${listId}`) } })
    } catch (e) { toast.error(apiError(e).message) } finally { setBusy('') }
  }
  const remove = async () => {
    if (!(await confirm({ title: 'Delete recipe?', message: `"${recipe.title}" will be removed permanently.`, danger: true, confirmText: 'Delete' }))) return
    try { await del(`/recipes/${id}`); toast.success('Recipe deleted'); navigate('/app/recipes?tab=mine') } catch (e) { toast.error(apiError(e).message) }
  }
  const saveEdit = async (payload) => {
    setBusy('edit')
    try { await put(`/recipes/${id}`, payload); toast.success('Recipe updated'); setEditOpen(false); refresh() } catch (e) { toast.error(apiError(e).message) } finally { setBusy('') }
  }

  const n = recipe.nutrition || {}
  const completeness = n.completeness ?? 1
  const stepsDone = Object.values(done).filter(Boolean).length

  return (
    <div className="space-y-6">
      <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/app/recipes'))} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" />Back</button>

      {/* Hero */}
      <div className="relative overflow-hidden rounded-3xl">
        <SmartImage src={recipe.imageUrl} alt={recipe.title} className="h-64 w-full sm:h-80" />
        <div className="absolute inset-0 bg-gradient-to-t from-forest-950/85 via-forest-950/30 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-4 p-5 text-white sm:flex-row sm:items-end sm:justify-between sm:p-8">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium backdrop-blur">{recipe.cuisine}</span>
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium capitalize backdrop-blur">{recipe.difficulty}</span>
              {recipe.source === 'ai' && <span className="inline-flex items-center gap-1 rounded-full bg-forest-600/90 px-2.5 py-0.5 text-xs font-medium"><Sparkles className="size-3" />AI-generated</span>}
              {recipe.diet?.vegan ? <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs backdrop-blur">Vegan</span> : recipe.diet?.vegetarian ? <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs backdrop-blur">Vegetarian</span> : null}
            </div>
            <h1 className="font-display text-3xl leading-tight sm:text-4xl">{recipe.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/85">
              <span className="inline-flex items-center gap-1"><Clock className="size-4" />{minutes((recipe.prepTime || 0) + (recipe.cookTime || 0))}</span>
              {n.calories > 0 && <span className="inline-flex items-center gap-1"><Flame className="size-4" />{Math.round(n.calories)} kcal / serving</span>}
              {recipe.ratingCount > 0 && <span className="inline-flex items-center gap-1"><Star className="size-4 fill-current" />{recipe.ratingAvg} ({recipe.ratingCount})</span>}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="secondary" icon={Heart} onClick={toggleFav} className={cx('border-white/30 bg-white/15 text-white backdrop-blur hover:bg-white/25', data.isFavourite && '[&_svg]:fill-current')}>{data.isFavourite ? 'Saved' : 'Save'}</Button>
            {recipe.steps?.length > 0 && <Button icon={PlayCircle} onClick={() => setCooking(true)}>Start cooking</Button>}
            <Button variant="secondary" icon={ChefHat} onClick={() => setCookOpen(true)} className="border-white/30 bg-white/15 text-white backdrop-blur hover:bg-white/25">I cooked this</Button>
          </div>
        </div>
      </div>

      {recipe.description && <p className="max-w-3xl text-[15px] text-ink-2">{recipe.description}</p>}

      {data.warnings?.length > 0 && (
        <div className="space-y-2">{data.warnings.map((w) => <div key={w} className="flex items-start gap-2 rounded-xl bg-warning-soft/70 px-4 py-3 text-sm text-ink-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />{w}</div>)}</div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="soft" size="sm" icon={Wand2} onClick={() => setAdaptOpen(true)}>Adapt with AI</Button>
        {isOwner && <>
          <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditOpen(true)}>Edit recipe</Button>
          <Button variant="danger-soft" size="sm" icon={Trash2} onClick={remove}>Delete</Button>
        </>}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_1fr]">
        <div className="space-y-6">
          {/* Ingredients */}
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-ink">Ingredients</h2>
              <div className="flex items-center gap-1 rounded-xl border border-line-strong p-0.5">
                <button aria-label="Fewer servings" onClick={() => setServings(Math.max(1, sv - 1))} className="grid size-7 place-items-center rounded-lg hover:bg-surface-2"><Minus className="size-3.5" /></button>
                <span className="inline-flex items-center gap-1 px-1.5 text-sm font-medium tabular-nums"><Users className="size-3.5 text-muted" />{sv}</span>
                <button aria-label="More servings" onClick={() => setServings(Math.min(50, sv + 1))} className="grid size-7 place-items-center rounded-lg hover:bg-surface-2"><Plus className="size-3.5" /></button>
              </div>
            </div>
            <ul className="divide-y divide-line">
              {recipe.ingredients.map((ing, i) => {
                const missing = missingNames.has(ing.name)
                return (
                  <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
                    {missing ? <CircleDashed className="size-4 shrink-0 text-warm" aria-label="Missing" /> : <CircleCheck className="size-4 shrink-0 text-good" aria-label="In your kitchen" />}
                    <span className="flex-1 capitalize text-ink">{ing.name}{ing.optional && <span className="ml-1 text-xs normal-case text-muted">(optional)</span>}{ing.note && <span className="block text-xs normal-case text-muted">{ing.note}</span>}</span>
                    <span className="tabular-nums text-muted">{qty(Math.round(ing.quantity * scale * 100) / 100, ing.unit)}</span>
                  </li>
                )
              })}
            </ul>
            <div className="mt-4 rounded-xl bg-surface-2 p-3 text-sm">
              <div className="flex items-center justify-between"><span className="text-muted">In your kitchen</span><span className="font-semibold tabular-nums text-ink">{Math.round((analysis?.pantryMatch || 0) * 100)}%</span></div>
              <div className="mt-1 flex items-center justify-between"><span className="text-muted">Cost of missing items</span><span className="font-semibold tabular-nums text-ink">{money(analysis?.estimatedCost || 0, currency)}</span></div>
              <div className="mt-1 flex items-center justify-between"><span className="text-muted">Full recipe cost</span><span className="tabular-nums text-ink-2">{money(analysis?.fullCost || 0, currency)}</span></div>
              <p className="mt-1.5"><EstimateNote>Estimated for {analysis?.servings} serving{analysis?.servings > 1 ? 's' : ''} from your price database{analysis && !analysis.costComplete ? ' - some ingredients have no price' : ''}</EstimateNote></p>
            </div>
            {analysis?.missing?.length > 0 && <Button variant="soft" icon={ShoppingCart} className="mt-3 w-full" loading={busy === 'grocery'} onClick={addMissing}>Add {analysis.missing.length} missing to grocery list</Button>}
          </Card>

          {/* Substitutions */}
          {data.substitutions?.length > 0 && (
            <Card className="p-5">
              <CardHeader icon={Repeat} title="Substitutions" subtitle="General suggestions - check allergies before swapping." />
              <ul className="space-y-2 text-sm">
                {data.substitutions.map((s) => (
                  <li key={s.ingredient} className="rounded-xl border border-line p-3">
                    <p className="font-medium capitalize text-ink">{s.ingredient}{s.missing && <Badge tone="warm" className="ml-2">missing</Badge>}</p>
                    <p className="mt-0.5 text-muted">Try: {s.alternatives.join(', ')}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Nutrition */}
          <Card className="p-5">
            <CardHeader icon={Flame} title="Nutrition per serving" subtitle={completeness < 1 ? `Based on ${Math.round(completeness * 100)}% of ingredients (others not in database)` : 'Calculated from the ingredient database'} />
            {n.calories ? (
              <div className="grid grid-cols-2 gap-3 text-sm">
                {[['Calories', Math.round(n.calories), 'kcal'], ['Protein', n.protein, 'g'], ['Carbs', n.carbs, 'g'], ['Fat', n.fat, 'g'], ['Fiber', n.fiber, 'g'], ['Sugar', n.sugar, 'g']].map(([l, v, u]) => (
                  <div key={l} className="rounded-xl bg-surface-2 px-3 py-2"><p className="text-xs text-muted">{l}</p><p className="font-semibold tabular-nums text-ink">{v ?? 0} <span className="text-xs font-normal text-muted">{u}</span></p></div>
                ))}
              </div>
            ) : <p className="text-sm text-muted">No nutrition data available for this recipe.</p>}
            <p className="mt-3 flex gap-1.5 text-[11px] text-muted"><Info className="mt-px size-3 shrink-0" />Estimates only - not medical or dietary advice.</p>
          </Card>
        </div>

        <div className="space-y-6">
          {/* Why */}
          {analysis?.reasons?.length > 0 && (
            <Card className="p-5">
              <h2 className="mb-2 text-[15px] font-semibold text-ink">Why it fits you</h2>
              <ul className="space-y-1 text-sm text-ink-2">{analysis.reasons.map((r) => <li key={r} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-good" />{r}</li>)}</ul>
            </Card>
          )}

          {/* Steps */}
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-ink">Method</h2>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted tabular-nums">{stepsDone}/{recipe.steps.length} done</span>
                {recipe.steps.length > 0 && <Button size="sm" variant="soft" icon={PlayCircle} onClick={() => setCooking(true)}>Cooking mode</Button>}
              </div>
            </div>
            <ProgressBar value={stepsDone} max={recipe.steps.length} className="mb-4" />
            <ol className="space-y-3">
              {recipe.steps.map((s, i) => (
                <li key={i}>
                  <button onClick={() => setDone({ ...done, [i]: !done[i] })} className={cx('flex w-full gap-4 rounded-2xl border p-4 text-left transition', done[i] ? 'border-good/30 bg-good-soft/50' : 'border-line hover:border-line-strong')}>
                    <span className={cx('grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold', done[i] ? 'bg-good text-white' : 'bg-brand-soft text-brand')}>{done[i] ? <Check className="size-4" /> : i + 1}</span>
                    <span className={cx('text-[15px] leading-relaxed', done[i] ? 'text-muted line-through' : 'text-ink')}>{s}</span>
                  </button>
                </li>
              ))}
            </ol>
            {stepsDone === recipe.steps.length && recipe.steps.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-soft p-4">
                <p className="text-sm font-medium text-brand"><UtensilsCrossed className="mr-1.5 inline size-4" />All done! Log it to update your kitchen.</p>
                <Button size="sm" icon={ChefHat} onClick={() => setCookOpen(true)}>I cooked this</Button>
              </div>
            )}
          </Card>

          {/* Ratings */}
          <Card className="p-5">
            <h2 className="mb-3 text-[15px] font-semibold text-ink">Your rating</h2>
            <div className="flex flex-wrap items-center gap-4">
              <Stars value={review?.rating ?? data.myRating?.rating ?? 0} onChange={(r) => setReview({ rating: r, text: review?.text ?? data.myRating?.review ?? '' })} />
              {data.myRating && !review && <span className="text-sm text-muted">You rated this {data.myRating.rating}/5</span>}
            </div>
            {review && (
              <div className="mt-3 space-y-2">
                <Textarea placeholder="Add a short review (optional)" value={review.text} onChange={(e) => setReview({ ...review, text: e.target.value })} maxLength={500} />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setReview(null)}>Cancel</Button>
                  <Button size="sm" loading={busy === 'rate'} onClick={() => rate(review.rating, review.text.trim())}>Submit rating</Button>
                </div>
              </div>
            )}
            <div className="mt-5 border-t border-line pt-4">
              <h3 className="mb-2 text-sm font-semibold text-ink">Reviews {data.reviews?.length ? `(${data.reviews.length})` : ''}</h3>
              {data.reviews?.length ? (
                <ul className="space-y-3">
                  {data.reviews.map((r, i) => (
                    <li key={i} className="rounded-xl bg-surface-2 p-3 text-sm">
                      <div className="flex items-center justify-between gap-2"><span className="font-medium text-ink">{r.name}</span><span className="text-xs text-muted">{relativeTime(r.createdAt)}</span></div>
                      <div className="mt-0.5 flex">{[1, 2, 3, 4, 5].map((s) => <Star key={s} className={cx('size-3.5', r.rating >= s ? 'fill-[var(--series-5)] text-[var(--series-5)]' : 'text-line-strong')} />)}</div>
                      {r.review && <p className="mt-1 text-ink-2">{r.review}</p>}
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">No written reviews yet.</p>}
            </div>
          </Card>

          {recipe.tags?.length > 0 && <div className="flex flex-wrap gap-1.5">{recipe.tags.map((t) => <Badge key={t} tone="outline">#{t}</Badge>)}</div>}
          {recipe.allergens?.length > 0 && <p className="text-sm text-muted"><AlertTriangle className="mr-1 inline size-4 text-warning" />Contains: {recipe.allergens.map(capitalize).join(', ')}</p>}
        </div>
      </div>

      <AdaptRecipe key={recipe._id} open={adaptOpen} onClose={() => setAdaptOpen(false)} recipe={recipe} />
      {cooking && <CookingMode recipe={recipe} servings={sv} scale={scale} onClose={() => setCooking(false)} onFinish={() => setCookOpen(true)} />}
      <CookModal key={`${cookOpen}-${sv}`} open={cookOpen} onClose={() => setCookOpen(false)} recipe={recipe} servings={sv} onDone={refresh} />
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit recipe" size="lg">
        {editOpen && <RecipeForm initial={recipe} onSubmit={saveEdit} onCancel={() => setEditOpen(false)} busy={busy === 'edit'} submitText="Save changes" />}
      </Modal>
    </div>
  )
}
