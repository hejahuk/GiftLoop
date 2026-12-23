import { GoogleAuthProvider, signInWithPopup, type Auth } from 'firebase/auth'

export async function signInWithGoogle(auth: Auth, native: boolean, cancel: AbortSignal) {
  if (!crypto.subtle) throw new Error('Google sign-in requires HTTPS or localhost.')
  if (native) {
    throw new Error('Use email sign-in or the web app for Google sign-in on this device.')
  }
  cancel.throwIfAborted()
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })

  const aborted = new Promise<never>((_, reject) => {
    const onAbort = () => reject(new Error('Google sign-in was cancelled.'))
    cancel.addEventListener('abort', onAbort, { once: true })
  })

  try {
    await Promise.race([signInWithPopup(auth, provider), aborted])
  } catch (err) {
    const code = (err as { code?: string })?.code ?? ''
    if (code === 'auth/popup-blocked') {
      throw new Error('Allow pop-ups to sign in with Google.')
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google sign-in was cancelled or denied.')
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error('Google sign-in is disabled. Ask the project owner to enable Google in Firebase Auth.')
    }
    if (err instanceof Error) throw err
    throw new Error('Could not complete Google sign-in. Please try again.')
  }
}
