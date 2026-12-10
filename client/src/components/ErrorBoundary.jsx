import { Component } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'

/** Catches render errors in a page so the app shell stays usable. Resets when `resetKey` changes (route change). */
export default class ErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error('Page crashed:', error, info?.componentStack) }
  componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }) }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-critical-soft text-critical"><AlertTriangle className="size-7" /></div>
        <h2 className="font-display text-2xl text-ink">Something went wrong on this page</h2>
        <p className="mt-2 max-w-md text-sm text-muted">The rest of the app still works. Try reloading this page; if it keeps happening, please report it.</p>
        <button onClick={() => window.location.reload()} className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-sm font-medium text-brand-ink hover:bg-brand-hover"><RefreshCw className="size-4" />Reload</button>
      </div>
    )
  }
}
