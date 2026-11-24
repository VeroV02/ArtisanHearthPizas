import { useEffect, useState } from 'react'
import { supabase, supabaseConfigError } from '../lib/supabase'
import { AuthContext } from './useAuth'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(!!supabase)
  const [sessionError, setSessionError] = useState('')
  const [profileState, setProfileState] = useState(null)

  useEffect(() => {
    if (!supabase) return undefined

    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) setSession(nextSession)
    })

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return
        if (error) throw error
        setSession(data.session)
      })
      .catch((error) => {
        if (active) setSessionError(`No se pudo comprobar la sesión: ${error.message}`)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session?.user?.id || !supabase) {
      return undefined
    }

    let active = true
    supabase.from('perfiles')
      .select('rol, puede_ajustar')
      .eq('id', session.user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) throw error
        setProfileState({ userId: session.user.id, profile: data, error: '' })
      })
      .catch((error) => {
        if (active) setProfileState({ userId: session.user.id, profile: null, error: `No se pudo cargar el perfil: ${error.message}` })
      })

    return () => { active = false }
  }, [session?.user?.id])

  const currentProfileState = profileState?.userId === session?.user?.id ? profileState : null
  const profile = currentProfileState?.profile || null
  const profileLoading = !!session?.user?.id && !currentProfileState
  const profileError = currentProfileState?.error || ''

  async function signIn(email, password) {
    if (!supabase) throw new Error(supabaseConfigError)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  async function signOut() {
    if (!supabase) throw new Error(supabaseConfigError)
    const { error } = await supabase.auth.signOut()
    if (error) throw error
  }

  return (
    <AuthContext.Provider value={{
      session,
      loading,
      profile,
      profileLoading,
      profileError,
      sessionError,
      signIn,
      signOut,
      configError: supabaseConfigError,
    }}>
      {children}
    </AuthContext.Provider>
  )
}
