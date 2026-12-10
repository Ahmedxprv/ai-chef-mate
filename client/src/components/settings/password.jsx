import { Check } from 'lucide-react'
import { cx } from '../ui'

export const PASSWORD_RULES = [
  { label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { label: 'Contains a letter', test: (p) => /[A-Za-z]/.test(p) },
  { label: 'Contains a number', test: (p) => /\d/.test(p) },
]
const EXTRA = [(p) => p.length >= 12, (p) => /[A-Z]/.test(p) && /[a-z]/.test(p), (p) => /[^A-Za-z0-9]/.test(p)]

export function PasswordStrength({ password }) {
  if (!password) return null
  const base = PASSWORD_RULES.filter((r) => r.test(password)).length
  const score = base + (base === 3 ? EXTRA.filter((f) => f(password)).length : 0) // 0..6
  const level = score <= 2 ? { label: 'Weak', tone: 'bg-critical', w: '25%' } : score === 3 ? { label: 'Fair', tone: 'bg-warning', w: '50%' } : score <= 4 ? { label: 'Good', tone: 'bg-info', w: '75%' } : { label: 'Strong', tone: 'bg-good', w: '100%' }
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3"><div className={cx('h-full rounded-full transition-all', level.tone)} style={{ width: level.w }} /></div>
        <span className="text-xs font-medium text-ink-2">{level.label}</span>
      </div>
      <ul className="grid gap-1 sm:grid-cols-3">
        {PASSWORD_RULES.map((r) => {
          const ok = r.test(password)
          return <li key={r.label} className={cx('inline-flex items-center gap-1 text-xs', ok ? 'text-good' : 'text-muted')}><Check className={cx('size-3', !ok && 'opacity-30')} />{r.label}</li>
        })}
      </ul>
    </div>
  )
}
