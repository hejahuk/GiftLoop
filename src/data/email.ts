import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  type Auth,
} from 'firebase/auth'
import type { EmailAction } from './types'

export async function emailFlow(
  auth: Auth,
  step: EmailAction,
  email: string,
  password: string,
): Promise<EmailAction | void> {
  if (step === 'forgot') {
    await sendPasswordResetEmail(auth, email)
    return 'reset'
  }
  if (step === 'register') {
    const credential = await createUserWithEmailAndPassword(auth, email, password)
    try {
      await sendEmailVerification(credential.user)
    } catch {
      // Verification email is optional on unverified local emulators or throttled quotas.
    }
    return
  }
  if (step === 'login') {
    await signInWithEmailAndPassword(auth, email, password)
    return
  }
  return 'login'
}
