import { useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, ImageOff, X, Plus, TrendingDown, TrendingUp } from 'lucide-react'
import { cx } from './primitives'
import { assetUrl } from '../../services/api'

export function PageHeader({ title, description, actions, eyebrow, className }) {
  return (
    <div className={cx('mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-brand">{eyebrow}</p>}
        <h1 className="font-display text-[28px] leading-tight text-ink sm:text-[32px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted sm:text-[15px]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** KPI tile. `tone` colours the icon chip only - the number stays in text ink. */
export function StatCard({ label, value, sub, icon: Icon, tone = 'brand', trend, onClick, className, loading }) {
  const tones = { brand: 'bg-brand-soft text-brand', good: 'bg-good-soft text-good', warning: 'bg-warning-soft text-warning', critical: 'bg-critical-soft text-critical', info: 'bg-info-soft text-info', warm: 'bg-warm-soft text-warm' }
  const As = onClick ? 'button' : 'div'
  return (
    <As onClick={onClick} className={cx('card p-5 text-left transition-all', onClick && 'hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)] cursor-pointer', className)}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-muted">{label}</span>
        {Icon && <span className={cx('grid size-9 place-items-center rounded-xl', tones[tone])}><Icon className="size-[18px]" /></span>}
      </div>
      {loading ? <div className="skeleton mt-3 h-8 w-20" /> : <p className="mt-2 font-display text-[30px] leading-none text-ink tabular-nums">{value}</p>}
      {(sub || trend != null) && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
          {trend != null && (
            <span className={cx('inline-flex items-center gap-0.5 font-medium', trend.good ? 'text-good' : 'text-critical')}>
              {trend.direction === 'down' ? <TrendingDown className="size-3.5" /> : <TrendingUp className="size-3.5" />}{trend.label}
            </span>
          )}
          {sub}
        </p>
      )}
    </As>
  )
}

export function ProgressBar({ value, max = 100, tone = 'brand', className, label, showValue, height = 'h-2' }) {
  const pct = Math.max(0, Math.min(100, max ? (value / max) * 100 : 0))
  const over = max && value > max
  const colors = { brand: 'bg-brand', good: 'bg-good', warning: 'bg-warning', critical: 'bg-critical', info: 'bg-info', warm: 'bg-warm' }
  return (
    <div className={className}>
      {(label || showValue) && <div className="mb-1.5 flex justify-between text-xs"><span className="text-ink-2 font-medium">{label}</span>{showValue && <span className="text-muted tabular-nums">{showValue}</span>}</div>}
      <div className={cx('w-full overflow-hidden rounded-full bg-surface-3', height)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className={cx('h-full rounded-full transition-[width] duration-700 ease-out', over ? colors.critical : colors[tone])} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function ProgressRing({ value, max = 100, size = 64, stroke = 6, color = 'var(--brand)', children, className }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(1, max ? value / max : 0))
  return (
    <div className={cx('relative inline-grid place-items-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--surface-3)" strokeWidth={stroke} fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={value > max ? 'var(--critical)' : color} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct) }} transition={{ duration: 0.9, ease: 'easeOut' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  )
}

/** Image with a graceful fallback (food-themed gradient + icon). */
export function SmartImage({ src, alt = '', className, fallbackClass }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return <div className={cx('grid place-items-center bg-gradient-to-br from-forest-100 via-cream-200 to-forest-200 text-forest-600', className, fallbackClass)}><ImageOff className="size-6 opacity-50" /></div>
  }
  return <img src={assetUrl(src)} alt={alt} loading="lazy" onError={() => setFailed(true)} className={cx('object-cover', className)} />
}

export function Pagination({ page, pages, onChange, className }) {
  if (!pages || pages <= 1) return null
  return (
    <div className={cx('flex items-center justify-center gap-2', className)}>
      <button disabled={page <= 1} onClick={() => onChange(page - 1)} className="grid size-9 place-items-center rounded-xl border border-line bg-surface disabled:opacity-40 hover:bg-surface-2" aria-label="Previous page"><ChevronLeft className="size-4" /></button>
      <span className="px-2 text-sm text-muted tabular-nums">Page {page} of {pages}</span>
      <button disabled={page >= pages} onClick={() => onChange(page + 1)} className="grid size-9 place-items-center rounded-xl border border-line bg-surface disabled:opacity-40 hover:bg-surface-2" aria-label="Next page"><ChevronRight className="size-4" /></button>
    </div>
  )
}

/** Chip-style multi-value input (allergies, dislikes, ingredients). */
export function TagInput({ value = [], onChange, placeholder = 'Type and press Enter', suggestions = [], className }) {
  const [text, setText] = useState('')
  const add = (t) => {
    const v = t.trim().toLowerCase()
    if (v && !value.includes(v)) onChange([...value, v])
    setText('')
  }
  const remaining = suggestions.filter((s) => !value.includes(s.toLowerCase()))
  return (
    <div className={className}>
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-xl border border-line-strong bg-surface px-2 py-1.5 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-lg bg-brand-soft px-2 py-1 text-xs font-medium text-brand">
            {t}
            <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((x) => x !== t))} className="hover:text-critical"><X className="size-3" /></button>
          </span>
        ))}
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={value.length ? '' : placeholder}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text) } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1)) }}
          onBlur={() => text && add(text)} className="min-w-[120px] flex-1 bg-transparent px-1 py-1 text-sm outline-none placeholder:text-muted/70" />
      </div>
      {remaining.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {remaining.slice(0, 10).map((s) => (
            <button type="button" key={s} onClick={() => add(s)} className="inline-flex items-center gap-1 rounded-lg border border-dashed border-line-strong px-2 py-1 text-xs text-muted hover:border-brand hover:text-brand"><Plus className="size-3" />{s}</button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Tabs({ tabs, value, onChange, className }) {
  return (
    <div className={cx('flex gap-1 overflow-x-auto no-scrollbar border-b border-line', className)}>
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)} className={cx('relative whitespace-nowrap px-3.5 py-2.5 text-sm font-medium transition-colors', value === t.value ? 'text-brand' : 'text-muted hover:text-ink')}>
          <span className="inline-flex items-center gap-1.5">{t.icon && <t.icon className="size-4" />}{t.label}{t.count != null && <span className="rounded-full bg-surface-2 px-1.5 text-[11px] text-muted">{t.count}</span>}</span>
          {value === t.value && <motion.span layoutId="tab-underline" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand" />}
        </button>
      ))}
    </div>
  )
}

export const fadeUp = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.35, ease: 'easeOut' } }
export const stagger = (i, base = 0.04) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.35, delay: i * base, ease: 'easeOut' } })
