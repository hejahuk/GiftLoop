import type { SupabaseClient } from '@supabase/supabase-js'
import type { EmailAction } from './types'

export async function emailFlow(
  auth: SupabaseClient['auth'],
  step: EmailAction,
  email: string,
  password: string,
  token: string,
): Promise<EmailAction | void> {
  if (step === 'forgot') {
    const { error } = await auth.resetPasswordForEmail(email)
    if (error) throw error
    return 'reset'
  }
  if (step === 'register') {
    const { error, data } = await auth.signUp({ email, password })
    if (error) throw error
    if (!data.session) return 'verify'
    return
  }
  if (step === 'login') {
    const { error } = await auth.signInWithPassword({ email, password })
    if (error) throw error
    return
  }
  const { error, data } = await auth.verifyOtp({
    email,
    token,
    type: step === 'reset' ? 'recovery' : 'email',
  })
  if (error || !data.session) throw Error('Check the code and try again. It may have expired.')
  if (step === 'reset') {
    const result = await auth.updateUser({ password })
    if (result.error) {
      await auth.signOut({ scope: 'local' })
      throw Error('Password update failed. Request a new code and try again.')
    }
  }
}
