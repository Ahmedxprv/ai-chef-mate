import axios from 'axios'

const TOKEN_KEY = 'acm-token'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api', timeout: 90000 })

api.interceptors.request.use((config) => {
  const t = tokenStore.get()
  if (t) config.headers.Authorization = `Bearer ${t}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && tokenStore.get() && !err.config?.url?.startsWith('/auth/login')) {
      tokenStore.clear()
      window.dispatchEvent(new CustomEvent('acm:unauthorized'))
    }
    return Promise.reject(err)
  },
)

/** Normalised error info from an axios error. */
export function apiError(err) {
  const e = err?.response?.data?.error
  if (e) return { message: e.message, code: e.code, status: err.response.status, details: e.details }
  if (err?.code === 'ECONNABORTED') return { message: 'The request timed out. Please try again.', code: 'TIMEOUT', status: 0 }
  if (!err?.response) return { message: 'Cannot reach the server. Check your connection.', code: 'NETWORK', status: 0 }
  return { message: 'Something went wrong. Please try again.', code: 'UNKNOWN', status: err.response?.status }
}

export const isAiUnavailable = (err) => ['AI_NOT_CONFIGURED', 'VISION_NOT_CONFIGURED', 'AI_MISCONFIGURED', 'AI_UNAVAILABLE'].includes(apiError(err).code)

/** Thin wrappers returning `{ data, meta, message }` from the server envelope. */
const unwrap = (p) => p.then((r) => ({ data: r.data.data, meta: r.data.meta, message: r.data.message }))
export const get = (url, params) => unwrap(api.get(url, { params }))
export const post = (url, body, config) => unwrap(api.post(url, body, config))
export const put = (url, body) => unwrap(api.put(url, body))
export const patch = (url, body) => unwrap(api.patch(url, body))
export const del = (url) => unwrap(api.delete(url))

/** Resolve server-relative upload URLs (local storage fallback) for <img>. */
export const assetUrl = (url) => (!url ? '' : /^https?:|^data:|^blob:/.test(url) ? url : `${import.meta.env.VITE_ASSET_URL || ''}${url}`)

export default api
