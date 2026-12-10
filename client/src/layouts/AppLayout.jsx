import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  LayoutDashboard, Refrigerator, ScanLine, BookOpen, CalendarDays, ShoppingCart, Recycle, Apple, BarChart3, MessageCircleHeart,
  Settings, Bell, Moon, Camera, Sun, LogOut, Menu, X, ChevronsLeft, ChevronsRight, CheckCheck, Clock, AlertTriangle, PackageMinus, Wallet, Info, UserRound,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { get, patch, post } from '../services/api'
import { Logo } from '../components/shared'
import ErrorBoundary from '../components/ErrorBoundary'
import ChatWidget from '../components/ChatWidget'
import { Spinner, cx } from '../components/ui'
import { relativeTime } from '../utils/format'

export const NAV = [
  { group: 'Kitchen', items: [
    { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/app/inventory', label: 'Inventory', icon: Refrigerator },
    { to: '/app/scan', label: 'Scan ingredients', icon: ScanLine },
    { to: '/app/waste', label: 'Expiry & waste', icon: Recycle },
  ] },
  { group: 'Cook & plan', items: [
    { to: '/app/recipes', label: 'Recipes', icon: BookOpen, activeWhen: (p) => p.startsWith('/app/recipes') && !p.startsWith('/app/recipes/from-photo') },
    { to: '/app/recipes/from-photo', label: 'Dish to recipe', icon: Camera },
    { to: '/app/planner', label: 'Meal planner', icon: CalendarDays },
    { to: '/app/grocery', label: 'Grocery list', icon: ShoppingCart },
    { to: '/app/assistant', label: 'AI assistant', icon: MessageCircleHeart },
  ] },
  { group: 'Insights', items: [
    { to: '/app/nutrition', label: 'Nutrition', icon: Apple },
    { to: '/app/analytics', label: 'Analytics', icon: BarChart3 },
  ] },
]

const MOBILE_NAV = [
  { to: '/app', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/app/inventory', label: 'Kitchen', icon: Refrigerator },
  { to: '/app/recipes', label: 'Recipes', icon: BookOpen },
  { to: '/app/planner', label: 'Plan', icon: CalendarDays },
]

const N_ICON = { expiry: Clock, expired: AlertTriangle, low_stock: PackageMinus, budget: Wallet, system: Info }
const N_TONE = { expiry: 'bg-warning-soft text-warning', expired: 'bg-critical-soft text-critical', low_stock: 'bg-info-soft text-info', budget: 'bg-warm-soft text-warm', system: 'bg-brand-soft text-brand' }

function useClickOutside(ref, onOutside, active) {
  useEffect(() => {
    if (!active) return
    const h = (e) => ref.current && !ref.current.contains(e.target) && onOutside()
    const k = (e) => e.key === 'Escape' && onOutside()
    document.addEventListener('mousedown', h)
    document.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k) }
  }, [ref, onOutside, active])
}

function NavItems({ collapsed, onNavigate }) {
  const { pathname } = useLocation()
  return (
    <nav className="space-y-6">
      {NAV.map((g) => (
        <div key={g.group}>
          {!collapsed && <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{g.group}</p>}
          <ul className="space-y-0.5">
            {g.items.map((i) => (
              <li key={i.to}>
                <NavLink to={i.to} end={i.end} onClick={onNavigate} title={collapsed ? i.label : undefined}
                  className={({ isActive: a }) => { const isActive = i.activeWhen ? i.activeWhen(pathname) : a; return cx('group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                    collapsed && 'justify-center px-0', isActive ? 'bg-brand-soft text-brand' : 'text-ink-2 hover:bg-surface-2 hover:text-ink') }}>
                  {({ isActive: a }) => { const isActive = i.activeWhen ? i.activeWhen(pathname) : a; return (<>
                    {isActive && <motion.span layoutId="nav-active" className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-brand" />}
                    <i.icon className="size-[18px] shrink-0" />
                    {!collapsed && <span className="truncate">{i.label}</span>}
                  </>) }}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function NotificationsMenu() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState(null)
  const [unread, setUnread] = useState(0)
  const ref = useRef(null)
  const navigate = useNavigate()
  const location = useLocation()
  const close = useCallback(() => setOpen(false), [])
  useClickOutside(ref, close, open)

  const refreshCount = useCallback(() => {
    get('/notifications/unread-count').then(({ data }) => setUnread(data.unread)).catch(() => {})
  }, [])
  useEffect(() => { refreshCount() }, [refreshCount, location.pathname])
  useEffect(() => {
    const t = setInterval(refreshCount, 120000)
    window.addEventListener('acm:notifications', refreshCount)
    return () => { clearInterval(t); window.removeEventListener('acm:notifications', refreshCount) }
  }, [refreshCount])

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next) {
      setItems(null)
      get('/notifications', { limit: 8 }).then(({ data, meta }) => { setItems(data); setUnread(meta?.unread ?? 0) }).catch(() => setItems([]))
    }
  }
  const openItem = async (n) => {
    if (!n.read) { patch(`/notifications/${n._id}/read`).catch(() => {}); setUnread((u) => Math.max(0, u - 1)) }
    setOpen(false)
    navigate(n.link || '/app/notifications')
  }
  const readAll = async () => {
    await post('/notifications/read-all').catch(() => {})
    setItems((xs) => xs?.map((x) => ({ ...x, read: true })))
    setUnread(0)
  }

  return (
    <div className="relative" ref={ref}>
      <button onClick={toggle} aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`} aria-expanded={open}
        className="relative grid size-10 place-items-center rounded-xl text-ink-2 hover:bg-surface-2 hover:text-ink">
        <Bell className="size-[19px]" />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 grid min-w-[18px] place-items-center rounded-full bg-warm px-1 text-[10px] font-bold leading-[18px] text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.15 }}
            className="absolute right-0 top-12 z-50 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-lift)]">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-semibold text-ink">Notifications</p>
              <button onClick={readAll} disabled={!unread} className="inline-flex items-center gap-1 text-xs font-medium text-brand disabled:text-muted"><CheckCheck className="size-3.5" />Mark all read</button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto scrollbar-thin">
              {items === null ? <div className="grid place-items-center py-10"><Spinner /></div>
                : items.length === 0 ? <p className="px-4 py-10 text-center text-sm text-muted">You're all caught up.</p>
                : items.map((n) => {
                  const Icon = N_ICON[n.type] || Info
                  return (
                    <button key={n._id} onClick={() => openItem(n)} className={cx('flex w-full gap-3 border-b border-line/60 px-4 py-3 text-left last:border-0 hover:bg-surface-2', !n.read && 'bg-brand-soft/40')}>
                      <span className={cx('grid size-8 shrink-0 place-items-center rounded-lg', N_TONE[n.type])}><Icon className="size-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2"><span className="truncate text-sm font-medium text-ink">{n.title}</span>{!n.read && <span className="size-2 shrink-0 rounded-full bg-warm" aria-label="unread" />}</span>
                        <span className="mt-0.5 block text-xs text-muted line-clamp-2">{n.message}</span>
                        <span className="mt-1 block text-[11px] text-muted">{relativeTime(n.createdAt)}</span>
                      </span>
                    </button>
                  )
                })}
            </div>
            <Link to="/app/notifications" onClick={() => setOpen(false)} className="block border-t border-line px-4 py-2.5 text-center text-sm font-medium text-brand hover:bg-surface-2">View all</Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function UserMenu() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const close = useCallback(() => setOpen(false), [])
  useClickOutside(ref, close, open)
  const initials = (user?.name || '?').split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase()
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Account menu" className="flex items-center gap-2 rounded-xl p-1 pr-2 hover:bg-surface-2">
        {user?.avatarUrl ? <img src={user.avatarUrl} alt="" className="size-8 rounded-lg object-cover" />
          : <span className="grid size-8 place-items-center rounded-lg bg-forest-700 text-xs font-semibold text-cream-100">{initials}</span>}
        <span className="hidden max-w-[120px] truncate text-sm font-medium text-ink md:block">{user?.name}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}
            className="absolute right-0 top-12 z-50 w-60 overflow-hidden rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--shadow-lift)]">
            <div className="px-3 py-2">
              <p className="truncate text-sm font-semibold text-ink">{user?.name}</p>
              <p className="truncate text-xs text-muted">{user?.email}</p>
              {user?.isDemo && <span className="mt-1.5 inline-block rounded-full bg-warm-soft px-2 py-0.5 text-[11px] font-medium text-warm">Demo account - sample data</span>}
            </div>
            <div className="my-1 h-px bg-line" />
            <Link to="/app/settings" onClick={close} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-2 hover:bg-surface-2"><UserRound className="size-4" />Profile & preferences</Link>
            <Link to="/app/settings/prices" onClick={close} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-2 hover:bg-surface-2"><Wallet className="size-4" />Ingredient prices</Link>
            <button onClick={logout} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-critical hover:bg-critical-soft"><LogOut className="size-4" />Log out</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default function AppLayout() {
  const { isDark, toggle } = useTheme()
  const { user } = useAuth()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('acm-sidebar') === '1')
  const [drawer, setDrawer] = useState(false)
  useEffect(() => { localStorage.setItem('acm-sidebar', collapsed ? '1' : '0') }, [collapsed])
  useEffect(() => { setDrawer(false); window.scrollTo({ top: 0 }) }, [location.pathname])

  return (
    <div className="min-h-screen bg-bg">
      {/* Desktop sidebar */}
      <aside className={cx('fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface transition-[width] duration-300 lg:flex', collapsed ? 'w-[76px]' : 'w-64')}>
        <div className={cx('flex h-16 items-center', collapsed ? 'justify-center' : 'px-5')}><Logo compact={collapsed} /></div>
        <div className="flex-1 overflow-y-auto scrollbar-thin px-3 py-4"><NavItems collapsed={collapsed} /></div>
        <div className="border-t border-line p-3 space-y-0.5">
          <NavLink to="/app/settings" title={collapsed ? 'Settings' : undefined} className={({ isActive }) => cx('flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium', collapsed && 'justify-center px-0', isActive ? 'bg-brand-soft text-brand' : 'text-ink-2 hover:bg-surface-2')}>
            <Settings className="size-[18px]" />{!collapsed && 'Settings'}
          </NavLink>
          <button onClick={() => setCollapsed(!collapsed)} className={cx('flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink', collapsed && 'justify-center px-0')} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronsRight className="size-[18px]" /> : <><ChevronsLeft className="size-[18px]" />Collapse</>}
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div className="absolute inset-0 bg-forest-950/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', damping: 30, stiffness: 320 }}
              className="absolute inset-y-0 left-0 flex w-72 flex-col bg-surface shadow-xl">
              <div className="flex h-16 items-center justify-between px-5"><Logo /><button onClick={() => setDrawer(false)} aria-label="Close menu" className="rounded-lg p-1.5 text-muted hover:bg-surface-2"><X className="size-5" /></button></div>
              <div className="flex-1 overflow-y-auto px-3 py-4"><NavItems onNavigate={() => setDrawer(false)} /></div>
              <div className="border-t border-line p-3">
                <NavLink to="/app/settings" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-2 hover:bg-surface-2"><Settings className="size-[18px]" />Settings</NavLink>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className={cx('transition-[padding] duration-300', collapsed ? 'lg:pl-[76px]' : 'lg:pl-64')}>
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-line bg-bg/85 px-4 backdrop-blur-md sm:px-6">
          <button onClick={() => setDrawer(true)} className="grid size-10 place-items-center rounded-xl text-ink-2 hover:bg-surface-2 lg:hidden" aria-label="Open menu"><Menu className="size-5" /></button>
          <div className="lg:hidden"><Logo compact /></div>
          {user?.isDemo && <span className="hidden rounded-full bg-warm-soft px-2.5 py-1 text-xs font-medium text-warm sm:inline">Demo account · sample data</span>}
          <div className="ml-auto flex items-center gap-1">
            <button onClick={toggle} className="grid size-10 place-items-center rounded-xl text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
              {isDark ? <Sun className="size-[19px]" /> : <Moon className="size-[19px]" />}
            </button>
            <NotificationsMenu />
            <UserMenu />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12">
          <Suspense fallback={<div className="grid min-h-[50vh] place-items-center"><Spinner className="size-7" /></div>}>
            <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
              <ErrorBoundary resetKey={location.pathname}><Outlet /></ErrorBoundary>
            </motion.div>
          </Suspense>
        </main>
      </div>

      {/* Floating AI chat - every app page, bottom-left */}
      <ChatWidget sidebarCollapsed={collapsed} />

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur-md lg:hidden" aria-label="Primary">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {MOBILE_NAV.slice(0, 2).map((i) => <BottomItem key={i.to} {...i} />)}
          <div className="grid place-items-center">
            <Link to="/app/scan" aria-label="Scan ingredients" className="-mt-6 grid size-14 place-items-center rounded-2xl bg-brand text-brand-ink shadow-[var(--shadow-lift)]"><ScanLine className="size-6" /></Link>
          </div>
          {MOBILE_NAV.slice(2).map((i) => <BottomItem key={i.to} {...i} />)}
        </div>
      </nav>
    </div>
  )
}

function BottomItem({ to, label, icon: Icon, end }) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium', isActive ? 'text-brand' : 'text-muted')}>
      <Icon className="size-5" />{label}
    </NavLink>
  )
}
