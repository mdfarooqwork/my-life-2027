import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { close, open, wipe } from '../sync/store'

interface User { id: string; email: string }
interface Auth { user: User | null; loading: boolean; recovering: boolean; doneRecovering(): void; signOut(): Promise<void> }
const Ctx = createContext<Auth>(null!)
export const useAuth = () => useContext(Ctx)

// Remembers who is signed in so the planner opens without a connection.
// The cloud still checks the real session on every request.
const LAST = 'mylife-user'
function remembered(): User | null {
  try { return localStorage.getItem('mylife-auth') ? JSON.parse(localStorage.getItem(LAST) ?? 'null') : null } catch { return null }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(remembered)
  const [loading, setLoading] = useState(!user)
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      if (session) {
        const u = { id: session.user.id, email: session.user.email ?? '' }
        localStorage.setItem(LAST, JSON.stringify(u))
        setUser(old => (old?.id === u.id && old.email === u.email ? old : u))
      } else if (event === 'SIGNED_OUT') {
        localStorage.removeItem(LAST)
        setUser(null)
      }
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const id = user?.id
  useEffect(() => { if (id) open(id).catch(console.error); else void close() }, [id])

  return (
    <Ctx value={{
      user, loading, recovering, doneRecovering: () => setRecovering(false),
      async signOut() {
        await wipe()
        await supabase.auth.signOut({ scope: 'local' })
        localStorage.removeItem(LAST)
        setUser(null)
      },
    }}>{children}</Ctx>
  )
}
