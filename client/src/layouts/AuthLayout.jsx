import { Outlet } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Leaf, Wallet, Sparkles } from 'lucide-react'
import { Logo } from '../components/shared'

const HERO = 'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=1400&q=80'

export default function AuthLayout() {
  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden lg:block">
        <img src={HERO} alt="A colourful bowl of fresh vegetables" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-forest-950/90 via-forest-900/45 to-forest-900/20" />
        <div className="relative flex h-full flex-col justify-between p-10 text-white">
          <Logo light />
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="max-w-md">
            <h2 className="font-display text-4xl leading-tight">Cook smarter with what you already have.</h2>
            <p className="mt-3 text-white/80">Track your kitchen, plan meals within budget and rescue ingredients before they go to waste.</p>
            <ul className="mt-8 space-y-3 text-sm text-white/90">
              <li className="flex items-center gap-3"><span className="grid size-8 place-items-center rounded-lg bg-white/15"><Leaf className="size-4" /></span>Expiry-aware recipe suggestions</li>
              <li className="flex items-center gap-3"><span className="grid size-8 place-items-center rounded-lg bg-white/15"><Wallet className="size-4" /></span>Budget-friendly weekly plans</li>
              <li className="flex items-center gap-3"><span className="grid size-8 place-items-center rounded-lg bg-white/15"><Sparkles className="size-4" /></span>AI kitchen assistant (when configured)</li>
            </ul>
          </motion.div>
        </div>
      </aside>
      <main className="flex flex-col px-5 py-8 sm:px-10">
        <div className="lg:hidden"><Logo /></div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
