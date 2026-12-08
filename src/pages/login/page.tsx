import { useState, type FormEvent } from 'react'
import { ArrowRight, Lock, Wrench } from 'lucide-react'
import { Brand, Button, ErrorMessage } from '../../shared/ui'
import { localDemo } from '../../features/auth/session'

export function Login({ signIn }: { signIn: (email: string, password: string) => Promise<void> }) {
  const [error, setError] = useState<unknown>(null)
  const [pending, setPending] = useState(false)
  async function logIn(email: string, password: string) {
    setPending(true)
    setError(null)
    try { await signIn(email, password) } catch (error) { setError(error) } finally { setPending(false) }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void logIn(String(data.get('email')).trim(), String(data.get('password')))
  }
  return <main className="login">
    <div className="login-intro">
      <Brand />
      <div className="login-art" aria-hidden="true"><div className="dial"><Wrench size={84} strokeWidth={1.2} /></div></div>
      <div className="login-intro-copy"><h1>El trabajo del taller, en orden.</h1>
        <p>Recibí equipos, prepará presupuestos y seguí cada reparación hasta la entrega.</p></div>
    </div>
    <div className="login-form-wrap"><div className="login-form">
      <div className="login-mobile-brand"><Brand /></div>
      <div className="surface-icon"><Lock size={22} /></div>
      <h2>Ingresá al taller</h2>
      <form onSubmit={submit} className="form-stack">
        <label>Correo electrónico<input name="email" type="email" required autoComplete="username" /></label>
        <label>Contraseña<input name="password" type="password" required autoComplete="current-password" /></label>
        <ErrorMessage error={error} />
        <Button disabled={pending}>{pending ? 'Ingresando…' : 'Iniciar sesión'}<ArrowRight size={17} /></Button>
      </form>
      {localDemo && <div className="local-login"><span>Demo local</span><Button type="button" variant="outline" disabled={pending}
        onClick={() => void logIn('admin@bancodetaller.example', 'taller-demo-2026')}>Entrar como admin</Button></div>}
    </div></div>
  </main>
}
