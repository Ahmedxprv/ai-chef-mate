import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  Camera, ImagePlus, Upload, Sparkles, RefreshCw, Clock, Users, Gauge, Flame, Wallet, CircleCheck, Circle,
  AlertTriangle, ShieldAlert, Info, BookmarkPlus, ShoppingCart, ScanLine, Lightbulb, X, ChefHat,
} from 'lucide-react'
import { get, post, apiError, isAiUnavailable } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { AiBadge, AiUnavailable, Badge, Button, Card, CardHeader, EmptyState, Input, PageHeader, Select, Spinner, cx } from '../../components/ui'
import { EstimateNote } from '../../components/shared'
import { addToGroceryList, toRecipePayload } from '../../components/recipes/helpers'
import { minutes, money, num, titleCase } from '../../utils/format'

const MAX_MB = 5
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const STAGES = ['Looking at your photo...', 'Identifying the dish...', 'Working out ingredients and quantities...', 'Writing the method...', 'Checking your kitchen, diet and allergies...']

function confidenceTone(c) {
  if (c >= 0.8) return { tone: 'good', label: 'High confidence' }
  if (c >= 0.55) return { tone: 'warning', label: 'Medium confidence' }
  return { tone: 'critical', label: 'Low confidence' }
}

const WARN_STYLE = {
  critical: { icon: ShieldAlert, cls: 'border-critical/30 bg-critical-soft text-critical' },
  warning: { icon: AlertTriangle, cls: 'border-warning/30 bg-warning-soft text-warning' },
  info: { icon: Info, cls: 'border-line bg-surface-2 text-ink-2' },
}

function Uploader({ file, preview, onFile, onClear, disabled }) {
  const inputRef = useRef(null)
  const camRef = useRef(null)
  const [drag, setDrag] = useState(false)
  const pick = (f) => {
    if (!f) return
    if (!TYPES.includes(f.type)) return toast.error('Please choose a JPEG, PNG, WebP or GIF image.')
    if (f.size > MAX_MB * 1024 * 1024) return toast.error(`Image is larger than ${MAX_MB} MB.`)
    onFile(f)
  }
  if (preview) {
    return (
      <div className="relative overflow-hidden rounded-2xl border border-line">
        <img src={preview} alt="Selected dish" className="h-72 w-full object-cover sm:h-80" />
        {!disabled && (
          <button onClick={onClear} aria-label="Remove photo" className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur hover:bg-black/70"><X className="size-4" /></button>
        )}
        <p className="absolute bottom-0 inset-x-0 truncate bg-gradient-to-t from-black/70 to-transparent px-4 pb-3 pt-8 text-xs text-white/90">{file?.name}</p>
      </div>
    )
  }
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]) }}
      className={cx('flex h-72 flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 text-center transition-colors sm:h-80', drag ? 'border-brand bg-brand-soft/50' : 'border-line-strong')}>
      <div className="mb-3 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand"><ImagePlus className="size-7" /></div>
      <p className="font-medium text-ink">Drop a photo of any cooked dish</p>
      <p className="mt-1 max-w-xs text-xs text-muted">Biryani, pasta, a cake, a street-food plate... A clear, well-lit photo from above works best.</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button icon={Upload} onClick={() => inputRef.current?.click()}>Choose image</Button>
        <Button variant="secondary" icon={Camera} onClick={() => camRef.current?.click()}>Take photo</Button>
      </div>
      <input ref={inputRef} type="file" accept={TYPES.join(',')} hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
    </div>
  )
}

function Analyzing() {
  const [i, setI] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, STAGES.length - 1)), 2600)
    return () => clearInterval(t)
  }, [])
  return (
    <Card className="flex flex-col items-center justify-center p-10 text-center">
      <div className="relative mb-5 grid size-16 place-items-center rounded-2xl bg-brand-soft text-brand">
        <ChefHat className="size-8" />
        <span className="absolute -right-1 -top-1"><Spinner className="size-5" /></span>
      </div>
      <AnimatePresence mode="wait">
        <motion.p key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="font-medium text-ink">{STAGES[i]}</motion.p>
      </AnimatePresence>
      <p className="mt-2 text-xs text-muted">This usually takes 5-30 seconds on the free AI tier.</p>
    </Card>
  )
}

function Stat({ icon: Icon, label, value, note }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3.5">
      <p className="flex items-center gap-1.5 text-xs text-muted"><Icon className="size-3.5" />{label}</p>
      <p className="mt-1 font-semibold tabular-nums text-ink">{value}</p>
      {note && <p className="mt-0.5 text-[11px] text-muted">{note}</p>}
    </div>
  )
}

function ResultView({ result, currency, onSave, onGrocery, onRetry, onTryName, busy }) {
  const d = result.draft
  const a = result.analysis || {}
  const missing = new Set((a.missing || []).map((m) => m.name.toLowerCase()))
  const conf = confidenceTone(result.confidence)
  const n = d.nutrition || {}
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
      <Card className="overflow-hidden">
        <div className="grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <img src={result.preview || d.imageUrl} alt={result.dishName} className="h-56 w-full object-cover md:h-full" />
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <AiBadge>Identified by AI</AiBadge>
              <Badge tone={conf.tone}>{conf.label} · {Math.round(result.confidence * 100)}%</Badge>
            </div>
            <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted">Looks like</p>
            <h2 className="font-display text-3xl leading-tight text-ink">{result.dishName}</h2>
            {d.title && d.title.toLowerCase() !== result.dishName.toLowerCase() && <p className="mt-1 text-sm text-ink-2">Recipe: {d.title}</p>}
            <p className="mt-2 text-sm text-muted">{d.description}</p>
            {result.observations && <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-xs text-ink-2"><span className="font-medium">What the AI saw:</span> {result.observations}</p>}
            {result.otherPossibilities?.length > 0 && (
              <div className="mt-3">
                <p className="text-xs text-muted">Not right? It could also be:</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {result.otherPossibilities.map((o) => (
                    <button key={o} onClick={() => onTryName(o)} disabled={!!busy} className="rounded-lg border border-line-strong px-2.5 py-1 text-xs text-ink-2 hover:border-brand hover:text-brand disabled:opacity-50">{o}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              <Button icon={BookmarkPlus} loading={busy === 'save'} disabled={!!busy} onClick={onSave}>Save to my recipes</Button>
              {missing.size > 0 && <Button variant="secondary" icon={ShoppingCart} loading={busy === 'grocery'} disabled={!!busy} onClick={onGrocery}>Add {missing.size} missing to grocery list</Button>}
              <Button variant="ghost" icon={RefreshCw} disabled={!!busy} onClick={onRetry}>Try another photo</Button>
            </div>
          </div>
        </div>
      </Card>

      {result.warnings?.length > 0 && (
        <div className="space-y-2">
          {result.warnings.map((w, i) => {
            const s = WARN_STYLE[w.severity] || WARN_STYLE.info
            return <div key={i} className={cx('flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm', s.cls)}><s.icon className="mt-0.5 size-4 shrink-0" /><span>{w.message}</span></div>
          })}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat icon={Clock} label="Total time" value={minutes((d.prepTime || 0) + (d.cookTime || 0))} note={`${d.prepTime} prep · ${d.cookTime} cook`} />
        <Stat icon={Users} label="Servings" value={d.servings} />
        <Stat icon={Gauge} label="Difficulty" value={titleCase(d.difficulty)} />
        <Stat icon={Flame} label="Calories" value={n.calories ? `${Math.round(n.calories)} kcal` : '-'} note="per serving · estimate" />
        <Stat icon={Wallet} label="To buy" value={a.estimatedCost === 0 ? 'Nothing' : `~${money(a.estimatedCost, currency)}`} note={a.costComplete === false ? 'partial estimate' : 'estimate'} />
        <Stat icon={CircleCheck} label="In your kitchen" value={`${Math.round((a.pantryMatch || 0) * 100)}%`} note="of ingredients" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card className="p-5">
          <CardHeader title="Ingredients" subtitle={`For ${d.servings} serving${d.servings > 1 ? 's' : ''}`} />
          <ul className="divide-y divide-line">
            {d.ingredients.map((i, idx) => {
              const need = missing.has(i.name.toLowerCase())
              return (
                <li key={idx} className="flex items-center gap-3 py-2.5 text-sm">
                  {need ? <Circle className="size-4 shrink-0 text-muted" aria-label="Not in your kitchen" /> : <CircleCheck className="size-4 shrink-0 text-good" aria-label="In your kitchen" />}
                  <span className="flex-1 capitalize text-ink">{i.name}{i.optional && <span className="ml-1.5 text-xs normal-case text-muted">(optional)</span>}</span>
                  <span className="tabular-nums text-ink-2">{num(i.quantity, 2)} {i.unit}</span>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 flex items-center gap-3 text-[11px] text-muted"><span className="inline-flex items-center gap-1"><CircleCheck className="size-3 text-good" />in your kitchen</span><span className="inline-flex items-center gap-1"><Circle className="size-3" />need to buy</span></p>
          {d.substitutions?.length > 0 && (
            <div className="mt-4 rounded-2xl bg-surface-2 p-3.5">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink"><Lightbulb className="size-3.5 text-warm" />Substitutions</p>
              <ul className="space-y-1 text-xs text-ink-2">{d.substitutions.map((s, i) => <li key={i}><span className="font-medium capitalize">{s.ingredient}:</span> {s.alternatives.join(', ')}</li>)}</ul>
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <Card className="p-5">
            <CardHeader title="Method" subtitle={`${d.steps.length} steps`} />
            <ol className="space-y-3.5">
              {d.steps.map((s, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand">{i + 1}</span>
                  <p className="pt-0.5 leading-relaxed text-ink-2">{s}</p>
                </li>
              ))}
            </ol>
          </Card>
          <Card className="p-5">
            <CardHeader title="Nutrition per serving" action={<EstimateNote>Estimated</EstimateNote>} />
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {[['Calories', n.calories, 'kcal'], ['Protein', n.protein, 'g'], ['Carbs', n.carbs, 'g'], ['Fat', n.fat, 'g'], ['Fibre', n.fiber, 'g'], ['Sugar', n.sugar, 'g']].map(([l, v, u]) => (
                <div key={l} className="rounded-xl bg-surface-2 px-2 py-2.5 text-center">
                  <p className="text-[11px] text-muted">{l}</p>
                  <p className="font-semibold tabular-nums text-ink">{v != null ? Math.round(v) : '-'}<span className="text-[11px] font-normal text-muted"> {u}</span></p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-muted">Calculated from our ingredient database ({Math.round((n.completeness || 0) * 100)}% of ingredients matched). Values are approximate and not medical or dietary advice.</p>
          </Card>
        </div>
      </div>
    </motion.div>
  )
}

export default function DishToRecipe() {
  const { currency, preferences } = useAuth()
  const navigate = useNavigate()
  const [status, setStatus] = useState(null) // null = loading
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [servings, setServings] = useState(String(preferences?.householdSize || 2))
  const [hint, setHint] = useState('')
  const [result, setResult] = useState(null)
  const [notDish, setNotDish] = useState(null)
  const [busy, setBusy] = useState('') // '' | analyze | save | grocery

  useEffect(() => {
    get('/recognition/status').then(({ data }) => setStatus(data)).catch(() => setStatus({ configured: false }))
  }, [])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const setPhoto = (f) => {
    if (preview) URL.revokeObjectURL(preview)
    setFile(f); setPreview(f ? URL.createObjectURL(f) : ''); setResult(null); setNotDish(null)
  }
  const reset = () => { setPhoto(null); setHint('') }

  const analyze = async (nameHint = hint) => {
    if (!file) return toast.error('Add a photo of the dish first.')
    setBusy('analyze'); setResult(null); setNotDish(null)
    try {
      const fd = new FormData()
      fd.append('image', file)
      fd.append('servings', servings)
      if (nameHint) fd.append('hint', nameHint)
      const { data, message } = await post('/recipes/from-photo', fd)
      if (data.isDish) { setResult({ ...data, preview }); toast.success(message) }
      else setNotDish(data)
    } catch (err) {
      const e = apiError(err)
      if (isAiUnavailable(err) && e.code !== 'AI_UNAVAILABLE') setStatus({ configured: false })
      toast.error(e.message)
    } finally {
      setBusy('')
    }
  }

  const tryName = (name) => { setHint(name); analyze(name) }

  const save = async () => {
    setBusy('save')
    try {
      const { data } = await post('/recipes', toRecipePayload(result.draft, 'ai'))
      toast.success('Recipe saved to My recipes')
      navigate(`/app/recipes/${data._id || data.recipe?._id}`)
    } catch (err) {
      toast.error(apiError(err).message)
      setBusy('')
    }
  }

  const grocery = async () => {
    setBusy('grocery')
    try {
      const id = await addToGroceryList(result.analysis.missing, `For ${result.dishName}`)
      toast.success('Missing ingredients added to your grocery list', { action: id ? { label: 'Open', onClick: () => navigate(`/app/grocery/${id}`) } : undefined })
    } catch (err) {
      toast.error(apiError(err).message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div>
      <PageHeader eyebrow="AI · Photo" title="Dish to recipe"
        description="Snap any cooked dish and get its recipe - ingredients with quantities, step-by-step method, time, cost and nutrition - checked against your kitchen and allergies."
        actions={<Link to="/app/scan" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2"><ScanLine className="size-4" />Scan raw groceries instead</Link>} />

      {status === null ? (
        <div className="grid min-h-[40vh] place-items-center"><Spinner className="size-7" /></div>
      ) : !status.configured ? (
        <AiUnavailable title="Dish recognition isn't configured" message="Recognising a dish from a photo needs an AI vision model. Administrators: set GEMINI_API_KEY (free tier) or ANTHROPIC_API_KEY on the server (see README).">
          <Link to="/app/recipes" className="inline-flex h-9 items-center rounded-xl bg-brand px-3 text-sm font-medium text-brand-ink">Browse recipes</Link>
          <Link to="/app/recipes/generate" className="inline-flex h-9 items-center rounded-xl border border-line-strong bg-surface px-3 text-sm font-medium text-ink">Write a recipe manually</Link>
        </AiUnavailable>
      ) : (
        <div className="space-y-6">
          {!result && (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
              <Card className="p-5">
                <CardHeader title="Your dish photo" icon={ImagePlus} action={<AiBadge>Vision AI</AiBadge>} />
                <Uploader file={file} preview={preview} onFile={setPhoto} onClear={reset} disabled={busy === 'analyze'} />
              </Card>
              <div className="space-y-5">
                <Card className="p-5">
                  <CardHeader title="Options" subtitle="Both are optional" />
                  <div className="space-y-4">
                    <Select label="Recipe for" value={servings} onChange={(e) => setServings(e.target.value)} options={[1, 2, 3, 4, 5, 6, 8].map((n) => ({ value: String(n), label: `${n} serving${n > 1 ? 's' : ''}` }))} />
                    <Input label="Dish name, if you know it" placeholder="e.g. chicken karahi" value={hint} maxLength={100} onChange={(e) => setHint(e.target.value)} hint="Helps the AI when the dish is hard to recognise." />
                    <Button size="lg" className="w-full" icon={Sparkles} loading={busy === 'analyze'} disabled={!file} onClick={() => analyze()}>
                      {busy === 'analyze' ? 'Analysing...' : 'Get the recipe'}
                    </Button>
                  </div>
                </Card>
                <div className="rounded-2xl border border-line bg-surface-2/60 p-4 text-xs text-muted">
                  <p className="mb-1 font-medium text-ink-2">How it works</p>
                  The AI identifies the dish and reconstructs a typical home-style recipe. Exact restaurant recipes can differ. Nutrition, cost and allergen checks come from our ingredient database, and you can review everything before saving.
                </div>
              </div>
            </div>
          )}

          {busy === 'analyze' && !result && <Analyzing />}

          {notDish && !busy && (
            <Card>
              <EmptyState icon={AlertTriangle} title="This doesn't look like a cooked dish"
                description={notDish.observations || 'We could not find a prepared dish in this photo. Try a clear, close photo of the plate.'}
                action={<>
                  <Button icon={RefreshCw} onClick={reset}>Try another photo</Button>
                  <Link to="/app/scan" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2"><ScanLine className="size-4" />Scan raw ingredients</Link>
                </>} />
            </Card>
          )}

          {result && <ResultView result={result} currency={currency} busy={busy} onSave={save} onGrocery={grocery} onRetry={reset} onTryName={tryName} />}
        </div>
      )}
    </div>
  )
}
