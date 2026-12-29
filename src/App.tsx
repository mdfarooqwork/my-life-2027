import { useState } from 'react'
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { BookOpen, BriefcaseBusiness, CalendarDays, Dumbbell, GraduationCap, House, ListChecks, Menu, NotebookPen, Plane, Settings as Cog, Smile, Target, Timer, Wallet } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { configured } from './lib/supabase'
import { useAuth } from './lib/auth'
import { useStatus } from './sync/store'
import { Dialog, Toaster } from './components/ui'
import { SyncBadge } from './components/Sync'
import { SignIn } from './pages/SignIn'
import { Planner } from './pages/Planner'
import { Journal } from './pages/Journal'
import { Dashboard } from './pages/Dashboard'
import { Goals } from './pages/Goals'
import { Habits } from './pages/Habits'
import { Money } from './pages/Money'
import { Mood } from './pages/Mood'
import { Settings } from './pages/Settings'
import { Fitness, Learning, Projects, Reading, TimeLog, Travel } from './pages/Trackers'

const NAV = [
  ['/', 'Today', House], ['/planner', 'Planner', CalendarDays], ['/journal', 'Journal', NotebookPen], ['/habits', 'Habits', ListChecks],
  ['/goals', 'Goals', Target], ['/projects', 'Projects', BriefcaseBusiness], ['/time', 'Time', Timer], ['/mood', 'Mood', Smile],
  ['/reading', 'Reading', BookOpen], ['/fitness', 'Fitness', Dumbbell], ['/money', 'Money', Wallet], ['/learning', 'Learning', GraduationCap],
  ['/travel', 'Travel', Plane], ['/settings', 'Settings', Cog],
] as const

export function App() {
  const { user, loading, recovering } = useAuth()
  const { ready, error, online } = useStatus()
  const [more, setMore] = useState(false)
  const { pathname } = useLocation()
  const { needRefresh: [fresh], updateServiceWorker } = useRegisterSW()

  if (!configured) return <Centre><h1 className="text-2xl font-bold">Connect the database</h1><p className="mt-2 text-mute">Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then rebuild. See docs/SETUP.md.</p></Centre>
  if (loading) return <Centre>Opening…</Centre>
  if (!user || recovering) return <SignIn />

  return (
    <div className="flex h-full max-md:flex-col">
      <nav aria-label="Main" className="hidden w-40 shrink-0 flex-col gap-0.5 overflow-y-auto bg-plum p-2.5 text-white md:flex">
        <p className="px-2.5 pt-1.5 pb-3 text-lg leading-tight font-extrabold">My Life 2027</p>
        {NAV.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-[15px] font-medium ${isActive ? 'bg-white text-[#43163a]' : 'text-white/85 hover:bg-white/10'}`}><Icon size={17} />{label}</NavLink>
        ))}
        <div className="mt-auto pt-3"><SyncBadge /></div>
      </nav>
      <header className="flex shrink-0 items-center justify-between bg-plum pt-[env(safe-area-inset-top)] pr-2 pl-4 text-white md:hidden">
        <span className="font-extrabold">My Life 2027</span><SyncBadge />
      </header>
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        {fresh && <button className="w-full bg-accent px-4 py-2 font-semibold text-bg" onClick={() => updateServiceWorker(true)}>A new version is ready. Update now</button>}
        {!ready ? <Centre>{error ?? (online ? 'Loading your records from the cloud…' : 'The first time on a device, you need a connection to load your records.')}</Centre> : (
          <Routes>
            <Route path="/" element={<Dashboard />} /><Route path="/planner" element={<Planner />} /><Route path="/journal" element={<Journal />} />
            <Route path="/habits" element={<Habits />} /><Route path="/goals" element={<Goals />} /><Route path="/projects" element={<Projects />} />
            <Route path="/time" element={<TimeLog />} /><Route path="/mood" element={<Mood />} /><Route path="/reading" element={<Reading />} />
            <Route path="/fitness" element={<Fitness />} /><Route path="/money" element={<Money />} /><Route path="/learning" element={<Learning />} />
            <Route path="/travel" element={<Travel />} /><Route path="/settings" element={<Settings />} /><Route path="*" element={<Navigate to="/" replace />} />
          </Routes>)}
      </main>
      <nav aria-label="Main" className="grid shrink-0 grid-cols-5 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.slice(0, 4).map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex h-14 flex-col items-center justify-center gap-0.5 text-[13px] font-medium ${isActive ? 'text-accent' : 'text-mute'}`}><Icon size={21} />{label}</NavLink>))}
        <button onClick={() => setMore(true)} className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[13px] font-medium ${NAV.slice(4).some(n => n[0] === pathname) ? 'text-accent' : 'text-mute'}`}><Menu size={21} />More</button>
      </nav>
      {more && <Dialog title="More" onClose={() => setMore(false)}>
        <div className="grid grid-cols-3 gap-2 pb-2">
          {NAV.slice(4).map(([to, label, Icon]) => <NavLink key={to} to={to} onClick={() => setMore(false)} className="flex h-20 flex-col items-center justify-center gap-1.5 rounded-xl bg-soft font-medium"><Icon size={22} />{label}</NavLink>)}
        </div></Dialog>}
      <Toaster />
    </div>
  )
}
const Centre = ({ children }: { children: React.ReactNode }) => <div className="grid h-full place-content-center p-8 text-center">{children}</div>
