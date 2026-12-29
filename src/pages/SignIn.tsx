import { useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

type Mode = 'in' | 'up' | 'forgot'
export function SignIn() {
  const { recovering, doneRecovering } = useAuth()
  const [mode, setMode] = useState<Mode>('in')
  const [email, setEmail] = useState(''), [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ bad?: boolean; text: string } | null>(null)
  const go = (m: Mode) => { setMode(m); setMsg(null) }

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null)
    const home = window.location.origin
    try {
      if (recovering) {
        const { error } = await supabase.auth.updateUser({ password: pw })
        if (error) throw error
        doneRecovering()
      } else if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: pw })
        if (error) throw error
      } else if (mode === 'up') {
        const { data, error } = await supabase.auth.signUp({ email, password: pw, options: { emailRedirectTo: home } })
        if (error) throw error
        if (!data.session) setMsg({ text: 'Check your email and open the confirmation link, then sign in.' })
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: home })
        if (error) throw error
        setMsg({ text: 'If that address has an account, a reset link is on its way.' })
      }
    } catch (err: any) {
      setMsg({ bad: true, text: /fetch/i.test(err.message) ? 'Can’t reach the cloud. Check your connection.' : err.message })
    }
    setBusy(false)
  }
  const title = recovering ? 'Choose a new password' : { in: 'Sign in', up: 'Create your account', forgot: 'Reset your password' }[mode]
  return (
    <main className="grid min-h-full bg-plum md:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col justify-end p-8 text-white md:p-14">
        <p className="text-5xl leading-none font-extrabold tracking-tight md:text-7xl">My Life<br />2027</p>
        <p className="mt-4 max-w-sm text-lg text-white/80">Your week, planned by you. Your journal, written by you.</p>
      </div>
      <form onSubmit={submit} className="flex flex-col justify-center gap-4 bg-bg p-8 max-md:rounded-t-3xl md:p-14">
        <h1 className="text-2xl font-bold">{title}</h1>
        {!recovering && <label className="text-sm font-medium text-mute">Email
          <input className="field mt-1" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>}
        {(recovering || mode !== 'forgot') && <label className="text-sm font-medium text-mute">Password
          <input className="field mt-1" type="password" required minLength={mode === 'in' && !recovering ? undefined : 10} value={pw} onChange={e => setPw(e.target.value)}
            autoComplete={mode === 'in' && !recovering ? 'current-password' : 'new-password'} />
          {(mode === 'up' || recovering) && <span className="mt-1 block">At least 10 characters.</span>}</label>}
        {msg && <p role="alert" className={msg.bad ? 'text-danger' : ''}>{msg.text}</p>}
        <button className="btn-main" disabled={busy}>{busy ? 'One moment…' : recovering ? 'Save password' : { in: 'Sign in', up: 'Create account', forgot: 'Send reset link' }[mode]}</button>
        {!recovering && <div className="flex flex-wrap gap-x-5 text-[15px] font-semibold underline-offset-4 [&_button]:min-h-11 [&_button]:underline">
          {mode !== 'in' && <button type="button" onClick={() => go('in')}>Sign in</button>}
          {mode !== 'up' && <button type="button" onClick={() => go('up')}>Create an account</button>}
          {mode !== 'forgot' && <button type="button" onClick={() => go('forgot')}>Forgot password</button>}
        </div>}
      </form>
    </main>
  )
}
