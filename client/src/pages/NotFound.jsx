import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import { Logo } from '../components/shared'

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-bg px-6 py-8">
      <Logo />
      <div className="m-auto max-w-md text-center">
        <div className="mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-brand-soft text-brand"><Compass className="size-8" /></div>
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-brand">404</p>
        <h1 className="mt-2 font-display text-4xl text-ink">This page isn't on the menu</h1>
        <p className="mt-3 text-muted">The page you're looking for doesn't exist or has moved.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link to="/" className="inline-flex h-10 items-center rounded-xl border border-line-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-2">Home</Link>
          <Link to="/app" className="inline-flex h-10 items-center rounded-xl bg-brand px-4 text-sm font-medium text-brand-ink hover:bg-brand-hover">Go to dashboard</Link>
        </div>
      </div>
    </div>
  )
}
