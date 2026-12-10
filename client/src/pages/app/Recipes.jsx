import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Sparkles, Search, Heart, BookOpen, ChefHat, ThumbsDown, Clock, Wallet, Info, Plus, SlidersHorizontal, ShoppingBasket, Camera } from 'lucide-react'
import { get, post, apiError } from '../../services/api'
import { useApi, useDebounce } from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext'
import { Button, Input, Select, Toggle, Badge, PageHeader, Tabs, EmptyState, ErrorState, Pagination, cx } from '../../components/ui'
import { RecipeCard, RecipeCardSkeleton } from '../../components/shared'
import { MEAL_OPTIONS, DIFFICULTY_OPTIONS, TIME_OPTIONS } from '../../components/recipes/helpers'
import { qty } from '../../utils/format'

const SORTS = [
  { value: 'popular', label: 'Most popular' }, { value: 'rating', label: 'Top rated' }, { value: 'time', label: 'Quickest' },
  { value: 'cost', label: 'Cheapest to make' }, { value: 'calories', label: 'Lowest calories' }, { value: 'newest', label: 'Newest' },
]

function Grid({ children }) {
  return <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{children}</div>
}
function Skeletons({ n = 8 }) {
  return <Grid>{Array.from({ length: n }, (_, i) => <RecipeCardSkeleton key={i} />)}</Grid>
}

/* ---------------- For you ---------------- */
function ForYou({ currency, favs, onFav }) {
  const [f, setF] = useState({ mealType: '', maxTime: '', expiringOnly: false, budgetOnly: false })
  const [hidden, setHidden] = useState([])
  const rec = useApi(() => get('/recipes/recommendations', {
    limit: 24, mealType: f.mealType || undefined, maxTime: f.maxTime || undefined,
    expiringOnly: f.expiringOnly ? 'true' : undefined, budgetOnly: f.budgetOnly ? 'true' : undefined,
  }), [f.mealType, f.maxTime, f.expiringOnly, f.budgetOnly])

  const reject = async (r) => {
    try {
      await post(`/recipes/${r._id}/reject`)
      setHidden((h) => [...h, r._id])
      toast.success(`Hidden "${r.title}"`, { description: 'Recorded as "not for me" - it will rank lower in future suggestions.' })
    } catch (e) { toast.error(apiError(e).message) }
  }

  const items = (rec.data || []).filter((x) => !hidden.includes(x.recipe._id))
  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-end gap-3 p-4">
        <Select label="Meal" value={f.mealType} onChange={(e) => setF({ ...f, mealType: e.target.value })} options={[{ value: '', label: 'Any meal' }, ...MEAL_OPTIONS]} containerClass="w-40" />
        <Select label="Time" value={f.maxTime} onChange={(e) => setF({ ...f, maxTime: e.target.value })} options={TIME_OPTIONS} containerClass="w-40" />
        <div className="flex flex-wrap gap-5 pb-2 sm:ml-2">
          <Toggle checked={f.expiringOnly} onChange={(v) => setF({ ...f, expiringOnly: v })} label="Uses expiring items" />
          <Toggle checked={f.budgetOnly} onChange={(v) => setF({ ...f, budgetOnly: v })} label="Within daily budget" />
        </div>
      </div>
      <p className="flex items-start gap-2 text-xs text-muted">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        Ranked by a rule-based score: ingredients you have, items close to expiry, your budget, cuisine and diet preferences, your ratings and cooking time. Costs are estimates for ingredients you still need.
      </p>
      {rec.loading ? <Skeletons /> : rec.error ? <ErrorState error={rec.error} onRetry={rec.reload} /> : !items.length ? (
        <EmptyState icon={ChefHat} title="No matches for these filters"
          description={f.expiringOnly ? 'Nothing in your kitchen is expiring soon, or no recipe uses those items.' : 'Try relaxing the filters, or add more ingredients to your kitchen for better matches.'}
          action={<><Button variant="secondary" onClick={() => setF({ mealType: '', maxTime: '', expiringOnly: false, budgetOnly: false })}>Clear filters</Button><Link to="/app/inventory"><Button icon={Plus}>Add ingredients</Button></Link></>} />
      ) : (
        <Grid>
          {items.map((x, i) => (
            <RecipeCard key={x.recipe._id} index={i} recipe={x.recipe} analysis={x} currency={currency} isFavourite={favs.has(x.recipe._id)} onFavourite={onFav}
              footer={
                <div className="mt-3 space-y-2 border-t border-line pt-3">
                  {x.reasons.length > 1 && (
                    <ul className="space-y-0.5 text-xs text-ink-2">
                      {x.reasons.slice(1, 3).map((r) => <li key={r} className="flex gap-1.5"><span className="text-brand">✓</span>{r}</li>)}
                    </ul>
                  )}
                  {x.usesExpiring?.length > 0 && (
                    <div className="flex flex-wrap gap-1">{x.usesExpiring.slice(0, 3).map((u) => <Badge key={u.name} tone="warning" icon={Clock}>{u.name} · {u.daysLeft <= 0 ? 'today' : `${u.daysLeft}d`}</Badge>)}</div>
                  )}
                  {x.missing?.length > 0 ? (
                    <p className="text-xs text-muted"><ShoppingBasket className="mr-1 inline size-3.5" />Need: {x.missing.slice(0, 3).map((m) => `${m.name} (${qty(m.quantity, m.unit)})`).join(', ')}{x.missing.length > 3 ? ` +${x.missing.length - 3} more` : ''}</p>
                  ) : <p className="text-xs font-medium text-good">You have everything for this</p>}
                  <div className="flex justify-end">
                    <button onClick={() => reject(x.recipe)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted hover:bg-surface-2 hover:text-critical"><ThumbsDown className="size-3.5" />Not for me</button>
                  </div>
                </div>
              } />
          ))}
        </Grid>
      )}
    </div>
  )
}

/* ---------------- Browse / favourites / mine ---------------- */
function Browse({ mode, currency, favs, onFav }) {
  const [search, setSearch] = useState('')
  const [f, setF] = useState({ cuisine: '', mealType: '', difficulty: '', maxTime: '', sort: 'popular', respectPreferences: true })
  const [page, setPage] = useState(1)
  const q = useDebounce(search, 350)
  const cuisines = useApi(() => get('/recipes/cuisines'), [])
  const params = {
    search: q || undefined, cuisine: f.cuisine || undefined, mealType: f.mealType || undefined, difficulty: f.difficulty || undefined, maxTime: f.maxTime || undefined,
    sort: f.sort, respectPreferences: mode === 'browse' ? String(f.respectPreferences) : 'false', page, limit: 24,
    favourites: mode === 'favourites' ? 'true' : undefined, mine: mode === 'mine' ? 'true' : undefined,
  }
  const list = useApi(() => get('/recipes', params), [JSON.stringify(params)])
  const upd = (patch) => { setF({ ...f, ...patch }); setPage(1) }
  const visible = (list.data || []).filter((r) => mode !== 'favourites' || favs.has(r._id))

  return (
    <div className="space-y-5">
      <div className="card space-y-3 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <Input icon={Search} placeholder="Search recipes, ingredients or tags" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} containerClass="flex-1" className="lg:min-w-[260px]" aria-label="Search recipes" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:flex">
            <Select aria-label="Cuisine" value={f.cuisine} onChange={(e) => upd({ cuisine: e.target.value })} options={[{ value: '', label: 'All cuisines' }, ...(cuisines.data || [])]} className="lg:w-36" />
            <Select aria-label="Meal type" value={f.mealType} onChange={(e) => upd({ mealType: e.target.value })} options={[{ value: '', label: 'Any meal' }, ...MEAL_OPTIONS]} className="lg:w-32" />
            <Select aria-label="Difficulty" value={f.difficulty} onChange={(e) => upd({ difficulty: e.target.value })} options={[{ value: '', label: 'Any level' }, ...DIFFICULTY_OPTIONS]} className="lg:w-32" />
            <Select aria-label="Time" value={f.maxTime} onChange={(e) => upd({ maxTime: e.target.value })} options={TIME_OPTIONS} className="lg:w-36" />
            <Select aria-label="Sort" value={f.sort} onChange={(e) => upd({ sort: e.target.value })} options={SORTS} className="col-span-2 sm:col-span-1 lg:w-40" />
          </div>
        </div>
        {mode === 'browse' && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <Toggle checked={f.respectPreferences} onChange={(v) => upd({ respectPreferences: v })} label="Match my diet, allergies & dislikes" />
            {f.respectPreferences && list.meta?.hiddenByPreferences > 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted"><SlidersHorizontal className="size-3.5" />{list.meta.hiddenByPreferences} recipe{list.meta.hiddenByPreferences > 1 ? 's' : ''} hidden by your preferences</span>
            )}
            {!f.respectPreferences && <Badge tone="warning">Showing recipes that may not fit your diet or allergies</Badge>}
          </div>
        )}
      </div>

      {list.loading ? <Skeletons /> : list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !visible.length ? (
        mode === 'favourites' ? <EmptyState icon={Heart} title="No favourites yet" description="Tap the heart on any recipe to save it here." />
          : mode === 'mine' ? <EmptyState icon={BookOpen} title="You haven't saved any recipes" description="Create your own recipe or save one generated by the AI chef." action={<Link to="/app/recipes/generate"><Button icon={Plus}>Create a recipe</Button></Link>} />
          : <EmptyState icon={Search} title="No recipes found" description="Try a different search or fewer filters." action={<Button variant="secondary" onClick={() => { setSearch(''); upd({ cuisine: '', mealType: '', difficulty: '', maxTime: '' }) }}>Clear filters</Button>} />
      ) : (
        <>
          <p className="text-sm text-muted">{list.meta?.total ?? visible.length} recipe{(list.meta?.total ?? visible.length) === 1 ? '' : 's'}</p>
          <Grid>{visible.map((r, i) => <RecipeCard key={r._id} index={i} recipe={r} currency={currency} isFavourite={favs.has(r._id)} onFavourite={onFav} />)}</Grid>
          <Pagination page={page} pages={list.meta?.pages} onChange={(p) => { setPage(p); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
        </>
      )}
    </div>
  )
}

export default function Recipes() {
  const { currency } = useAuth()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') || 'foryou'
  const favList = useApi(() => get('/recipes/favourites'), [])
  const [favOverride, setFavOverride] = useState({})
  const favs = new Set([...(favList.data || []).map((r) => r._id).filter((id) => favOverride[id] !== false), ...Object.keys(favOverride).filter((k) => favOverride[k])])

  const onFav = async (r) => {
    const was = favs.has(r._id)
    setFavOverride((o) => ({ ...o, [r._id]: !was }))
    try {
      const { data, message } = await post(`/recipes/${r._id}/favourite`)
      setFavOverride((o) => ({ ...o, [r._id]: data.isFavourite }))
      toast.success(message)
    } catch (e) {
      setFavOverride((o) => ({ ...o, [r._id]: was }))
      toast.error(apiError(e).message)
    }
  }

  return (
    <div>
      <PageHeader eyebrow="Recipes" title="What should we cook?" description="Suggestions built from your kitchen, budget and preferences - plus the full recipe library."
        actions={<>
          <Link to="/app/recipes/from-photo"><Button variant="secondary" icon={Camera}>Recipe from a photo</Button></Link>
          <Link to="/app/recipes/generate"><Button icon={Sparkles}>Create with AI</Button></Link>
        </>} />
      <Tabs className="mb-6" value={tab} onChange={(v) => setParams(v === 'foryou' ? {} : { tab: v }, { replace: true })}
        tabs={[
          { value: 'foryou', label: 'For you', icon: Sparkles },
          { value: 'browse', label: 'Browse', icon: BookOpen },
          { value: 'favourites', label: 'Favourites', icon: Heart, count: favList.data ? favs.size : undefined },
          { value: 'mine', label: 'My recipes', icon: ChefHat },
        ]} />
      {tab === 'foryou' ? <ForYou currency={currency} favs={favs} onFav={onFav} />
        : <Browse key={tab} mode={tab} currency={currency} favs={favs} onFav={onFav} />}
      <div className={cx('mt-10 flex items-center gap-3 rounded-2xl border border-dashed border-line-strong p-4 text-sm text-muted', tab !== 'foryou' && 'hidden')}>
        <Wallet className="size-5 shrink-0 text-brand" />Want a full week planned within budget? <Link to="/app/planner" className="font-medium text-brand hover:underline">Open the meal planner</Link>
      </div>
    </div>
  )
}
