import { useState } from 'react'
import useAuth from '../contexts/useAuth'

export default function LoginScreen() {
  const { signIn, configError, sessionError } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await signIn(email.trim(), password)
    } catch (loginError) {
      setError(`No se pudo iniciar sesión: ${loginError.message}`)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="main-content">
      <section className="card auth-card">
        <span className="logo-mark">AH</span>
        <h1 className="main-title">Artisan Hearth</h1>
        <p className="main-subtitle">Inicia sesión para acceder al sistema administrativo.</p>
        {configError && <p className="form-error" role="alert">{configError}</p>}
        {sessionError && <p className="form-error" role="alert">{sessionError}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <form className="auth-form" onSubmit={submit}>
          <div className="form-group">
            <label htmlFor="auth-email">Correo electrónico</label>
            <input id="auth-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required disabled={!!configError}/>
          </div>
          <div className="form-group">
            <label htmlFor="auth-password">Contraseña</label>
            <input id="auth-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required disabled={!!configError}/>
          </div>
          <button className="btn btn-primary" type="submit" disabled={submitting || !!configError}>
            {submitting ? 'Conectando…' : 'Iniciar sesión'}
          </button>
        </form>
      </section>
    </main>
  )
}
