import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { post, apiError } from '../services/api'

/**
 * Voice chat helpers built on the browser's Web Speech API (no API key, no server).
 * - Speech input: SpeechRecognition (Chrome, Edge, Safari). In Chrome the audio is
 *   transcribed by the browser vendor's service, so it needs internet and a secure
 *   origin (https or localhost). Firefox has no support - callers must hide the mic.
 * - Speech output: speechSynthesis (all modern browsers), using voices installed on
 *   the device. Urdu-script text needs an Urdu voice (Edge has them). Chrome on Windows
 *   only has a Hindi voice, which cannot read Urdu script, so the text is first converted
 *   to Devanagari by the server (same words, same pronunciation) and read by that voice.
 */

const LANG_KEY = 'acm-voice-lang'
const SPEAK_KEY = 'acm-voice-autoread'

export const VOICE_LANGS = [
  { code: 'en-US', short: 'EN', label: 'English' },
  { code: 'ur-PK', short: 'UR', label: 'Urdu (اردو)' },
]

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null

export const speechInputSupported = !!Recognition
export const SpeechRecognitionCtor = Recognition
export const speechOutputSupported = !!synth

const RECOGNITION_ERRORS = {
  'not-allowed': 'Microphone permission was denied. Allow it from the address bar and try again.',
  'service-not-allowed': 'Voice input is blocked in this browser.',
  'no-speech': "Didn't hear anything - tap the mic and speak again.",
  'audio-capture': 'No microphone was found.',
  network: 'Voice input needs an internet connection.',
  'language-not-supported': 'This language is not supported for voice input in your browser.',
}

/* ------------------------------------------------------------------ */
/* Small persisted preferences shared by every chat on the page.       */
/* ------------------------------------------------------------------ */
function persisted(key, fallback) {
  let value
  try { value = JSON.parse(localStorage.getItem(key)) ?? fallback } catch { value = fallback }
  const subs = new Set()
  return {
    get: () => value,
    set: (v) => { value = v; try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* private mode */ } subs.forEach((f) => f()) },
    subscribe: (f) => { subs.add(f); return () => subs.delete(f) },
  }
}
const langStore = persisted(LANG_KEY, 'en-US')
const autoReadStore = persisted(SPEAK_KEY, false)

export function useVoiceLang() {
  const lang = useSyncExternalStore(langStore.subscribe, langStore.get)
  return [lang, langStore.set]
}
export function useAutoRead() {
  const on = useSyncExternalStore(autoReadStore.subscribe, autoReadStore.get)
  return [on && speechOutputSupported, autoReadStore.set]
}

/* ------------------------------------------------------------------ */
/* Speech input                                                         */
/* ------------------------------------------------------------------ */
/**
 * @param {{ onInterim?: (text: string) => void, onFinal: (text: string) => void, onError?: (msg: string) => void }} handlers
 */
export function useSpeechInput({ onInterim, onFinal, onError }) {
  const [lang] = useVoiceLang()
  const [listening, setListening] = useState(false)
  const recRef = useRef(null)
  const handlers = useRef({ onInterim, onFinal, onError })
  useEffect(() => { handlers.current = { onInterim, onFinal, onError } })

  const stop = useCallback(() => { recRef.current?.stop() }, [])

  const start = useCallback(() => {
    if (!Recognition || recRef.current) return
    stopSpeaking() // don't transcribe our own voice
    const rec = new Recognition()
    rec.lang = lang
    rec.interimResults = true
    rec.continuous = false
    rec.maxAlternatives = 1
    let finalText = ''
    rec.onresult = (e) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) finalText += r[0].transcript
        else interim += r[0].transcript
      }
      handlers.current.onInterim?.((finalText + interim).trim())
    }
    rec.onerror = (e) => {
      if (e.error === 'aborted') return
      handlers.current.onError?.(RECOGNITION_ERRORS[e.error] || `Voice input failed (${e.error}).`)
    }
    rec.onend = () => {
      recRef.current = null
      setListening(false)
      const t = finalText.trim()
      if (t) handlers.current.onFinal(t)
      else handlers.current.onInterim?.('')
    }
    recRef.current = rec
    try { rec.start(); setListening(true) } catch { recRef.current = null }
  }, [lang])

  useEffect(() => () => recRef.current?.abort(), [])

  return { supported: speechInputSupported, listening, start, stop, toggle: () => (recRef.current ? stop() : start()) }
}

/* ------------------------------------------------------------------ */
/* Speech output - one global speaker so two chats never talk at once. */
/* ------------------------------------------------------------------ */
let speakingId = null
const speakSubs = new Set()
const setSpeaking = (id) => { speakingId = id; speakSubs.forEach((f) => f()) }

/** Turn chat markdown into something pleasant to listen to. */
export function toSpeakable(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*(\d+)\.\s+/gm, '$1. ')
    .replace(/[*_`~>|]/g, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Chrome stops long utterances after ~15 s, so speak sentence-sized chunks. */
function chunks(text, max = 200) {
  const parts = text.match(/[^.!?؟۔]+[.!?؟۔]*\s*/g) || [text]
  const out = []
  let cur = ''
  for (const p of parts) {
    if ((cur + p).length > max && cur) { out.push(cur.trim()); cur = '' }
    if (p.length > max) { for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max)); continue }
    cur += p
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

const URDU_SCRIPT = /[؀-ۿ]/
const NO_URDU_VOICE = 'This browser has no Urdu (or Hindi) voice to read the reply aloud. Open the app in Microsoft Edge, which includes Urdu voices.'

const voiceFor = (voices, prefix) => voices.find((v) => v.lang?.toLowerCase().replace('_', '-').startsWith(prefix))

/** Voices load asynchronously in Chrome; wait briefly for them the first time. */
function loadVoices() {
  const now = synth.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); synth.removeEventListener?.('voiceschanged', done); resolve(synth.getVoices()) }
    const timer = setTimeout(done, 1500)
    synth.addEventListener?.('voiceschanged', done)
  })
}

function say(text, voice, id) {
  const list = chunks(text)
  list.forEach((part, i) => {
    const u = new SpeechSynthesisUtterance(part)
    if (voice) { u.voice = voice; u.lang = voice.lang }
    u.rate = 1
    if (i === list.length - 1) u.onend = () => speakingId === id && setSpeaking(null)
    u.onerror = () => speakingId === id && setSpeaking(null)
    synth.speak(u)
  })
}

export function stopSpeaking() {
  if (!synth) return
  synth.cancel()
  setSpeaking(null)
}

/**
 * Read a reply aloud. Resolves to null, or to a message explaining why it could not be read
 * (callers show it instead of failing silently).
 */
export async function speak(markdown, id = 'reply') {
  if (!synth) return null
  synth.cancel()
  const text = toSpeakable(markdown)
  if (!text) { setSpeaking(null); return null }
  setSpeaking(id)
  const voices = await loadVoices()
  if (speakingId !== id) return null // stopped or replaced while waiting

  if (!URDU_SCRIPT.test(text)) {
    const en = langStore.get().startsWith('ur') ? voiceFor(voices, 'en-in') || voiceFor(voices, 'en') : voiceFor(voices, 'en')
    say(text, en || null, id)
    return null
  }
  const ur = voiceFor(voices, 'ur')
  if (ur) { say(text, ur, id); return null }
  const hi = voiceFor(voices, 'hi')
  if (!hi) { setSpeaking(null); return NO_URDU_VOICE }
  try {
    const { data } = await post('/assistant/speech-text', { text: text.slice(0, 4000) })
    if (speakingId !== id) return null
    say(data.text, hi, id)
    return null
  } catch (err) {
    if (speakingId === id) setSpeaking(null)
    return `Could not read the Urdu reply aloud: ${apiError(err).message}`
  }
}

/** Which message (if any) is being read aloud right now. */
export function useSpeaking() {
  return useSyncExternalStore((f) => { speakSubs.add(f); return () => speakSubs.delete(f) }, () => speakingId)
}

// Voices load asynchronously in Chrome; touching the list early warms it up.
if (synth) { synth.getVoices(); synth.addEventListener?.('voiceschanged', () => synth.getVoices()) }
