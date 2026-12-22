import type { SupabaseClient } from '@supabase/supabase-js'

const nativeCallback = 'com.hejahuk.giftloop://auth/callback'

// Supabase generates the authorization URL locally even for disabled providers.
// Check first so a disabled provider doesn't strand the user on a JSON error page.
async function checkProvider(url: string, key: string, signal: AbortSignal) {
  const response = await fetch(new URL('/auth/v1/settings', url), {
    headers: { apikey: key },
    signal,
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('Could not check Google sign-in. Try again later.')
  const settings = await response.json()
  if (!settings.external?.google) {
    throw new Error(
      'Google sign-in is disabled. Ask the project owner to enable Google in Supabase Auth.',
    )
  }
}

function webCode(popup: Window, request: string, url: string, signal: AbortSignal) {
  const channel = new BroadcastChannel('giftloop-google-' + request)
  return new Promise<string>((resolve, reject) => {
    signal.throwIfAborted()
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    channel.onmessage = ({ data }) => {
      if (typeof data?.code === 'string' && data.code) resolve(data.code)
      else reject(new Error('Google sign-in was cancelled or denied.'))
    }
    popup.location.replace(url)
  }).finally(() => channel.close())
}

// Keep the PKCE verifier and the existing guest session in the original tab/WebView.
export async function signInWithGoogle(
  client: SupabaseClient,
  url: string,
  key: string,
  native: boolean,
  cancel: AbortSignal,
) {
  if (!crypto.subtle) throw new Error('Google sign-in requires HTTPS or localhost.')
  const request = crypto.randomUUID()
  const redirectTo = native
    ? nativeCallback
    : new URL('oauth-callback.html?request=' + request, location.href).href
  // Open synchronously from the click, before fetching settings, for mobile browsers.
  const popup = native ? null : window.open('about:blank', '_blank', 'popup,width=500,height=680')
  if (!native && !popup) throw new Error('Allow pop-ups to sign in with Google.')
  const controller = new AbortController()
  const stop = () => controller.abort(new Error('Google sign-in was cancelled.'))
  cancel.addEventListener('abort', stop, { once: true })
  const timer = setTimeout(
    () => controller.abort(new Error('Google sign-in expired. Try again.')),
    180000,
  )
  const signal = controller.signal
  let code: string
  let flowId: string | null
  try {
    if (popup) {
      popup.opener = null
      popup.document.title = 'GiftLoop'
      popup.document.body.textContent = 'Opening Google sign-in…'
    }
    await checkProvider(url, key, signal)
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    })
    if (error) throw error
    flowId = data.flowId ?? null
    code = popup
      ? await webCode(popup, request, data.url, signal)
      : await (await import('./nativeAuth')).nativeCode(nativeCallback, data.url, signal)
  } finally {
    clearTimeout(timer)
    cancel.removeEventListener('abort', stop)
    popup?.close()
  }
  signal.throwIfAborted()
  const { error } = await client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined)
  if (error) throw new Error('Could not complete Google sign-in. Please try again.')
}
