import { useCallback, useEffect, useRef, useState } from 'react'
import { apiError } from '../services/api'

/**
 * Run an async loader and track { data, meta, loading, error }.
 * `loader` should return `{ data, meta }` (the api helpers do). Re-runs when deps change.
 */
export function useApi(loader, deps = [], { immediate = true } = {}) {
  const [state, setState] = useState({ data: null, meta: null, loading: immediate, error: null })
  const seq = useRef(0)
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  const run = useCallback(async ({ silent = false } = {}) => {
    const id = ++seq.current
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const res = await loaderRef.current()
      if (id === seq.current) setState({ data: res?.data ?? null, meta: res?.meta ?? null, loading: false, error: null })
      return res
    } catch (err) {
      if (id === seq.current) setState((s) => ({ ...s, loading: false, error: apiError(err) }))
      return null
    }
  }, [])

  useEffect(() => {
    if (immediate) run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  const setData = useCallback((updater) => setState((s) => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater })), [])
  return { ...state, reload: run, refresh: () => run({ silent: true }), setData }
}

export function useDebounce(value, delay = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return v
}

/** Wrap an async action with a pending flag. */
export function useAction(fn) {
  const [pending, setPending] = useState(false)
  const run = useCallback(async (...args) => {
    setPending(true)
    try { return await fn(...args) } finally { setPending(false) }
  }, [fn])
  return [run, pending]
}

export function useMediaQuery(query) {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return m
}
