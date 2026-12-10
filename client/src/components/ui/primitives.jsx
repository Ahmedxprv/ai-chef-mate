import { forwardRef, useId } from 'react'
import { Loader2 } from 'lucide-react'

export const cx = (...c) => c.filter(Boolean).join(' ')

const VARIANTS = {
  primary: 'bg-brand text-brand-ink hover:bg-brand-hover shadow-sm',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-surface-2',
  soft: 'bg-brand-soft text-brand hover:brightness-95',
  ghost: 'text-ink-2 hover:bg-surface-2',
  danger: 'bg-critical text-white hover:brightness-110',
  'danger-soft': 'bg-critical-soft text-critical hover:brightness-95',
  warm: 'bg-warm text-white hover:brightness-105',
}
const SIZES = { xs: 'h-7 px-2.5 text-xs gap-1', sm: 'h-9 px-3 text-sm gap-1.5', md: 'h-10 px-4 text-sm gap-2', lg: 'h-12 px-6 text-base gap-2' }

export const Button = forwardRef(function Button({ variant = 'primary', size = 'md', loading, icon: Icon, iconRight: IconRight, className, children, disabled, ...props }, ref) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx('inline-flex items-center justify-center rounded-xl font-medium transition-all active:scale-[0.98] disabled:opacity-55 disabled:pointer-events-none whitespace-nowrap', VARIANTS[variant], SIZES[size], className)}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : Icon ? <Icon className={size === 'xs' ? 'size-3.5' : 'size-4'} /> : null}
      {children}
      {IconRight && !loading && <IconRight className="size-4" />}
    </button>
  )
})

export function IconButton({ icon: Icon, label, className, size = 'md', variant = 'ghost', ...props }) {
  const s = size === 'sm' ? 'size-8' : 'size-10'
  return (
    <button aria-label={label} title={label} className={cx('inline-flex items-center justify-center rounded-xl transition-colors disabled:opacity-50', s, VARIANTS[variant], className)} {...props}>
      <Icon className="size-[18px]" />
    </button>
  )
}

export function Card({ className, children, as: As = 'div', ...props }) {
  return <As className={cx('card', className)} {...props}>{children}</As>
}

export function CardHeader({ title, subtitle, action, icon: Icon, className }) {
  return (
    <div className={cx('flex items-start justify-between gap-3 mb-4', className)}>
      <div className="flex items-start gap-3 min-w-0">
        {Icon && <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><Icon className="size-[18px]" /></span>}
        <div className="min-w-0">
          <h3 className="font-sans text-[15px] font-semibold text-ink">{title}</h3>
          {subtitle && <p className="text-sm text-muted mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  )
}

const BADGE = {
  neutral: 'bg-surface-2 text-ink-2', brand: 'bg-brand-soft text-brand', good: 'bg-good-soft text-good', warning: 'bg-warning-soft text-warning',
  critical: 'bg-critical-soft text-critical', info: 'bg-info-soft text-info', warm: 'bg-warm-soft text-warm', outline: 'border border-line-strong text-ink-2',
}
export function Badge({ tone = 'neutral', icon: Icon, className, children }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap', BADGE[tone], className)}>
      {Icon && <Icon className="size-3" />}
      {children}
    </span>
  )
}

export function Field({ label, hint, error, children, className, htmlFor, required }) {
  return (
    <div className={cx('space-y-1.5', className)}>
      {label && <label htmlFor={htmlFor} className="block text-sm font-medium text-ink-2">{label}{required && <span className="text-critical"> *</span>}</label>}
      {children}
      {error ? <p className="text-xs text-critical">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  )
}

const inputBase = 'w-full rounded-xl border bg-surface px-3.5 text-sm text-ink placeholder:text-muted/70 transition-colors focus:outline-none focus:ring-4 focus:ring-brand/10 focus:border-brand disabled:opacity-60'

export const Input = forwardRef(function Input({ label, hint, error, icon: Icon, className, containerClass, required, ...props }, ref) {
  const id = useId()
  const el = (
    <div className="relative">
      {Icon && <Icon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />}
      <input ref={ref} id={props.id || id} aria-invalid={!!error} className={cx(inputBase, 'h-10', Icon && 'pl-10', error ? 'border-critical' : 'border-line-strong', className)} {...props} />
    </div>
  )
  return label || hint || error ? <Field label={label} hint={hint} error={error} htmlFor={props.id || id} className={containerClass} required={required}>{el}</Field> : el
})

export const Select = forwardRef(function Select({ label, hint, error, options = [], className, containerClass, placeholder, ...props }, ref) {
  const id = useId()
  const el = (
    <select ref={ref} id={props.id || id} className={cx(inputBase, 'h-10 pr-8 appearance-none bg-[url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%2216%22%20height%3D%2216%22%20fill%3D%22none%22%20stroke%3D%22%236b746f%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22m4%206%204%204%204-4%22/%3E%3C/svg%3E")] bg-no-repeat bg-[right_0.7rem_center]', error ? 'border-critical' : 'border-line-strong', className)} {...props}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((o) => (typeof o === 'string' ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  )
  return label || hint || error ? <Field label={label} hint={hint} error={error} htmlFor={props.id || id} className={containerClass}>{el}</Field> : el
})

export const Textarea = forwardRef(function Textarea({ label, hint, error, className, containerClass, ...props }, ref) {
  const id = useId()
  const el = <textarea ref={ref} id={props.id || id} className={cx(inputBase, 'py-2.5 min-h-[88px] resize-y', error ? 'border-critical' : 'border-line-strong', className)} {...props} />
  return label || hint || error ? <Field label={label} hint={hint} error={error} htmlFor={props.id || id} className={containerClass}>{el}</Field> : el
})

export function Toggle({ checked, onChange, label, description, disabled }) {
  return (
    <label className={cx('flex items-start justify-between gap-4 cursor-pointer', disabled && 'opacity-60 cursor-not-allowed')}>
      {(label || description) && (
        <span>
          <span className="block text-sm font-medium text-ink">{label}</span>
          {description && <span className="block text-xs text-muted mt-0.5">{description}</span>}
        </span>
      )}
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cx('relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-brand' : 'bg-surface-3')}>
        <span className={cx('absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} />
      </button>
    </label>
  )
}

export function Spinner({ className }) {
  return <Loader2 className={cx('size-5 animate-spin text-brand', className)} />
}

export function Skeleton({ className }) {
  return <div className={cx('skeleton', className)} />
}

export function Segmented({ value, onChange, options, size = 'md', className }) {
  return (
    <div className={cx('inline-flex rounded-xl bg-surface-2 p-1 gap-1', className)} role="tablist">
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value
        const l = typeof o === 'string' ? o : o.label
        return (
          <button key={v} role="tab" aria-selected={value === v} onClick={() => onChange(v)}
            className={cx('rounded-lg font-medium transition-all', size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm', value === v ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink')}>
            {l}
          </button>
        )
      })}
    </div>
  )
}
