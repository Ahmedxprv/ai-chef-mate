import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import ReactMarkdown from 'react-markdown'
import { MessageCircleHeart, X, Send, Plus, Maximize2, Sparkles, KeyRound, RefreshCw } from 'lucide-react'
import { get, post, apiError } from '../services/api'
import { useAuth } from '../context/AuthContext'
import { Spinner, cx } from './ui'
import { useSpeechInput, useAutoRead, speak, stopSpeaking, speechInputSupported } from '../hooks/useVoice'
import { MicButton, VoiceLangToggle, AutoReadToggle, SpeakButton } from './VoiceControls'

const STORE = 'acm-chat-widget'
const POS_STORE = 'acm-chat-pos'
const BTN = 56 // launcher size (px)
const EDGE = 12 // min gap from the screen edge
const DRAG_THRESHOLD = 5 // px of movement before a press counts as a drag

const clamp = (v, min, max) => Math.min(Math.max(v, min), Math.max(min, max))
const viewport = () => ({ w: window.innerWidth, h: window.innerHeight })

/** Where the launcher sits when the user has never moved it: bottom-left, beside the sidebar. */
function defaultPos(sidebarCollapsed) {
  const { w, h } = viewport()
  const lg = w >= 1024
  return { x: lg ? (sidebarCollapsed ? 100 : 280) : 16, y: h - BTN - (lg ? 24 : 96) }
}

function clampPos({ x, y }) {
  const { w, h } = viewport()
  return { x: clamp(x, EDGE, w - BTN - EDGE), y: clamp(y, EDGE, h - BTN - EDGE) }
}

function loadPos() {
  try {
    const p = JSON.parse(localStorage.getItem(POS_STORE))
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null
  } catch { return null }
}

/** Friendly label of the current screen - sent to the assistant so answers fit the page. */
const PAGES = [
  ['/app/recipes/from-photo', 'Dish to recipe'], ['/app/recipes/generate', 'AI recipe generator'], ['/app/recipes/', 'Recipe detail'],
  ['/app/recipes', 'Recipes'], ['/app/inventory', 'Inventory'], ['/app/scan', 'Scan ingredients'], ['/app/waste', 'Expiry & waste'],
  ['/app/planner', 'Meal planner'], ['/app/grocery', 'Grocery list'], ['/app/nutrition', 'Nutrition'], ['/app/analytics', 'Analytics'],
  ['/app/notifications', 'Notifications'], ['/app/settings', 'Settings'], ['/app/welcome', 'Onboarding'], ['/app', 'Dashboard'],
]
const pageOf = (path) => (PAGES.find(([p]) => path.startsWith(p)) || [null, 'Dashboard'])[1]

/** Quick prompts that make sense for the page the user is on. */
const PAGE_PROMPTS = {
  Dashboard: ['What should I cook today?', 'Summarise my kitchen for this week'],
  Inventory: ['What is about to expire and how can I use it?', 'How should I store fresh herbs?'],
  'Expiry & waste': ['Give me a recipe that rescues my expiring items', 'Tips to waste less food this week'],
  Recipes: ['Suggest a quick dinner with what I have', 'What can I make without buying anything?'],
  'Recipe detail': ['What can I substitute in this kind of recipe?', 'How do I make this healthier?'],
  'Meal planner': ['How can I make my plan cheaper?', 'Suggest a high-protein swap for dinner'],
  'Grocery list': ['What else is worth buying for this week?', 'How do I keep vegetables fresh longer?'],
  Nutrition: ['How can I get more protein on my budget?', 'Ideas for a lighter dinner'],
  Analytics: ['Where am I wasting the most money?', 'How can I spend less on groceries?'],
}

function load() {
  try { return JSON.parse(sessionStorage.getItem(STORE)) || {} } catch { return {} }
}

export default function ChatWidget({ sidebarCollapsed }) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const page = pageOf(pathname)
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState(null) // null = not loaded yet
  const [messages, setMessages] = useState(() => load().messages || [])
  const [conversationId, setConversationId] = useState(() => load().conversationId || null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const [autoRead] = useAutoRead()
  const autoReadRef = useRef(autoRead)
  useEffect(() => { autoReadRef.current = autoRead }, [autoRead])

  // --- draggable launcher ---------------------------------------------------
  const [custom, setCustom] = useState(loadPos) // null = follow the default spot
  const [, setTick] = useState(0) // re-render on window resize
  const [dragging, setDragging] = useState(false)
  const drag = useRef(null)
  const pos = clampPos(custom || defaultPos(sidebarCollapsed))

  useEffect(() => {
    const onResize = () => setTick((t) => t + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const onPointerDown = (e) => {
    if (e.button !== 0) return
    drag.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    if (!d.moved) { d.moved = true; setDragging(true) }
    d.last = clampPos({ x: d.ox + dx, y: d.oy + dy })
    setCustom(d.last)
  }
  const onPointerUp = (e) => {
    const d = drag.current
    drag.current = null
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (!d) return
    if (d.moved) {
      setDragging(false)
      if (d.last) localStorage.setItem(POS_STORE, JSON.stringify(d.last))
    } else {
      setOpen((o) => !o)
    }
  }
  const resetPos = () => { localStorage.removeItem(POS_STORE); setCustom(null) }
  // Arrow keys move the launcher too (Shift = bigger steps), for keyboard users.
  const onKeyDown = (e) => {
    const step = e.shiftKey ? 48 : 16
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (!moves[e.key]) return
    e.preventDefault()
    const next = clampPos({ x: pos.x + moves[e.key][0], y: pos.y + moves[e.key][1] })
    setCustom(next); localStorage.setItem(POS_STORE, JSON.stringify(next))
  }

  // Keep the chat across page changes and reloads (per browser tab).
  useEffect(() => { sessionStorage.setItem(STORE, JSON.stringify({ messages: messages.slice(-40), conversationId })) }, [messages, conversationId])

  useEffect(() => {
    if (!open || status) return
    get('/assistant/status').then(({ data }) => setStatus(data)).catch(() => setStatus({ configured: false }))
  }, [open, status])

  // Closing the chat (button, Escape or launcher) also stops any reading aloud.
  const wasOpen = useRef(false)
  useEffect(() => { if (open) wasOpen.current = true; else if (wasOpen.current) stopSpeaking() }, [open])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => inputRef.current?.focus(), 150)
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => { clearTimeout(t); document.removeEventListener('keydown', onKey) }
  }, [open])

  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }) }, [messages, sending, open])

  const send = useCallback(async (raw, { spoken = false } = {}) => {
    const content = String(raw ?? text).trim()
    if (!content || sending) return
    setText(''); setError(null)
    setMessages((xs) => [...xs, { role: 'user', content }])
    setSending(true)
    try {
      const { data } = await post('/assistant/messages', { message: content, page, ...(conversationId ? { conversationId } : {}) })
      setConversationId(data.conversationId)
      const id = `w-${Date.now()}`
      setMessages((xs) => [...xs, { id, role: 'assistant', content: data.reply.content }])
      // A spoken question always gets a spoken answer; typed ones only when auto-read is on.
      if (autoReadRef.current || spoken) speak(data.reply.content, id).then((msg) => msg && setError({ message: msg }))
    } catch (err) {
      const e = apiError(err)
      if (e.code === 'AI_NOT_CONFIGURED') setStatus({ configured: false })
      // Conversation ids from another account/session would 404 - start fresh next time.
      if (e.status === 404) setConversationId(null)
      setError({ message: e.message, retry: content })
    } finally {
      setSending(false)
    }
  }, [text, sending, page, conversationId])

  const retry = () => {
    if (!error?.retry) return
    const c = error.retry
    setMessages((xs) => (xs[xs.length - 1]?.role === 'user' && xs[xs.length - 1].content === c ? xs.slice(0, -1) : xs))
    send(c)
  }

  const newChat = () => { stopSpeaking(); setMessages([]); setConversationId(null); setError(null); inputRef.current?.focus() }

  // Voice input: words appear in the box while you speak, then the message is sent.
  const voice = useSpeechInput({
    onInterim: (t) => setText(t),
    onFinal: (t) => send(t, { spoken: true }),
    onError: (message) => setError({ message }),
  })
  const { stop: stopListening } = voice
  useEffect(() => { if (!open) stopListening() }, [open, stopListening])
  const close = () => setOpen(false)

  if (pathname.startsWith('/app/assistant')) return null

  const prompts = [...(PAGE_PROMPTS[page] || []), ...(status?.suggestions || [])].filter((v, i, a) => a.indexOf(v) === i).slice(0, 4)
  const firstName = (user?.name || '').split(' ')[0]

  // Open the panel on whichever side of the launcher has room.
  const { w: vw, h: vh } = viewport()
  const panelW = Math.min(vw - 2 * EDGE, 400)
  const above = pos.y + BTN / 2 > vh / 2
  const room = above ? pos.y - 16 - EDGE : vh - (pos.y + BTN + 16) - EDGE
  const panelH = Math.max(260, Math.min(600, vh * 0.72, room))
  const panelLeft = clamp(pos.x + BTN / 2 < vw / 2 ? pos.x : pos.x + BTN - panelW, EDGE, vw - panelW - EDGE)
  const panelStyle = {
    left: panelLeft - pos.x, width: panelW, height: panelH,
    ...(above ? { bottom: BTN + 16 } : { top: BTN + 16 }),
    transformOrigin: `${pos.x + BTN / 2 - panelLeft}px ${above ? '100%' : '0%'}`,
  }
  const tipRight = pos.x + BTN / 2 < vw / 2

  return (
    <div
      style={{ left: pos.x, top: pos.y, width: BTN, height: BTN }}
      className={cx('fixed z-40', !dragging && !custom && 'transition-[left,top] duration-300')}>
      <AnimatePresence>
        {open && (
          <motion.section
            role="dialog" aria-label="AI Chef chat"
            initial={{ opacity: 0, y: above ? 16 : -16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: above ? 16 : -16, scale: 0.96 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            style={panelStyle}
            className="absolute flex flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-[var(--shadow-lift)]">
            {/* header */}
            <header className="flex items-center gap-3 bg-gradient-to-r from-forest-800 to-forest-600 px-4 py-3 text-white">
              <span className="grid size-9 place-items-center rounded-xl bg-white/15"><Sparkles className="size-[18px]" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-tight">AI Chef</p>
                <p className="truncate text-[11px] text-white/75">{status?.configured === false ? 'Not configured' : `Knows your kitchen · on ${page}`}</p>
              </div>
              {speechInputSupported && status?.configured !== false && <VoiceLangToggle className="text-white/80 hover:bg-white/15 hover:text-white" />}
              {status?.configured !== false && <AutoReadToggle className="text-white/80 hover:bg-white/15 hover:text-white" />}
              <button onClick={newChat} title="New chat" aria-label="New chat" className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"><Plus className="size-[18px]" /></button>
              <Link to="/app/assistant" onClick={() => setOpen(false)} title="Open full assistant" aria-label="Open full assistant" className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"><Maximize2 className="size-4" /></Link>
              <button onClick={close} title="Close" aria-label="Close chat" className="rounded-lg p-1.5 text-white/80 hover:bg-white/15 hover:text-white"><X className="size-[18px]" /></button>
            </header>

            {/* body */}
            <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto scrollbar-thin bg-bg/60 px-4 py-4">
              {status === null ? (
                <div className="grid h-full place-items-center"><Spinner /></div>
              ) : status.configured === false ? (
                <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                  <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-warning-soft text-warning"><KeyRound className="size-6" /></span>
                  <p className="font-semibold text-ink">AI chat isn't configured</p>
                  <p className="mt-1 text-xs text-muted">Add GEMINI_API_KEY (free) or ANTHROPIC_API_KEY to the server's .env file. Recipe suggestions and meal planning still work without it.</p>
                  <Link to="/app/recipes" onClick={() => setOpen(false)} className="mt-4 rounded-xl bg-brand px-3 py-2 text-xs font-medium text-brand-ink">Browse recipe suggestions</Link>
                </div>
              ) : messages.length === 0 ? (
                <div className="pt-2">
                  <div className="rounded-2xl rounded-tl-md bg-surface px-3.5 py-3 text-sm text-ink-2 shadow-sm">
                    Hi{firstName ? ` ${firstName}` : ''}! 👋 I can see your kitchen, expiry dates, budget and meal plan. Ask me what to cook, how to use up ingredients, substitutions, storage tips - in English or Roman Urdu.
                  </div>
                  <p className="mb-2 mt-4 text-[11px] font-medium uppercase tracking-wider text-muted">Try asking</p>
                  <div className="flex flex-col gap-1.5">
                    {prompts.map((p) => (
                      <button key={p} onClick={() => send(p)} className="rounded-xl border border-line bg-surface px-3 py-2 text-left text-xs text-ink-2 transition-colors hover:border-brand hover:text-brand">{p}</button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m, i) => (
                  <div key={i} className={cx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                    <div className={cx('max-w-[86%] rounded-2xl px-3.5 py-2.5 text-sm', m.role === 'user' ? 'rounded-br-md bg-brand text-brand-ink' : 'prose-chat rounded-bl-md bg-surface text-ink-2 shadow-sm')}>
                      {m.role === 'user' ? <p className="whitespace-pre-wrap">{m.content}</p> : <><ReactMarkdown>{m.content}</ReactMarkdown><SpeakButton id={m.id || `w-i${i}`} text={m.content} /></>}
                    </div>
                  </div>
                ))
              )}
              {sending && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-surface px-4 py-3 shadow-sm" aria-label="AI Chef is typing">
                    {[0, 1, 2].map((d) => <motion.span key={d} className="size-1.5 rounded-full bg-muted" animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }} transition={{ duration: 0.9, repeat: Infinity, delay: d * 0.15 }} />)}
                  </div>
                </div>
              )}
              {error && (
                <div className="rounded-2xl border border-critical/25 bg-critical-soft px-3.5 py-2.5 text-xs text-critical">
                  {error.message}
                  {error.retry && <button onClick={retry} className="ml-2 inline-flex items-center gap-1 font-semibold underline"><RefreshCw className="size-3" />Retry</button>}
                </div>
              )}
            </div>

            {/* input */}
            {status?.configured !== false && (
              <form onSubmit={(e) => { e.preventDefault(); send() }} className="flex items-end gap-2 border-t border-line bg-surface p-3">
                {voice.supported && <MicButton listening={voice.listening} onClick={voice.toggle} disabled={sending || status === null} />}
                <textarea ref={inputRef} rows={1} value={text} maxLength={2000} placeholder={voice.listening ? 'Listening… speak now' : 'Ask AI Chef anything...'}
                  readOnly={voice.listening}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
                  className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/10" />
                <button type="submit" disabled={!text.trim() || sending || status === null} aria-label="Send message"
                  className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-brand-ink transition hover:bg-brand-hover disabled:opacity-45">
                  {sending ? <Spinner className="size-4 text-brand-ink" /> : <Send className="size-4" />}
                </button>
              </form>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* launcher */}
      <motion.button
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown} onDoubleClick={resetPos}
        onClick={(e) => { if (e.detail === 0) setOpen((o) => !o) /* keyboard Enter/Space */ }}
        aria-expanded={open} aria-label={open ? 'Close AI chat' : 'Open AI chat'}
        title="Click to chat · drag to move · double-click to reset"
        whileHover={dragging ? undefined : { scale: 1.06 }} animate={{ scale: dragging ? 1.12 : 1 }}
        className={cx('group relative flex size-14 touch-none select-none items-center justify-center rounded-full bg-gradient-to-br from-forest-600 to-forest-800 text-white shadow-[var(--shadow-lift)] ring-4 ring-bg',
          dragging ? 'cursor-grabbing' : 'cursor-grab')}>
        <AnimatePresence mode="wait" initial={false}>
          {open
            ? <motion.span key="x" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }}><X className="size-6" /></motion.span>
            : <motion.span key="c" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: -90, opacity: 0 }}><MessageCircleHeart className="size-6" /></motion.span>}
        </AnimatePresence>
        {!open && messages.length === 0 && <span className="absolute -right-0.5 -top-0.5 size-3.5 rounded-full border-2 border-bg bg-warm" aria-hidden />}
        {!open && !dragging && (
          <span className={cx('pointer-events-none absolute whitespace-nowrap', tipRight ? 'left-[64px]' : 'right-[64px]')} ><span className="block rounded-lg bg-ink px-2.5 py-1 text-xs font-medium text-bg opacity-0 shadow transition-opacity group-hover:opacity-100">Ask AI Chef</span></span>
        )}
      </motion.button>
    </div>
  )
}
