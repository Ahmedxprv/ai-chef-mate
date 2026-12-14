import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  X, ChevronLeft, ChevronRight, Timer, MessageCircleQuestion, Play, Pause, RotateCcw, Volume2, Mic, MicOff, Check, Sun, BellRing, Plus, ListChecks, PartyPopper, ChefHat,
} from 'lucide-react'
import { speak, stopSpeaking, useSpeaking, speechOutputSupported, SpeechRecognitionCtor } from '../../hooks/useVoice'
import { qty } from '../../utils/format'
import AskChef from './AskChef'
import { cx } from '../ui'

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const UNIT_SECONDS = { h: 3600, m: 60, s: 1 }
const DURATION_RE = /(\d+(?:\.\d+)?|½)(?:\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?))?\s*(?:(?:more|further|extra|additional|another)\s+)?(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi

/** Find cooking times in a step ("cook 6–8 minutes", "rest 1 hour") -> timer presets. Ranges use the upper value. */
function findDurations(text) {
  const out = []
  for (const m of String(text).matchAll(DURATION_RE)) {
    const n = Number(m[2] ?? (m[1] === '½' ? 0.5 : m[1]))
    const unit = m[3][0].toLowerCase()
    const seconds = Math.round(n * UNIT_SECONDS[unit])
    if (seconds >= 5 && seconds <= 6 * 3600 && !out.some((d) => d.seconds === seconds)) out.push({ seconds, label: m[0].trim() })
  }
  return out
}

const clock = (sec) => {
  const s = Math.max(0, Math.ceil(sec))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}
const shortDur = (sec) => (sec >= 3600 ? `${+(sec / 3600).toFixed(1)} hr` : sec >= 60 ? `${+(sec / 60).toFixed(1)} min` : `${sec} sec`)

/** Short kitchen-timer beep using Web Audio (created on a tap so browsers allow sound). */
function useBeeper() {
  const ctx = useRef(null)
  const unlock = useCallback(() => {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    if (!ctx.current) ctx.current = new AC()
    if (ctx.current.state === 'suspended') ctx.current.resume()
  }, [])
  const beep = useCallback(() => {
    const ac = ctx.current
    if (!ac) return
    ;[0, 0.25, 0.5].forEach((t) => {
      const o = ac.createOscillator(), g = ac.createGain()
      o.type = 'sine'; o.frequency.value = 880
      g.gain.setValueAtTime(0.0001, ac.currentTime + t)
      g.gain.exponentialRampToValueAtTime(0.35, ac.currentTime + t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.18)
      o.connect(g).connect(ac.destination)
      o.start(ac.currentTime + t); o.stop(ac.currentTime + t + 0.2)
    })
    navigator.vibrate?.([200, 100, 200])
  }, [])
  useEffect(() => () => { ctx.current?.close?.() }, [])
  return { unlock, beep }
}

/** Keep the screen awake while cooking (Screen Wake Lock API, where supported). */
function useWakeLock(active) {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator
  const [state, setState] = useState('off') // off | on
  useEffect(() => {
    if (!active || !supported) return
    let lock = null, cancelled = false
    const request = async () => {
      try {
        lock = await navigator.wakeLock.request('screen')
        if (cancelled) { lock.release(); return }
        setState('on')
        lock.addEventListener('release', () => !cancelled && setState('off'))
      } catch { setState('off') }
    }
    const onVisible = () => document.visibilityState === 'visible' && request()
    request()
    document.addEventListener('visibilitychange', onVisible)
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVisible); lock?.release().catch(() => {}) }
  }, [active, supported])
  return supported ? state : 'unsupported'
}

/**
 * Hands-free commands: "next", "back", "repeat", "start timer", "stop timer".
 * Also understands a few Roman Urdu words (agla, pichla, dobara).
 * "Chef, <question>" (or "hey chef ...") asks the AI about the current step.
 */
const ASK_RE = /^(?:hey |ok |okay )?(?:chef|shef|chief)[,.!?]?\s+(.{3,})$/
const COMMANDS = [
  ['next', /\b(next|agla|aage|forward|done)\b/],
  ['back', /\b(back|previous|pichla|peeche)\b/],
  ['repeat', /\b(repeat|again|dobara|read)\b/],
  ['timer', /\b(start|set)\b.*\btimer\b|\btimer\b.*\b(start|chalao|lagao)\b/],
  ['stop', /\b(stop|dismiss|band)\b/],
  ['exit', /\b(exit|close|finish cooking)\b/],
]
function useVoiceCommands(enabled, onCommand, isSpeaking) {
  const [listening, setListening] = useState(false)
  const [heard, setHeard] = useState('')
  const [error, setError] = useState('')
  const cb = useRef(onCommand)
  const speakingRef = useRef(isSpeaking)
  useEffect(() => { cb.current = onCommand; speakingRef.current = isSpeaking })

  useEffect(() => {
    if (!enabled || !SpeechRecognitionCtor) return
    let stopped = false
    let rec = null
    const start = () => {
      rec = new SpeechRecognitionCtor()
      rec.lang = 'en-US'
      rec.continuous = true
      rec.interimResults = false
      rec.onstart = () => { setListening(true); setError('') }
      rec.onresult = (e) => {
        const said = e.results[e.results.length - 1][0].transcript.toLowerCase().trim()
        if (speakingRef.current) return // ignore our own voice reading the step
        setHeard(said)
        const question = said.match(ASK_RE)
        if (question) return cb.current('ask', question[1])
        const hit = COMMANDS.find(([, re]) => re.test(said))
        if (hit) cb.current(hit[0])
      }
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { stopped = true; setError('Microphone permission was denied.') }
        else if (e.error === 'network') setError('Voice commands need an internet connection.')
      }
      // Browsers end recognition after a pause - restart while hands-free is on.
      rec.onend = () => { setListening(false); if (!stopped) setTimeout(() => !stopped && start(), 300) }
      try { rec.start() } catch { /* already started */ }
    }
    start()
    return () => { stopped = true; rec?.abort(); setListening(false) }
  }, [enabled])

  return { supported: !!SpeechRecognitionCtor, listening, heard, error }
}

/* ------------------------------------------------------------------ */
/* Cooking mode                                                         */
/* ------------------------------------------------------------------ */

/**
 * Full-screen, distraction-free cooking view: ingredient prep, one step at a time,
 * timers found in the steps, screen kept awake and optional hands-free voice control.
 */
export default function CookingMode({ recipe, servings, scale = 1, onClose, onFinish }) {
  const steps = useMemo(() => recipe.steps || [], [recipe.steps])
  const storeKey = `acm-cook-${recipe._id}`
  const saved = useMemo(() => { try { return JSON.parse(sessionStorage.getItem(storeKey)) || {} } catch { return {} } }, [storeKey])

  // -1 = prep (ingredients), 0..n-1 = steps, n = finished
  const [index, setIndex] = useState(() => Math.min(saved.index ?? -1, steps.length))
  const [prepped, setPrepped] = useState(() => saved.prepped || {})
  const [dir, setDir] = useState(1)
  const [readAloud, setReadAloud] = useState(false)
  const [handsFree, setHandsFree] = useState(false)
  const [timers, setTimers] = useState([]) // {id, label, total, endsAt, left, running, done}
  const [now, setNow] = useState(() => Date.now())
  const [custom, setCustom] = useState(5)
  const speakingId = useSpeaking()
  const { unlock, beep } = useBeeper()
  const wake = useWakeLock(true)
  const lastBeep = useRef(0)

  useEffect(() => { sessionStorage.setItem(storeKey, JSON.stringify({ index, prepped })) }, [storeKey, index, prepped])

  // Lock page scroll behind the overlay.
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev; stopSpeaking() }
  }, [])

  const scaled = useMemo(() => recipe.ingredients.map((ing) => ({ ...ing, amount: qty(Math.round(ing.quantity * scale * 100) / 100, ing.unit) })), [recipe.ingredients, scale])
  const isStep = index >= 0 && index < steps.length
  const stepText = isStep ? steps[index] : ''
  const durations = useMemo(() => findDurations(stepText), [stepText])
  // Ingredients mentioned in this step, with the scaled amount.
  const stepIngredients = useMemo(() => {
    const t = stepText.toLowerCase()
    return scaled.filter((ing) => {
      const name = ing.name.toLowerCase()
      return t.includes(name) || (name.endsWith('s') && t.includes(name.slice(0, -1))) || name.split(' ').some((w) => w.length > 3 && new RegExp(`\\b${w}`).test(t))
    })
  }, [stepText, scaled])

  /* ---- navigation ---- */
  const go = useCallback((to) => {
    setIndex((cur) => {
      const next = Math.max(-1, Math.min(steps.length, typeof to === 'function' ? to(cur) : to))
      setDir(next >= cur ? 1 : -1)
      return next
    })
  }, [steps.length])
  const next = useCallback(() => go((i) => i + 1), [go])
  const back = useCallback(() => go((i) => i - 1), [go])

  const readStep = useCallback((i = index) => {
    if (i >= 0 && i < steps.length) speak(`Step ${i + 1}. ${steps[i]}`, `cook-${i}`)
  }, [index, steps])

  // Read each new step aloud when that option is on.
  useEffect(() => { if (readAloud && isStep) readStep(index); else if (!isStep) stopSpeaking() }, [index]) // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- timers ---- */
  const addTimer = useCallback((seconds, label) => {
    unlock()
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    setTimers((ts) => [...ts, { id, label, total: seconds, endsAt: Date.now() + seconds * 1000, left: seconds, running: true, done: false }])
  }, [unlock])
  const toggleTimer = (id) => setTimers((ts) => ts.map((t) => {
    if (t.id !== id || t.done) return t
    return t.running ? { ...t, running: false, left: (t.endsAt - Date.now()) / 1000 } : { ...t, running: true, endsAt: Date.now() + t.left * 1000 }
  }))
  const resetTimer = (id) => setTimers((ts) => ts.map((t) => (t.id === id ? { ...t, running: false, done: false, left: t.total } : t)))
  const removeTimer = (id) => setTimers((ts) => ts.filter((t) => t.id !== id))
  const dismissDone = useCallback(() => setTimers((ts) => ts.filter((t) => !t.done)), [])

  // One ticker: updates the countdowns, marks finished timers and rings
  // (every 3 s for up to a minute, until dismissed).
  const timersRef = useRef(timers)
  useEffect(() => { timersRef.current = timers }, [timers])
  const hasActive = timers.some((t) => t.running || t.done)
  useEffect(() => {
    if (!hasActive) return
    const tick = () => {
      const t = Date.now()
      setNow(t)
      const finished = timersRef.current.filter((x) => x.running && x.endsAt <= t)
      if (finished.length) {
        const ids = new Set(finished.map((f) => f.id))
        setTimers((ts) => ts.map((x) => (ids.has(x.id) ? { ...x, running: false, done: true, left: 0, doneAt: t } : x)))
        if (speechOutputSupported) speak(`${finished.map((f) => f.label).join(' and ')} timer is done.`, 'timer')
      }
      const ringing = finished.length || timersRef.current.some((x) => x.done && t - x.doneAt < 60000)
      if (ringing && t - lastBeep.current > 3000) { lastBeep.current = t; beep() }
    }
    const iv = setInterval(tick, 250)
    return () => clearInterval(iv)
  }, [hasActive, beep])

  /* ---- exit ---- */
  const exit = useCallback(() => {
    if (timers.some((t) => t.running) && !window.confirm('A timer is still running. Leave cooking mode and stop it?')) return
    onClose()
  }, [timers, onClose])

  const finish = () => { sessionStorage.removeItem(storeKey); onClose(); onFinish?.() }

  /* ---- voice commands ---- */
  const [ask, setAsk] = useState(null) // null | { question?: string }
  const onCommand = useCallback((cmd, payload) => {
    if (cmd === 'ask') { stopSpeaking(); setAsk({ question: payload, at: Date.now() }) }
    else if (cmd === 'next') next()
    else if (cmd === 'back') back()
    else if (cmd === 'repeat') readStep()
    else if (cmd === 'timer') { if (durations[0]) addTimer(durations[0].seconds, `Step ${index + 1}`) }
    else if (cmd === 'stop') { stopSpeaking(); dismissDone() }
    else if (cmd === 'exit') exit()
  }, [next, back, readStep, durations, addTimer, index, dismissDone, exit])
  // Ask Chef has its own mic - pause hands-free listening while it is open.
  const voice = useVoiceCommands(handsFree && !ask, onCommand, !!speakingId)

  /* ---- keyboard & swipe ---- */
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea')) return
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next() }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); back() }
      else if (e.key === 'Escape') { if (ask) setAsk(null); else exit() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [next, back, exit, ask])
  const touch = useRef(null)
  const onTouchStart = (e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }
  const onTouchEnd = (e) => {
    if (!touch.current) return
    const dx = e.changedTouches[0].clientX - touch.current.x, dy = e.changedTouches[0].clientY - touch.current.y
    touch.current = null
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? next : back)()
  }

  const progress = steps.length ? Math.max(0, Math.min(index, steps.length)) / steps.length : 0
  const preppedCount = scaled.filter((_, i) => prepped[i]).length
  const ringingTimers = timers.filter((t) => t.done)

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Cooking mode: ${recipe.title}`}
      className="fixed inset-0 z-[55] flex flex-col bg-bg text-ink" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {/* top bar */}
      <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-3 sm:px-6">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><ChefHat className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-tight">{recipe.title}</p>
          <p className="text-xs text-muted">
            {servings} serving{servings > 1 ? 's' : ''} · {index < 0 ? 'Get ready' : index >= steps.length ? 'Finished' : `Step ${index + 1} of ${steps.length}`}
            {wake === 'on' && <span className="ml-2 inline-flex items-center gap-1 text-good"><Sun className="size-3" />Screen stays on</span>}
          </p>
        </div>
        {speechOutputSupported && (
          <button onClick={() => { if (readAloud) stopSpeaking(); else readStep(); setReadAloud(!readAloud) }} aria-pressed={readAloud}
            title={readAloud ? 'Reading steps aloud - click to stop' : 'Read steps aloud'}
            className={cx('flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition', readAloud ? 'bg-brand text-brand-ink' : 'bg-surface-2 text-ink-2 hover:bg-brand-soft hover:text-brand')}>
            <Volume2 className="size-4" /><span className="hidden sm:inline">Read aloud</span>
          </button>
        )}
        {voice.supported && (
          <button onClick={() => { unlock(); setHandsFree((h) => !h) }} aria-pressed={handsFree}
            title={'Hands-free: say "next", "back", "repeat", "start timer" or "stop"'}
            className={cx('flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition', handsFree ? 'bg-critical text-white' : 'bg-surface-2 text-ink-2 hover:bg-brand-soft hover:text-brand')}>
            {handsFree ? <Mic className="size-4" /> : <MicOff className="size-4" />}<span className="hidden sm:inline">Hands-free</span>
          </button>
        )}
        <button onClick={() => { stopSpeaking(); setAsk((a) => (a ? null : {})) }} aria-pressed={!!ask} title='Ask Chef about this step (hands-free: say "Chef, ...")'
          className={cx('flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition', ask ? 'bg-brand text-brand-ink' : 'bg-surface-2 text-ink-2 hover:bg-brand-soft hover:text-brand')}>
          <MessageCircleQuestion className="size-4" /><span className="hidden sm:inline">Ask Chef</span>
        </button>
        <button onClick={exit} aria-label="Exit cooking mode" className="rounded-xl p-2 text-muted hover:bg-surface-2 hover:text-ink"><X className="size-5" /></button>
      </header>
      <div className="h-1.5 bg-surface-2"><motion.div className="h-full bg-brand" animate={{ width: `${progress * 100}%` }} transition={{ duration: 0.3 }} /></div>

      {handsFree && (
        <div className="flex items-center justify-center gap-2 bg-brand-soft px-4 py-1.5 text-xs text-brand">
          <span className={cx('size-2 rounded-full', voice.listening ? 'animate-pulse bg-critical' : 'bg-muted')} />
          {voice.error || <>Say <b>next</b>, <b>back</b>, <b>repeat</b>, <b>start timer</b>, <b>stop</b> - or <b>“Chef, …”</b> to ask a question{voice.heard && <span className="ml-1 text-muted">· heard “{voice.heard}”</span>}</>}
        </div>
      )}

      {/* ringing timers */}
      <AnimatePresence>
        {ringingTimers.length > 0 && (
          <motion.button initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} onClick={dismissDone}
            className="flex items-center justify-center gap-2 overflow-hidden bg-warm px-4 py-3 text-sm font-semibold text-white">
            <motion.span animate={{ rotate: [0, -15, 15, 0] }} transition={{ repeat: Infinity, duration: 0.6 }}><BellRing className="size-5" /></motion.span>
            {ringingTimers.map((t) => t.label).join(', ')} - time&apos;s up! Tap to dismiss
          </motion.button>
        )}
      </AnimatePresence>

      {/* main */}
      <main className="relative flex-1 overflow-y-auto">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div key={index} custom={dir}
            initial={{ opacity: 0, x: dir * 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -40 }} transition={{ duration: 0.22 }}
            className="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-5 py-8 sm:px-8">
            {index < 0 ? (
              <>
                <p className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-brand"><ListChecks className="size-4" />Get your ingredients ready</p>
                <h2 className="font-display text-3xl sm:text-4xl">Gather everything first</h2>
                <p className="mt-1 text-sm text-muted">Tap each item as you set it out. {preppedCount}/{scaled.length} ready</p>
                <ul className="mt-6 grid gap-2 sm:grid-cols-2">
                  {scaled.map((ing, i) => (
                    <li key={i}>
                      <button onClick={() => setPrepped((p) => ({ ...p, [i]: !p[i] }))}
                        className={cx('flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition', prepped[i] ? 'border-good/30 bg-good-soft/50' : 'border-line bg-surface hover:border-line-strong')}>
                        <span className={cx('grid size-7 shrink-0 place-items-center rounded-full border-2', prepped[i] ? 'border-good bg-good text-white' : 'border-line-strong')}>{prepped[i] && <Check className="size-4" />}</span>
                        <span className={cx('flex-1 text-[15px] capitalize', prepped[i] && 'text-muted line-through')}>{ing.name}{ing.optional && <span className="ml-1 text-xs normal-case text-muted">(optional)</span>}</span>
                        <span className="text-sm font-medium tabular-nums text-ink-2">{ing.amount}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : index >= steps.length ? (
              <div className="text-center">
                <motion.span initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', damping: 10 }}
                  className="mx-auto grid size-20 place-items-center rounded-3xl bg-brand-soft text-brand"><PartyPopper className="size-10" /></motion.span>
                <h2 className="mt-5 font-display text-4xl">Enjoy your meal!</h2>
                <p className="mx-auto mt-2 max-w-md text-muted">Log it as cooked to take the ingredients out of your inventory and add it to today&apos;s nutrition.</p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <button onClick={finish} className="flex items-center gap-2 rounded-2xl bg-brand px-5 py-3 font-semibold text-brand-ink hover:bg-brand-hover"><ChefHat className="size-5" />Log as cooked</button>
                  <button onClick={() => { sessionStorage.removeItem(storeKey); onClose() }} className="rounded-2xl bg-surface-2 px-5 py-3 font-medium text-ink-2 hover:bg-line">Close</button>
                </div>
              </div>
            ) : (
              <>
                <p className="mb-3 text-sm font-semibold uppercase tracking-wider text-brand">Step {index + 1} <span className="text-muted">/ {steps.length}</span></p>
                <p className="font-display text-[26px] leading-snug sm:text-4xl sm:leading-snug">{stepText}</p>

                {stepIngredients.length > 0 && (
                  <div className="mt-6 flex flex-wrap gap-2">
                    {stepIngredients.map((ing) => (
                      <span key={ing.name} className="rounded-full bg-surface-2 px-3 py-1.5 text-sm"><span className="capitalize">{ing.name}</span> <span className="font-semibold tabular-nums">{ing.amount}</span></span>
                    ))}
                  </div>
                )}

                <div className="mt-6 flex flex-wrap items-center gap-2">
                  {durations.map((d) => (
                    <button key={d.seconds} onClick={() => addTimer(d.seconds, `Step ${index + 1}`)}
                      className="flex items-center gap-2 rounded-2xl bg-warm-soft px-4 py-2.5 text-sm font-semibold text-warm transition hover:brightness-95">
                      <Timer className="size-4" />Start {shortDur(d.seconds)} timer
                    </button>
                  ))}
                  {speechOutputSupported && (
                    <button onClick={() => (speakingId === `cook-${index}` ? stopSpeaking() : readStep())}
                      className="flex items-center gap-2 rounded-2xl bg-surface-2 px-4 py-2.5 text-sm font-medium text-ink-2 hover:bg-line">
                      {speakingId === `cook-${index}` ? <Pause className="size-4" /> : <Volume2 className="size-4" />}{speakingId === `cook-${index}` ? 'Stop' : 'Read step'}
                    </button>
                  )}
                </div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Ask Chef sheet */}
      <AnimatePresence>
        {ask && (
          <AskChef key={ask.at || 'typed'} recipe={recipe} servings={servings} step={index} steps={steps}
            ingredients={scaled.map((i) => `${i.name} ${i.amount}`)} initialQuestion={ask.question} onClose={() => setAsk(null)} />
        )}
      </AnimatePresence>

      {/* timers tray */}
      <div className="border-t border-line bg-surface px-4 py-2.5 sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
          {timers.map((t) => {
            const left = t.running ? (t.endsAt - now) / 1000 : t.left
            return (
              <div key={t.id} className={cx('flex items-center gap-1 rounded-xl border py-1 pl-3 pr-1 text-sm', t.done ? 'border-warm bg-warm-soft text-warm' : 'border-line bg-surface-2')}>
                <Timer className="size-3.5" />
                <span className="text-xs text-muted">{t.label}</span>
                <span className="ml-1 min-w-[3.2rem] font-semibold tabular-nums">{t.done ? 'Done!' : clock(left)}</span>
                {!t.done && <button onClick={() => toggleTimer(t.id)} aria-label={t.running ? 'Pause timer' : 'Resume timer'} className="rounded-lg p-1 hover:bg-line">{t.running ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}</button>}
                <button onClick={() => resetTimer(t.id)} aria-label="Restart timer" className="rounded-lg p-1 hover:bg-line"><RotateCcw className="size-3.5" /></button>
                <button onClick={() => removeTimer(t.id)} aria-label="Remove timer" className="rounded-lg p-1 hover:bg-line"><X className="size-3.5" /></button>
              </div>
            )
          })}
          <div className="ml-auto flex items-center gap-1 text-sm">
            <span className="text-xs text-muted">Timer</span>
            <input type="number" min={1} max={360} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Custom timer minutes"
              className="w-14 rounded-lg border border-line-strong bg-surface px-2 py-1 text-center tabular-nums focus:border-brand focus:outline-none" />
            <span className="text-xs text-muted">min</span>
            <button onClick={() => { const m = Math.min(360, Math.max(1, Number(custom) || 0)); addTimer(m * 60, `${m} min`) }} aria-label="Add custom timer"
              className="rounded-lg bg-surface-2 p-1.5 hover:bg-brand-soft hover:text-brand"><Plus className="size-4" /></button>
          </div>
        </div>
      </div>

      {/* bottom nav */}
      <footer className="flex items-center gap-3 border-t border-line bg-surface px-4 py-3 sm:px-6">
        <button onClick={back} disabled={index < 0}
          className="flex items-center gap-1 rounded-2xl bg-surface-2 px-4 py-3 font-medium text-ink-2 hover:bg-line disabled:opacity-40">
          <ChevronLeft className="size-5" />Back
        </button>
        <div className="flex flex-1 justify-center gap-1.5" aria-hidden>
          {steps.length <= 20 && steps.map((_, i) => (
            <button key={i} tabIndex={-1} onClick={() => go(i)} className={cx('h-2 rounded-full transition-all', i === index ? 'w-6 bg-brand' : i < index ? 'w-2 bg-brand/50' : 'w-2 bg-line-strong')} />
          ))}
        </div>
        {index < steps.length && (
          <button onClick={next}
            className="flex items-center gap-1 rounded-2xl bg-brand px-5 py-3 font-semibold text-brand-ink hover:bg-brand-hover">
            {index < 0 ? 'Start cooking' : index === steps.length - 1 ? 'Finish' : 'Next'}<ChevronRight className="size-5" />
          </button>
        )}
      </footer>
    </div>,
    document.body,
  )
}
