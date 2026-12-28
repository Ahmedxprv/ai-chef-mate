import { motion } from 'framer-motion'
import { Mic, Square, Volume2, VolumeX, Play, Pause } from 'lucide-react'
import { VOICE_LANGS, useVoiceLang, useAutoRead, useSpeaking, speak, stopSpeaking, speechOutputSupported } from '../hooks/useVoice'
import { toast } from 'sonner'
import { cx } from './ui'

/** Microphone button: pulses while listening. Render only when speech input is supported. */
export function MicButton({ listening, onClick, disabled, className }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      aria-label={listening ? 'Stop listening' : 'Speak your message'} aria-pressed={listening}
      title={listening ? 'Listening… tap to stop' : 'Speak your message'}
      className={cx('relative grid size-10 shrink-0 place-items-center rounded-xl transition disabled:opacity-45',
        listening ? 'bg-critical text-white' : 'bg-surface-2 text-ink-2 hover:bg-brand-soft hover:text-brand', className)}>
      {listening && (
        <motion.span aria-hidden className="absolute inset-0 rounded-xl bg-critical"
          animate={{ scale: [1, 1.35], opacity: [0.5, 0] }} transition={{ duration: 1.1, repeat: Infinity }} />
      )}
      {listening ? <Square className="relative size-3.5 fill-current" /> : <Mic className="size-[18px]" />}
    </button>
  )
}

/** EN / UR switch for the voice-input language. */
export function VoiceLangToggle({ className }) {
  const [lang, setLang] = useVoiceLang()
  const idx = Math.max(0, VOICE_LANGS.findIndex((l) => l.code === lang))
  const cur = VOICE_LANGS[idx]
  const next = VOICE_LANGS[(idx + 1) % VOICE_LANGS.length]
  return (
    <button type="button" onClick={() => setLang(next.code)}
      title={`Voice language: ${cur.label}. Click for ${next.label}.`} aria-label={`Voice language ${cur.label}, switch to ${next.label}`}
      className={cx('rounded-lg px-1.5 py-1 text-[11px] font-semibold tracking-wide', className)}>
      {cur.short}
    </button>
  )
}

/** Toggle: read every new AI reply aloud. */
export function AutoReadToggle({ className }) {
  const [on, setOn] = useAutoRead()
  if (!speechOutputSupported) return null
  const Icon = on ? Volume2 : VolumeX
  return (
    <button type="button" onClick={() => { if (on) stopSpeaking(); setOn(!on) }} aria-pressed={on}
      title={on ? 'Reading replies aloud - click to turn off' : 'Read replies aloud'} aria-label={on ? 'Turn off reading replies aloud' : 'Read replies aloud'}
      className={cx('rounded-lg p-1.5', className)}>
      <Icon className="size-[18px]" />
    </button>
  )
}

/** Small play/stop button under an assistant message. */
export function SpeakButton({ id, text, className }) {
  const speaking = useSpeaking()
  if (!speechOutputSupported) return null
  const active = speaking === id
  return (
    <button type="button" onClick={() => (active ? stopSpeaking() : speak(text, id).then((m) => m && toast.error(m)))}
      aria-label={active ? 'Stop reading' : 'Read aloud'}
      className={cx('mt-1.5 inline-flex items-center gap-1 rounded-md text-[11px] font-medium text-muted transition hover:text-brand', active && 'text-brand', className)}>
      {active ? <Pause className="size-3" /> : <Play className="size-3" />}
      {active ? 'Stop' : 'Listen'}
    </button>
  )
}
