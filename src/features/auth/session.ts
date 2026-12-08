import { createClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { request } from '../../shared/api'

const endpoint = import.meta.env.VITE_SUPABASE_URL
const anon = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const client = endpoint && anon ? createClient(endpoint, anon) : null
export const localDemo = import.meta.env.DEV && import.meta.env.VITE_LOCAL_DEMO === '1'
const sessionKey = 'banco-taller-local-session'
type Identity = { token: string; id: string }

function loadLocalSession(): Identity | null {
  try { return JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null') as Identity | null }
  catch { return null }
}

export function useSession() {
  const [identity, setIdentity] = useState<Identity | null | undefined>(
    () => localDemo ? loadLocalSession() : client ? undefined : null,
  )
  useEffect(() => {
    if (localDemo || !client) return
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      setIdentity(session ? { token: session.access_token, id: session.user.id } : null)
    })
    return () => subscription.unsubscribe()
  }, [])
  return {
    identity,
    async signIn(email: string, password: string) {
      if (localDemo) {
        const { accessToken } = await request<{ accessToken: string }>('/demo/sign-in', undefined, { email, password })
        const demo = { token: accessToken, id: email.toLowerCase() }
        sessionStorage.setItem(sessionKey, JSON.stringify(demo))
        setIdentity(demo)
      } else {
        if (!client) throw new Error('El acceso del taller todavía no está configurado.')
        const { error } = await client.auth.signInWithPassword({ email, password })
        if (error) throw new Error(error.status === 400 ? 'Revisá tu correo y contraseña.' : 'No pudimos iniciar sesión.')
      }
    },
    async signOut() {
      if (localDemo) sessionStorage.removeItem(sessionKey)
      else await client?.auth.signOut({ scope: 'local' })
      setIdentity(null)
    },
  }
}
