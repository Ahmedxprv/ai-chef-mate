import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useScroll, useTransform } from 'framer-motion'
import {
  ArrowRight, ScanLine, Refrigerator, BookOpen, CalendarDays, ShoppingCart, Recycle, Apple, MessageCircleHeart, BarChart3,
  Moon, Sun, Menu, X, ChevronDown, Clock, CircleCheck, Leaf, Wallet, Sparkles, Camera, Quote, Star, AlertTriangle, ShieldCheck,
} from 'lucide-react'
import { Logo } from '../components/shared'
import { SmartImage, cx } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

const img = (id, w = 1200) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`
const IMG = {
  hero: img('1512621776951-a57141f2eefd', 1400),
  bowl: img('1490645935967-10de6ba17061', 900),
  produce: img('1540189549336-e6e99c3679fe', 900),
  pancakes: img('1567620905732-2d1ec7ab7445', 600),
  oats: img('1517673132405-a56a62b18caf', 600),
  pasta: img('1621996346565-e3dbc646d9a9', 600),
  toast: img('1588137378633-dea1336ce1e2', 600),
}

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#how', label: 'How it works' },
  { href: '#planning', label: 'Meal planning' },
  { href: '#waste', label: 'Less waste' },
  { href: '#faq', label: 'FAQ' },
]

const FEATURES = [
  { icon: ScanLine, title: 'Ingredient recognition', text: 'Snap a photo of your groceries and review detected items before they are added. Manual entry is always available.' },
  { icon: Refrigerator, title: 'Smart inventory', text: 'Track quantities, storage and expiry dates. Items are flagged as fresh, expiring soon, expired or low stock automatically.' },
  { icon: BookOpen, title: 'Recipe recommendations', text: 'Recipes ranked by what you already have, what is about to expire, your budget, diet and allergies, with the reasons shown.' },
  { icon: CalendarDays, title: 'Budget meal planner', text: 'Daily or weekly plans that respect your budget. Swap any meal for a cheaper or different alternative in one click.' },
  { icon: ShoppingCart, title: 'Smart grocery list', text: 'Only what you are missing for your plan, grouped by category, with estimated costs. Purchased items flow into your inventory.' },
  { icon: Recycle, title: 'Food waste tracking', text: 'See what you rescued and what you discarded, and get expiry alerts early enough to cook it instead.' },
  { icon: Apple, title: 'Nutrition tracking', text: 'Log meals you cook and compare estimated calories and macros against your own targets.' },
  { icon: MessageCircleHeart, title: 'AI cooking assistant', text: 'Ask what to cook, how to substitute an ingredient or how to store leftovers. It knows your kitchen and preferences.' },
  { icon: BarChart3, title: 'Kitchen analytics', text: 'Spending, waste, consumption and nutrition trends built from your own activity, not from made-up numbers.' },
]

const STEPS = [
  { icon: Camera, title: 'Add your ingredients', text: 'Scan a photo, or type items in. Set quantities and expiry dates in seconds.' },
  { icon: Sparkles, title: 'Get matched recipes', text: 'See what you can cook now, prioritising ingredients that expire soon.' },
  { icon: CalendarDays, title: 'Plan within budget', text: 'Generate a weekly plan and a grocery list for only the missing items.' },
  { icon: Leaf, title: 'Cook and save', text: 'Cooking deducts ingredients automatically, so your inventory stays accurate.' },
]

const TESTIMONIALS = [
  { name: 'Ayesha K.', role: 'Graduate student', text: 'I used to throw out half a bag of spinach every week. Now the dashboard tells me to cook it first.' },
  { name: 'Daniel R.', role: 'Parent of three', text: 'The weekly plan keeps us under budget, and the grocery list only has what we are actually missing.' },
  { name: 'Mei L.', role: 'Home cook', text: 'I like that it explains why it suggests a recipe. It feels like a planner, not a black box.' },
]

const FAQ = [
  { q: 'Do I need an AI API key to use AI Chef Mate?', a: 'No. Inventory, recipes, recommendations, meal planning, grocery lists, expiry alerts, nutrition and analytics all work without one. Photo recognition, AI recipe generation and the chat assistant need the server administrator to configure an AI provider. When it is not configured the app says so clearly and offers manual alternatives.' },
  { q: 'Are the grocery prices live?', a: 'No. Costs are estimates calculated from an editable reference price database. You can set your own prices for any ingredient so estimates match your local shop.' },
  { q: 'How does it decide which recipes to recommend?', a: 'A transparent scoring engine weighs how much of the recipe you already have, ingredients close to expiry, the estimated cost, your diet, allergies, disliked ingredients, cooking time and cuisines you like. Each suggestion shows the reasons behind it.' },
  { q: 'Is the nutrition information medical advice?', a: 'No. Nutrition values are estimates from a reference database and are for general information only. AI Chef Mate is not a medical diagnosis or treatment tool. Speak to a qualified professional for dietary advice.' },
  { q: 'How accurate is ingredient recognition?', a: 'Recognition can misidentify items, so every detection is shown for review first. You can correct names, quantities and expiry dates, or remove items, before anything is saved.' },
  { q: 'Is my data private?', a: 'Your inventory, plans and history are tied to your account and only visible to you. Passwords are hashed and API keys stay on the server.' },
]

const fadeIn = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-80px' }, transition: { duration: 0.55, ease: 'easeOut' } }

function SectionHeading({ eyebrow, title, text, center = true }) {
  return (
    <motion.div {...fadeIn} className={cx('max-w-2xl', center && 'mx-auto text-center')}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">{eyebrow}</p>
      <h2 className="mt-3 font-display text-3xl leading-tight text-ink sm:text-4xl">{title}</h2>
      {text && <p className="mt-4 text-base text-muted sm:text-lg">{text}</p>}
    </motion.div>
  )
}

function TopNav() {
  const { isAuthed } = useAuth()
  const { isDark, toggle } = useTheme()
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return (
    <header className={cx('fixed inset-x-0 top-0 z-40 transition-all duration-300', scrolled ? 'border-b border-line bg-bg/85 backdrop-blur-md' : 'bg-transparent')}>
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-5 sm:px-8">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Sections">
          {NAV_LINKS.map((l) => <a key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm font-medium text-ink-2 hover:text-brand">{l.label}</a>)}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <button onClick={toggle} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'} className="grid size-10 place-items-center rounded-xl text-ink-2 hover:bg-surface-2">
            {isDark ? <Sun className="size-[19px]" /> : <Moon className="size-[19px]" />}
          </button>
          {isAuthed ? (
            <Link to="/app" className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-medium text-brand-ink shadow-sm hover:bg-brand-hover">Go to dashboard<ArrowRight className="size-4" /></Link>
          ) : (
            <>
              <Link to="/login" className="hidden h-10 items-center rounded-xl px-4 text-sm font-medium text-ink hover:bg-surface-2 sm:inline-flex">Log in</Link>
              <Link to="/register" className="inline-flex h-10 items-center rounded-xl bg-brand px-4 text-sm font-medium text-brand-ink shadow-sm hover:bg-brand-hover">Get started</Link>
            </>
          )}
          <button onClick={() => setOpen(!open)} className="grid size-10 place-items-center rounded-xl text-ink-2 hover:bg-surface-2 lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-b border-line bg-bg lg:hidden">
            <div className="space-y-1 px-5 py-3">
              {NAV_LINKS.map((l) => <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 text-sm font-medium text-ink-2 hover:bg-surface-2">{l.label}</a>)}
              {!isAuthed && <Link to="/login" className="block rounded-lg px-3 py-2.5 text-sm font-medium text-ink-2 hover:bg-surface-2">Log in</Link>}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  )
}

function Hero() {
  const { scrollY } = useScroll()
  const y = useTransform(scrollY, [0, 600], [0, 60])
  return (
    <section className="relative overflow-hidden pt-28 pb-16 sm:pt-36 lg:pb-24">
      <div className="pointer-events-none absolute -right-40 -top-40 size-[520px] rounded-full bg-forest-200/40 blur-3xl dark:bg-forest-800/30" />
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <motion.span initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-2 shadow-sm">
            <Leaf className="size-3.5 text-brand" />Smart kitchen · meal planning · less food waste
          </motion.span>
          <motion.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08, duration: 0.6 }} className="mt-5 font-display text-[40px] leading-[1.05] text-ink sm:text-6xl">
            Cook what you have.<br /><span className="text-brand">Waste less.</span> Spend smarter.
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.16, duration: 0.6 }} className="mt-5 max-w-xl text-lg text-muted">
            AI Chef Mate keeps track of your kitchen, recommends recipes that use ingredients before they expire, and plans meals around your budget, diet and goals.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.24, duration: 0.6 }} className="mt-8 flex flex-wrap gap-3">
            <Link to="/register" className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-6 font-medium text-brand-ink shadow-sm transition hover:bg-brand-hover">Start for free<ArrowRight className="size-4" /></Link>
            <a href="#how" className="inline-flex h-12 items-center rounded-xl border border-line-strong bg-surface px-6 font-medium text-ink hover:bg-surface-2">See how it works</a>
          </motion.div>
          <motion.ul initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-2">
            {['Works without an AI key', 'Diet & allergy aware', 'Transparent estimates'].map((t) => <li key={t} className="inline-flex items-center gap-1.5"><CircleCheck className="size-4 text-brand" />{t}</li>)}
          </motion.ul>
        </div>
        <motion.div style={{ y }} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7 }} className="relative">
          <SmartImage src={IMG.hero} alt="A fresh, colourful salad bowl" className="aspect-[4/5] w-full rounded-[32px] shadow-[var(--shadow-lift)] sm:aspect-[5/5]" />
          <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 }} className="absolute -left-4 top-10 w-60 rounded-2xl border border-line bg-surface/95 p-4 shadow-[var(--shadow-lift)] backdrop-blur sm:-left-10">
            <p className="text-xs font-semibold text-muted">Use soon</p>
            {[['Spinach', '1 day left'], ['Greek yogurt', '2 days left']].map(([n, d]) => (
              <div key={n} className="mt-2 flex items-center justify-between text-sm"><span className="font-medium text-ink">{n}</span><span className="inline-flex items-center gap-1 text-xs font-medium text-warning"><Clock className="size-3" />{d}</span></div>
            ))}
          </motion.div>
          <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.65 }} className="absolute -right-3 bottom-10 w-64 rounded-2xl border border-line bg-surface/95 p-4 shadow-[var(--shadow-lift)] backdrop-blur sm:-right-8">
            <div className="flex items-center gap-3">
              <SmartImage src={IMG.toast} alt="" className="size-12 rounded-xl" />
              <div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">Spinach & feta omelette</p><p className="text-xs text-brand">Uses 2 expiring items</p></div>
            </div>
          </motion.div>
          <p className="mt-3 text-center text-[11px] text-muted">Illustration of the app's interface</p>
        </motion.div>
      </div>
    </section>
  )
}

function Features() {
  return (
    <section id="features" className="scroll-mt-20 py-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading eyebrow="Everything in one kitchen" title="Built around the food you already own" text="Nine connected modules share one inventory, so every recommendation, plan and alert is based on what is really in your kitchen." />
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <motion.div key={f.title} {...fadeIn} transition={{ ...fadeIn.transition, delay: (i % 3) * 0.08 }} className="card group p-6 transition-all hover:-translate-y-1 hover:shadow-[var(--shadow-lift)]">
              <span className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand transition group-hover:bg-brand group-hover:text-brand-ink"><f.icon className="size-5" /></span>
              <h3 className="mt-4 font-sans text-[17px] font-semibold text-ink">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{f.text}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 bg-surface py-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading eyebrow="How it works" title="From groceries to dinner in four steps" />
        <div className="relative mt-14 grid gap-8 md:grid-cols-4">
          <div className="absolute left-0 right-0 top-6 hidden h-px bg-line md:block" />
          {STEPS.map((s, i) => (
            <motion.div key={s.title} {...fadeIn} transition={{ ...fadeIn.transition, delay: i * 0.1 }} className="relative text-center">
              <span className="relative mx-auto grid size-12 place-items-center rounded-2xl bg-brand text-brand-ink shadow-sm"><s.icon className="size-5" /></span>
              <p className="mt-4 text-xs font-semibold text-muted">Step {i + 1}</p>
              <h3 className="mt-1 font-sans text-base font-semibold text-ink">{s.title}</h3>
              <p className="mx-auto mt-2 max-w-[240px] text-sm text-muted">{s.text}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}

function RecognitionPreview() {
  const rows = [['Tomatoes', 'Vegetables', '6 pc', 'High'], ['Red onion', 'Vegetables', '2 pc', 'High'], ['Cheddar cheese', 'Dairy', '200 g', 'Medium'], ['Bell pepper', 'Vegetables', '1 pc', 'Review']]
  return (
    <section className="py-20">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-2">
        <motion.div {...fadeIn} className="relative order-2 lg:order-1">
          <SmartImage src={IMG.produce} alt="Fresh vegetables on a table" className="aspect-[4/3] w-full rounded-[28px]" />
          <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-line bg-surface/95 p-4 shadow-[var(--shadow-lift)] backdrop-blur sm:inset-x-8">
            <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold text-ink">Review detected items</p><span className="text-[11px] text-muted">Example preview</span></div>
            <div className="divide-y divide-line/70 text-sm">
              {rows.map(([n, c, q, conf]) => (
                <div key={n} className="flex items-center gap-3 py-1.5">
                  <CircleCheck className={cx('size-4', conf === 'Review' ? 'text-warning' : 'text-brand')} />
                  <span className="flex-1 font-medium text-ink">{n}</span>
                  <span className="hidden text-xs text-muted sm:inline">{c}</span>
                  <span className="w-14 text-right tabular-nums text-ink-2">{q}</span>
                  <span className={cx('w-16 text-right text-xs font-medium', conf === 'Review' ? 'text-warning' : 'text-muted')}>{conf}</span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
        <div className="order-1 lg:order-2">
          <SectionHeading center={false} eyebrow="Ingredient recognition" title="Scan your shopping, then confirm what goes in" text="Upload a photo and the vision model suggests ingredients, quantities and expiry dates. Nothing is saved until you have reviewed and corrected it." />
          <motion.ul {...fadeIn} className="mt-6 space-y-3 text-sm text-ink-2">
            {['Edit names, quantities, units and expiry dates before saving', 'Matched to the ingredient database for nutrition and prices', 'Clear message when recognition is not configured, with manual entry instead'].map((t) => <li key={t} className="flex gap-2.5"><CircleCheck className="mt-0.5 size-4 shrink-0 text-brand" />{t}</li>)}
          </motion.ul>
        </div>
      </div>
    </section>
  )
}

function PlanningPreview() {
  const days = [
    { d: 'Mon', meals: [['Overnight oats', IMG.oats, 1.2], ['Tomato pasta', IMG.pasta, 2.4]] },
    { d: 'Tue', meals: [['Pancakes', IMG.pancakes, 1.1], ['Grain bowl', IMG.bowl, 3.1]] },
    { d: 'Wed', meals: [['Avocado toast', IMG.toast, 1.6], ['Veggie salad', IMG.hero, 2.2]] },
  ]
  return (
    <section id="planning" className="scroll-mt-20 bg-surface py-20">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-2">
        <div>
          <SectionHeading center={false} eyebrow="Budget meal planner" title="A week of meals that fits your budget" text="Set a daily or weekly budget and the planner builds a menu that reuses what you have, respects your diet and keeps the estimated total under your limit." />
          <motion.div {...fadeIn} className="mt-6 grid grid-cols-2 gap-3 text-sm">
            {[[Wallet, 'Per-meal cost estimates'], [CalendarDays, 'Daily or weekly plans'], [ShoppingCart, 'Grocery list in one click'], [Sparkles, 'Replace any meal instantly']].map(([I, t]) => (
              <div key={t} className="flex items-center gap-2.5 rounded-xl border border-line bg-bg px-3 py-2.5 text-ink-2"><I className="size-4 text-brand" />{t}</div>
            ))}
          </motion.div>
        </div>
        <motion.div {...fadeIn} className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <div><p className="font-semibold text-ink">This week</p><p className="text-xs text-muted">Example plan · estimated costs</p></div>
            <div className="text-right"><p className="font-display text-2xl text-ink tabular-nums">$11.60</p><p className="text-xs text-muted">of $40.00 budget</p></div>
          </div>
          <div className="mb-5 h-2 overflow-hidden rounded-full bg-surface-3"><motion.div className="h-full rounded-full bg-brand" initial={{ width: 0 }} whileInView={{ width: '29%' }} viewport={{ once: true }} transition={{ duration: 1 }} /></div>
          <div className="space-y-4">
            {days.map((day) => (
              <div key={day.d} className="flex gap-3">
                <span className="w-10 pt-3 text-xs font-semibold text-muted">{day.d}</span>
                <div className="grid flex-1 grid-cols-2 gap-3">
                  {day.meals.map(([n, src, c]) => (
                    <div key={n} className="flex items-center gap-2.5 rounded-xl border border-line p-2">
                      <SmartImage src={src} alt="" className="size-10 rounded-lg" />
                      <div className="min-w-0"><p className="truncate text-sm font-medium text-ink">{n}</p><p className="text-xs text-muted tabular-nums">~${c.toFixed(2)}</p></div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  )
}

function WastePreview() {
  return (
    <section id="waste" className="scroll-mt-20 py-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading eyebrow="Food waste reduction" title="Catch ingredients before they go to waste" text="Expiry alerts, expiring-first recipes and a clear record of what you rescued and what you threw away." />
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          <motion.div {...fadeIn} className="card p-6">
            <span className="grid size-10 place-items-center rounded-xl bg-warning-soft text-warning"><AlertTriangle className="size-5" /></span>
            <h3 className="mt-4 font-sans font-semibold text-ink">Early expiry alerts</h3>
            <p className="mt-2 text-sm text-muted">You choose how many days ahead to be warned. Alerts link straight to recipes that use the item.</p>
          </motion.div>
          <motion.div {...fadeIn} transition={{ ...fadeIn.transition, delay: 0.08 }} className="card p-6">
            <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand"><Sparkles className="size-5" /></span>
            <h3 className="mt-4 font-sans font-semibold text-ink">Expiring-first recipes</h3>
            <p className="mt-2 text-sm text-muted">The recommendation engine gives extra weight to ingredients close to their date.</p>
          </motion.div>
          <motion.div {...fadeIn} transition={{ ...fadeIn.transition, delay: 0.16 }} className="card p-6">
            <span className="grid size-10 place-items-center rounded-xl bg-info-soft text-info"><BarChart3 className="size-5" /></span>
            <h3 className="mt-4 font-sans font-semibold text-ink">Honest waste tracking</h3>
            <p className="mt-2 text-sm text-muted">Every discarded or expired item is recorded with its estimated value, so trends reflect your real habits.</p>
          </motion.div>
        </div>
      </div>
    </section>
  )
}

function Testimonials() {
  return (
    <section className="bg-surface py-20">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading eyebrow="Sample testimonials (illustrative)" title="How people could use AI Chef Mate" />
        <p className="mx-auto mt-3 max-w-xl text-center text-xs text-muted">These quotes are illustrative examples written for this demo. They are not reviews from real customers.</p>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {TESTIMONIALS.map((t, i) => (
            <motion.figure key={t.name} {...fadeIn} transition={{ ...fadeIn.transition, delay: i * 0.08 }} className="card relative p-6">
              <span className="absolute right-4 top-4 rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">Sample</span>
              <Quote className="size-6 text-brand/50" />
              <div className="mt-3 flex gap-0.5 text-warm" aria-hidden>{Array.from({ length: 5 }, (_, k) => <Star key={k} className="size-3.5 fill-current" />)}</div>
              <blockquote className="mt-3 text-[15px] leading-relaxed text-ink-2">"{t.text}"</blockquote>
              <figcaption className="mt-5 text-sm"><span className="font-semibold text-ink">{t.name}</span> <span className="text-muted">· {t.role} (fictional)</span></figcaption>
            </motion.figure>
          ))}
        </div>
      </div>
    </section>
  )
}

function Faq() {
  const [open, setOpen] = useState(0)
  return (
    <section id="faq" className="scroll-mt-20 py-20">
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <SectionHeading eyebrow="FAQ" title="Questions, answered" />
        <div className="mt-10 space-y-3">
          {FAQ.map((f, i) => {
            const isOpen = open === i
            return (
              <motion.div key={f.q} {...fadeIn} className="card overflow-hidden">
                <button onClick={() => setOpen(isOpen ? -1 : i)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left">
                  <span className="font-medium text-ink">{f.q}</span>
                  <ChevronDown className={cx('size-5 shrink-0 text-muted transition-transform', isOpen && 'rotate-180')} />
                </button>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }}>
                      <p className="px-5 pb-5 text-sm leading-relaxed text-muted">{f.a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function Cta() {
  const { isAuthed } = useAuth()
  return (
    <section className="px-5 pb-20 sm:px-8">
      <motion.div {...fadeIn} className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-forest-800 px-6 py-14 text-center text-white sm:px-12">
        <SmartImage src={IMG.bowl} alt="" className="absolute inset-0 size-full opacity-20" />
        <div className="relative">
          <h2 className="font-display text-3xl sm:text-4xl">Your kitchen, organised in minutes</h2>
          <p className="mx-auto mt-3 max-w-xl text-white/80">Create a free account, add a few ingredients and get your first recommendations straight away.</p>
          <Link to={isAuthed ? '/app' : '/register'} className="mt-8 inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 font-medium text-forest-800 shadow-sm transition hover:bg-cream-100">
            {isAuthed ? 'Open my dashboard' : 'Create free account'}<ArrowRight className="size-4" />
          </Link>
        </div>
      </motion.div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 md:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-3 max-w-sm text-sm text-muted">An AI-powered smart kitchen, personalised meal planning and food waste reduction platform.</p>
          <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-muted"><ShieldCheck className="size-3.5" />Nutrition values are estimates and not medical advice.</p>
        </div>
        <div>
          <p className="text-sm font-semibold text-ink">Product</p>
          <ul className="mt-3 space-y-2 text-sm text-muted">{NAV_LINKS.map((l) => <li key={l.href}><a href={l.href} className="hover:text-brand">{l.label}</a></li>)}</ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-ink">Account</p>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li><Link to="/login" className="hover:text-brand">Log in</Link></li>
            <li><Link to="/register" className="hover:text-brand">Create account</Link></li>
            <li><Link to="/forgot-password" className="hover:text-brand">Reset password</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line py-5 text-center text-xs text-muted">© {new Date().getFullYear()} AI Chef Mate · Final year project. Food photography from Unsplash.</div>
    </footer>
  )
}

export default function Landing() {
  return (
    <div className="min-h-screen bg-bg">
      <TopNav />
      <main>
        <Hero />
        <Features />
        <HowItWorks />
        <RecognitionPreview />
        <PlanningPreview />
        <WastePreview />
        <Testimonials />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </div>
  )
}
