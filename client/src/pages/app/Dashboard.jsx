import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  Refrigerator, Clock, AlertTriangle, PackageMinus, Heart, ScanLine, Plus, CalendarDays, MessageCircleHeart, ArrowRight, Wallet,
  Sparkles, ChefHat, Utensils, Activity as ActivityIcon, CheckCircle2, SkipForward, Trash2, Leaf, BookOpen,
} from 'lucide-react'
import { get } from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext'
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, ProgressRing, SmartImage, StatCard, cx, stagger } from '../../components/ui'
import { RecipeCard, RecipeCardSkeleton, ExpiryText, EstimateNote } from '../../components/shared'
import { ItemFormModal, UseItemModal } from '../../components/kitchen/kitchen'
import { CATEGORY_EMOJI, MEAL_LABEL, greeting, money, qty, relativeTime, fmtDateLong, num } from '../../utils/format'

const MACROS = [
  { key: 'calories', label: 'Calories', unit: 'kcal', color: 'var(--series-1)' },
  { key: 'protein', label: 'Protein', unit: 'g', color: 'var(--series-2)' },
  { key: 'carbs', label: 'Carbs', unit: 'g', color: 'var(--series-3)' },
  { key: 'fat', label: 'Fat', unit: 'g', color: 'var(--series-4)' },
]

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="skeleton h-10 w-72" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-28 rounded-2xl" />)}</div>
      <div className="grid gap-6 lg:grid-cols-3"><div className="skeleton h-64 rounded-2xl lg:col-span-2" /><div className="skeleton h-64 rounded-2xl" /></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <RecipeCardSkeleton key={i} />)}</div>
    </div>
  )
}

function QuickActions({ onAdd }) {
  const navigate = useNavigate()
  const actions = [
    { label: 'Scan ingredients', icon: ScanLine, onClick: () => navigate('/app/scan'), tone: 'bg-brand text-brand-ink' },
    { label: 'Add item', icon: Plus, onClick: onAdd, tone: 'bg-surface-2 text-ink' },
    { label: 'Plan my week', icon: CalendarDays, onClick: () => navigate('/app/planner'), tone: 'bg-surface-2 text-ink' },
    { label: 'Ask assistant', icon: MessageCircleHeart, onClick: () => navigate('/app/assistant'), tone: 'bg-surface-2 text-ink' },
  ]
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:justify-end">
      {actions.map((a) => (
        <button key={a.label} onClick={a.onClick} className={cx('flex items-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)]', a.tone)}>
          <a.icon className="size-[18px] shrink-0" /><span className="whitespace-nowrap">{a.label}</span>
        </button>
      ))}
    </div>
  )
}

function GettingStarted({ onAdd, onboardingCompleted }) {
  const steps = [
    { done: onboardingCompleted, title: 'Set your preferences', text: 'Diet, allergies, budget and nutrition goals personalise every suggestion.', to: '/app/welcome', cta: 'Set up profile', icon: Leaf },
    { done: false, title: 'Stock your kitchen', text: 'Add what you have - scan a photo or type it in. Expiry tracking starts right away.', onClick: onAdd, cta: 'Add first item', icon: Refrigerator },
    { done: false, title: 'Get recipe ideas', text: 'We match recipes to your ingredients, budget and what expires first.', to: '/app/recipes', cta: 'Browse recipes', icon: BookOpen },
    { done: false, title: 'Plan your week', text: 'Generate a budget-aware meal plan and a shopping list in one click.', to: '/app/planner', cta: 'Open planner', icon: CalendarDays },
  ]
  return (
    <Card className="overflow-hidden">
      <div className="grid lg:grid-cols-[1fr_1.4fr]">
        <div className="relative min-h-[200px]">
          <SmartImage src="https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=1000&q=80" alt="Fresh ingredients on a kitchen counter" className="absolute inset-0 size-full" />
          <div className="absolute inset-0 bg-gradient-to-t from-forest-950/80 to-forest-900/10" />
          <div className="absolute bottom-0 p-6 text-white">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/80">Welcome aboard</p>
            <h2 className="mt-1 font-display text-2xl">Let's set up your smart kitchen</h2>
          </div>
        </div>
        <ol className="divide-y divide-line">
          {steps.map((s, i) => (
            <li key={s.title} className="flex items-start gap-4 p-5">
              <span className={cx('grid size-9 shrink-0 place-items-center rounded-xl', s.done ? 'bg-good-soft text-good' : 'bg-brand-soft text-brand')}>{s.done ? <CheckCircle2 className="size-5" /> : <s.icon className="size-[18px]" />}</span>
              <div className="min-w-0 flex-1">
                <p className={cx('font-medium text-ink', s.done && 'line-through decoration-muted')}>{i + 1}. {s.title}</p>
                <p className="mt-0.5 text-sm text-muted">{s.text}</p>
              </div>
              {!s.done && (s.to
                ? <Link to={s.to} className="shrink-0 text-sm font-medium text-brand hover:underline">{s.cta}</Link>
                : <button onClick={s.onClick} className="shrink-0 text-sm font-medium text-brand hover:underline">{s.cta}</button>)}
            </li>
          ))}
        </ol>
      </div>
    </Card>
  )
}

function BudgetCard({ budget, currency }) {
  if (!budget?.weeklyBudget) {
    return (
      <Card className="p-5">
        <CardHeader title="Weekly budget" icon={Wallet} />
        <p className="text-sm text-muted">Set a weekly food budget to track spending and get budget-friendly plans.</p>
        <Link to="/app/settings" className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">Set budget <ArrowRight className="size-4" /></Link>
      </Card>
    )
  }
  const used = budget.spentThisWeek + budget.plannedRemaining
  const pct = Math.round((used / budget.weeklyBudget) * 100)
  const over = used > budget.weeklyBudget
  return (
    <Card className="p-5">
      <CardHeader title="Weekly budget" subtitle="Spent so far plus planned meals" icon={Wallet} action={<EstimateNote />} />
      <div className="flex items-end justify-between">
        <p className="font-display text-3xl text-ink tabular-nums">{money(used, currency)}</p>
        <p className="text-sm text-muted">of {money(budget.weeklyBudget, currency)}</p>
      </div>
      <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-surface-3" role="img" aria-label={`Spent ${money(budget.spentThisWeek, currency)}, planned ${money(budget.plannedRemaining, currency)}, budget ${money(budget.weeklyBudget, currency)}`}>
        <div className={cx('h-full transition-[width] duration-700', over ? 'bg-critical' : 'bg-brand')} style={{ width: `${Math.min(100, (budget.spentThisWeek / budget.weeklyBudget) * 100)}%` }} />
        <div className={cx('h-full border-l-2 border-surface transition-[width] duration-700', over ? 'bg-critical/50' : 'bg-brand/40')} style={{ width: `${Math.max(0, Math.min(100 - (budget.spentThisWeek / budget.weeklyBudget) * 100, (budget.plannedRemaining / budget.weeklyBudget) * 100))}%` }} />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div><p className="flex items-center gap-1.5 text-muted"><span className="size-2 rounded-sm bg-brand" />Spent</p><p className="mt-0.5 font-semibold text-ink tabular-nums">{money(budget.spentThisWeek, currency)}</p></div>
        <div><p className="flex items-center gap-1.5 text-muted"><span className="size-2 rounded-sm bg-brand/40" />Planned</p><p className="mt-0.5 font-semibold text-ink tabular-nums">{money(budget.plannedRemaining, currency)}</p></div>
        <div><p className="text-muted">{over ? 'Over by' : 'Left'}</p><p className={cx('mt-0.5 font-semibold tabular-nums', over ? 'text-critical' : 'text-ink')}>{money(Math.abs(budget.weeklyBudget - used), currency)}</p></div>
      </div>
      {over && <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-critical"><AlertTriangle className="size-3.5" />{pct}% of your weekly budget - try cheaper swaps in the planner.</p>}
    </Card>
  )
}

function NutritionCard({ nutrition }) {
  const { today = {}, targets = {}, mealsLogged = 0 } = nutrition || {}
  return (
    <Card className="p-5">
      <CardHeader title="Today's nutrition" subtitle={`${mealsLogged} meal${mealsLogged === 1 ? '' : 's'} logged · estimates`} icon={Utensils}
        action={<Link to="/app/nutrition" className="text-xs font-medium text-brand hover:underline">Details</Link>} />
      <div className="grid grid-cols-4 gap-2">
        {MACROS.map((m) => {
          const v = today[m.key] || 0
          const t = targets[m.key] || 0
          return (
            <div key={m.key} className="flex flex-col items-center text-center">
              <ProgressRing value={v} max={t || 1} size={64} stroke={6} color={m.color}>
                <span className="text-[11px] font-semibold tabular-nums text-ink">{t ? `${Math.round((v / t) * 100)}%` : '-'}</span>
              </ProgressRing>
              <p className="mt-1.5 text-xs font-medium text-ink-2">{m.label}</p>
              <p className="text-[11px] tabular-nums text-muted">{num(v)}{t ? ` / ${num(t)}` : ''} {m.unit}</p>
            </div>
          )
        })}
      </div>
      {!mealsLogged && <p className="mt-4 text-xs text-muted">Mark a planned meal as cooked or log a meal to start tracking. Values are estimates, not medical advice.</p>}
    </Card>
  )
}

function TodaysPlan({ plan, currency }) {
  if (!plan?.meals?.length) {
    return (
      <Card className="p-5">
        <CardHeader title="Today's meals" icon={CalendarDays} />
        <EmptyState compact icon={CalendarDays} title="No meals planned for today" description="Generate a budget-aware plan built around what's in your kitchen."
          action={<Link to="/app/planner"><Button size="sm" icon={Sparkles}>Plan meals</Button></Link>} />
      </Card>
    )
  }
  const statusBadge = { cooked: <Badge tone="good" icon={CheckCircle2}>Cooked</Badge>, skipped: <Badge tone="neutral" icon={SkipForward}>Skipped</Badge> }
  return (
    <Card className="p-5">
      <CardHeader title="Today's meals" subtitle={fmtDateLong(plan.date)} icon={CalendarDays}
        action={<Link to={`/app/planner/${plan.planId}`} className="text-xs font-medium text-brand hover:underline">Open plan</Link>} />
      <ul className="space-y-2.5">
        {plan.meals.map((m) => (
          <li key={m._id}>
            <Link to={m.recipe ? `/app/recipes/${m.recipe._id}` : `/app/planner/${plan.planId}`} className="flex items-center gap-3 rounded-xl p-2 hover:bg-surface-2">
              <SmartImage src={m.recipe?.imageUrl} alt="" className="size-14 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{MEAL_LABEL[m.mealType]}</p>
                <p className="truncate font-medium text-ink">{m.recipe?.title || 'Recipe removed'}</p>
                <p className="text-xs text-muted">{Math.round(m.calories || 0)} kcal · {m.estimatedCost ? `~${money(m.estimatedCost, currency)} to buy` : 'nothing to buy'}</p>
              </div>
              {statusBadge[m.status]}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function ExpiringCard({ items, onUse, onDiscard }) {
  return (
    <Card className="p-5">
      <CardHeader title="Use these first" subtitle="Expiring soon or already expired" icon={Clock}
        action={<Link to="/app/waste" className="text-xs font-medium text-brand hover:underline">Rescue recipes</Link>} />
      {!items?.length ? (
        <EmptyState compact icon={CheckCircle2} title="Nothing expiring soon" description="Great job - nothing in your kitchen needs urgent attention." />
      ) : (
        <ul className="divide-y divide-line">
          {items.map((it) => (
            <li key={it._id} className="flex items-center gap-3 py-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-lg" aria-hidden>{CATEGORY_EMOJI[it.category] || '🧺'}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium capitalize text-ink">{it.name}</p>
                <p className="text-xs text-muted">{qty(it.quantity, it.unit)} · <ExpiryText daysLeft={it.daysLeft} /></p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Link to="/app/waste" title="Find recipes" aria-label={`Find recipes using ${it.name}`} className="grid size-8 place-items-center rounded-lg text-brand hover:bg-brand-soft"><ChefHat className="size-4" /></Link>
                <button onClick={() => onUse(it)} title="Use" aria-label={`Use ${it.name}`} className="grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-surface-2"><Utensils className="size-4" /></button>
                <button onClick={() => onDiscard(it)} title="Discard" aria-label={`Discard ${it.name}`} className="grid size-8 place-items-center rounded-lg text-critical hover:bg-critical-soft"><Trash2 className="size-4" /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const { data, loading, error, reload, refresh } = useApi(() => get('/dashboard'), [])
  const [adding, setAdding] = useState(false)
  const [useTarget, setUse] = useState({ item: null, mode: 'consume' })

  if (loading && !data) return <DashboardSkeleton />
  if (error && !data) return <ErrorState error={error} onRetry={reload} />
  const d = data
  const s = d.stats
  const currency = d.currency
  const openUse = (it, mode) => setUse({ item: { ...it, status: it.daysLeft != null && it.daysLeft < 0 ? 'expired' : 'expiring_soon' }, mode })

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-muted">{fmtDateLong(new Date())}</p>
          <h1 className="font-display text-[28px] leading-tight text-ink sm:text-[34px]">{greeting()}, {d.greetingName || user?.name?.split(' ')[0]}</h1>
          <p className="mt-1 text-sm text-muted">
            {d.isNewUser ? "Your kitchen is empty - let's get started."
              : s.expired ? `${s.expired} item${s.expired > 1 ? 's have' : ' has'} expired and ${s.expiringSoon} expire${s.expiringSoon === 1 ? 's' : ''} soon.`
                : s.expiringSoon ? `${s.expiringSoon} item${s.expiringSoon > 1 ? 's' : ''} should be used in the next few days.` : 'Everything in your kitchen is fresh.'}
          </p>
        </div>
        <div className="lg:max-w-[640px]"><QuickActions onAdd={() => setAdding(true)} /></div>
      </div>

      {!d.onboardingCompleted && !d.isNewUser && (
        <motion.div {...stagger(0)} className="flex flex-col gap-3 rounded-2xl border border-brand/20 bg-brand-soft p-4 sm:flex-row sm:items-center">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-brand-ink"><Sparkles className="size-5" /></span>
          <div className="flex-1"><p className="font-medium text-ink">Personalise AI Chef Mate</p><p className="text-sm text-ink-2">Tell us your diet, allergies and budget so recipes and plans fit you.</p></div>
          <Link to="/app/welcome"><Button size="sm" iconRight={ArrowRight}>Complete setup</Button></Link>
        </motion.div>
      )}

      {d.isNewUser ? (
        <GettingStarted onAdd={() => setAdding(true)} onboardingCompleted={d.onboardingCompleted} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
            {[
              { label: 'Ingredients', value: s.totalIngredients, icon: Refrigerator, tone: 'brand', to: '/app/inventory', sub: 'in your kitchen' },
              { label: 'Expiring soon', value: s.expiringSoon, icon: Clock, tone: 'warning', to: '/app/inventory?status=expiring_soon', sub: 'use within days' },
              { label: 'Expired', value: s.expired, icon: AlertTriangle, tone: 'critical', to: '/app/inventory?status=expired', sub: 'review or discard' },
              { label: 'Low stock', value: s.lowStock, icon: PackageMinus, tone: 'info', to: '/app/inventory?status=low_stock', sub: 'below your threshold' },
              { label: 'Saved recipes', value: s.savedRecipes, icon: Heart, tone: 'warm', to: '/app/recipes?tab=favourites', sub: 'favourites' },
            ].map((c, i) => (
              <motion.div key={c.label} {...stagger(i)} className={i === 4 ? 'col-span-2 md:col-span-1' : ''}>
                <Link to={c.to} className="block h-full"><StatCard label={c.label} value={c.value} icon={c.icon} tone={c.tone} sub={c.sub} className="h-full hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]" /></Link>
              </motion.div>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <TodaysPlan plan={d.todaysPlan} currency={currency} />
              <ExpiringCard items={d.expiringItems} onUse={(it) => openUse(it, 'consume')} onDiscard={(it) => openUse(it, 'discard')} />
            </div>
            <div className="space-y-6">
              <BudgetCard budget={d.budget} currency={currency} />
              <NutritionCard nutrition={d.nutrition} />
            </div>
          </div>
        </>
      )}

      <section>
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl text-ink">Recommended for you</h2>
            <p className="text-sm text-muted">Ranked by what's in your kitchen, what expires first, your budget and preferences.</p>
          </div>
          <Link to="/app/recipes" className="hidden shrink-0 items-center gap-1 text-sm font-medium text-brand hover:underline sm:inline-flex">All recipes <ArrowRight className="size-4" /></Link>
        </div>
        {d.recommendations?.length ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {d.recommendations.slice(0, 8).map((r, i) => <RecipeCard key={r.recipe._id} recipe={r.recipe} analysis={r} currency={currency} index={i} />)}
          </div>
        ) : (
          <Card><EmptyState compact icon={ChefHat} title="No recommendations yet" description="Add ingredients to your kitchen and we'll suggest recipes that use them." action={<Button size="sm" icon={Plus} onClick={() => setAdding(true)}>Add ingredients</Button>} /></Card>
        )}
      </section>

      {!d.isNewUser && (
        <Card className="p-5">
          <CardHeader title="Recent activity" icon={ActivityIcon} />
          {d.recentActivity?.length ? (
            <ul className="space-y-1">
              {d.recentActivity.map((a) => (
                <li key={a._id}>
                  <Link to={a.link || '/app'} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
                    <span className="size-2 shrink-0 rounded-full bg-brand" aria-hidden />
                    <span className="flex-1 text-sm text-ink-2">{a.message}</span>
                    <span className="shrink-0 text-xs text-muted">{relativeTime(a.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Your recent actions will show up here.</p>}
        </Card>
      )}

      <ItemFormModal open={adding} onClose={() => setAdding(false)} onSaved={() => refresh()} />
      <UseItemModal open={!!useTarget.item} item={useTarget.item} mode={useTarget.mode} onClose={() => setUse({ item: null, mode: 'consume' })} onDone={() => refresh()} />
    </div>
  )
}
