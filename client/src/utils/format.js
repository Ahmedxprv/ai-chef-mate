const SYMBOLS = { USD: '$', EUR: '€', GBP: '£', INR: '₹', PKR: 'Rs ', AED: 'AED ', CAD: 'C$', AUD: 'A$', JPY: '¥', SAR: 'SAR ', BDT: '৳', NGN: '₦' }

export function money(amount, currency = 'USD', { decimals } = {}) {
  const n = Number(amount) || 0
  const d = decimals ?? (Math.abs(n) >= 1000 ? 0 : 2)
  const sym = SYMBOLS[currency] ?? `${currency} `
  return `${n < 0 ? '-' : ''}${sym}${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })}`
}

export const num = (n, d = 0) => (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: d })

export const qty = (q, unit) => {
  const v = Number(q) || 0
  const s = Number.isInteger(v) ? String(v) : v.toFixed(v < 1 ? 2 : 1).replace(/\.0+$/, '')
  return `${s} ${unit === 'pc' ? (v === 1 ? 'pc' : 'pcs') : unit}`
}

export const titleCase = (s = '') => String(s).replace(/[_-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
export const capitalize = (s = '') => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '')

export const fmtDate = (d, opts = { day: 'numeric', month: 'short' }) => (d ? new Date(d).toLocaleDateString(undefined, opts) : '-')
export const fmtDateLong = (d) => fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })
export const fmtDay = (d) => fmtDate(d, { weekday: 'short' })
export const toInputDate = (d) => {
  if (!d) return ''
  const x = new Date(d)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

export function relativeTime(d) {
  const diff = (Date.now() - new Date(d).getTime()) / 1000
  if (diff < 60) return 'just now'
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`
  return fmtDate(d)
}

export function expiryLabel(daysLeft) {
  if (daysLeft == null) return 'No expiry date'
  if (daysLeft < -1) return `Expired ${-daysLeft} days ago`
  if (daysLeft === -1) return 'Expired yesterday'
  if (daysLeft === 0) return 'Expires today'
  if (daysLeft === 1) return 'Expires tomorrow'
  return `Expires in ${daysLeft} days`
}

export const minutes = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m} min`)

export const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export const MEAL_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' }
export const CATEGORY_EMOJI = {
  vegetables: '🥕', fruits: '🍎', dairy: '🧀', meat: '🍗', seafood: '🐟', grains: '🌾', legumes: '🫘', bakery: '🍞',
  spices: '🌶️', condiments: '🫙', oils: '🫒', nuts: '🥜', beverages: '🥤', frozen: '🧊', other: '🧺',
}
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'PKR', 'AED', 'SAR', 'CAD', 'AUD', 'BDT', 'NGN', 'JPY']
