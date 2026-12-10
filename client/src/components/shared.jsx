import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { AlertTriangle, Clock, Flame, Heart, PackageMinus, Leaf, ChefHat, Sparkles, CircleCheck } from 'lucide-react'
import { Badge, SmartImage, cx } from './ui'
import { money, minutes, expiryLabel } from '../utils/format'

export function Logo({ className, light, compact }) {
  return (
    <Link to="/" className={cx('inline-flex items-center gap-2.5', className)} aria-label="AI Chef Mate home">
      <span className={cx('grid size-9 place-items-center rounded-xl shadow-sm', light ? 'bg-white/15 text-white' : 'bg-forest-700 text-cream-100')}>
        <ChefHat className="size-5" />
      </span>
      {!compact && (
        <span className={cx('font-display text-[19px] font-semibold leading-none', light ? 'text-white' : 'text-ink')}>
          AI Chef <span className={light ? 'text-leaf' : 'text-forest-500 dark:text-accent'}>Mate</span>
        </span>
      )}
    </Link>
  )
}

const STATUS = {
  fresh: { tone: 'good', label: 'Fresh', icon: Leaf },
  expiring_soon: { tone: 'warning', label: 'Expiring soon', icon: Clock },
  expired: { tone: 'critical', label: 'Expired', icon: AlertTriangle },
  low_stock: { tone: 'info', label: 'Low stock', icon: PackageMinus },
}

/** Inventory status: always icon + label (never colour alone). */
export function StatusBadge({ status, className }) {
  const s = STATUS[status] || STATUS.fresh
  return <Badge tone={s.tone} icon={s.icon} className={className}>{s.label}</Badge>
}

export function ExpiryText({ daysLeft, className }) {
  const tone = daysLeft == null ? 'text-muted' : daysLeft < 0 ? 'text-critical' : daysLeft <= 3 ? 'text-warning' : 'text-muted'
  return <span className={cx('text-xs font-medium', tone, className)}>{expiryLabel(daysLeft)}</span>
}

/**
 * Recipe card used across recipes, recommendations, dashboard and planner pickers.
 * Accepts a slim recipe plus optional analysis fields (estimatedCost, pantryMatch, reasons).
 */
export function RecipeCard({ recipe, analysis = {}, currency = 'USD', onFavourite, isFavourite, to, compact, index = 0, footer }) {
  const r = recipe
  const total = r.totalTime ?? (r.prepTime || 0) + (r.cookTime || 0)
  const match = analysis.pantryMatch ?? r.pantryMatch
  const cost = analysis.estimatedCost ?? r.estimatedCost
  const reasons = analysis.reasons || []
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: Math.min(index, 12) * 0.04 }}
      className="group card relative overflow-hidden flex flex-col hover:-translate-y-1 hover:shadow-[var(--shadow-lift)] transition-all duration-300">
      <Link to={to || `/app/recipes/${r._id}`} className="relative block overflow-hidden">
        <SmartImage src={r.imageUrl} alt={r.title} className={cx('w-full transition-transform duration-500 group-hover:scale-105', compact ? 'h-36' : 'h-44')} />
        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3">
          <div className="flex flex-wrap gap-1.5">
            {r.source === 'ai' && <span className="inline-flex items-center gap-1 rounded-full bg-forest-800/85 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur"><Sparkles className="size-3" />AI</span>}
            {match != null && match >= 0.6 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-forest-700 backdrop-blur">
                <CircleCheck className="size-3" />{Math.round(match * 100)}% in kitchen
              </span>
            )}
          </div>
        </div>
      </Link>
      {onFavourite && (
        <button onClick={(e) => { e.preventDefault(); onFavourite(r) }} aria-label={isFavourite ? 'Remove from favourites' : 'Save to favourites'}
          className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-white/90 text-forest-800 shadow-sm backdrop-blur transition hover:scale-110">
          <Heart className={cx('size-[18px]', isFavourite && 'fill-warm text-warm')} />
        </button>
      )}
      <div className="flex flex-1 flex-col p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{r.cuisine}</p>
        <Link to={to || `/app/recipes/${r._id}`} className="mt-1 font-display text-[17px] leading-snug text-ink hover:text-brand line-clamp-2">{r.title}</Link>
        {!compact && reasons.length > 0 && <p className="mt-1.5 text-xs text-brand line-clamp-2">✦ {reasons[0]}</p>}
        <div className="mt-auto pt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1"><Clock className="size-3.5" />{minutes(total)}</span>
          {r.nutrition?.calories ? <span className="inline-flex items-center gap-1"><Flame className="size-3.5" />{Math.round(r.nutrition.calories)} kcal</span> : null}
          {cost != null && <span className="ml-auto font-semibold text-ink tabular-nums" title="Estimated cost of ingredients you still need">{cost === 0 ? 'No extra cost' : `~${money(cost, currency)}`}</span>}
        </div>
        {footer}
      </div>
    </motion.div>
  )
}

export function RecipeCardSkeleton() {
  return (
    <div className="card overflow-hidden">
      <div className="skeleton h-44 rounded-none" />
      <div className="space-y-2 p-4"><div className="skeleton h-3 w-16" /><div className="skeleton h-5 w-3/4" /><div className="skeleton h-3 w-1/2" /></div>
    </div>
  )
}

/** Small honest label for estimated values. */
export function EstimateNote({ children = 'Estimated', className }) {
  return <span className={cx('text-[11px] text-muted', className)} title="Calculated from the editable price/nutrition database - not live data">{children}</span>
}
