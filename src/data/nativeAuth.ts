import { onOpenUrl } from '@tauri-apps/plugin-deep-link'
import { openUrl } from '@tauri-apps/plugin-opener'
import type { SupabaseClient } from '@supabase/supabase-js'

const redirectTo = 'com.hejahuk.giftloop://auth/callback'

// The PKCE verifier stays in this WebView. Never accept tokens from an external intent.
export async function googleInBrowser(client: SupabaseClient) {
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  })
  if (error) throw error
  const browserUrl = data.url
  await new Promise<void>((resolve, reject) => {
    let stop: (() => void) | undefined
    let active = true
    function finish(reason?: unknown) {
      if (!active) return
      active = false
      clearTimeout(timer)
      stop?.()
      if (reason) reject(reason)
      else resolve()
    }
    const timer = setTimeout(() => finish(new Error('Sign-in expired. Please try again.')), 120000)
    onOpenUrl((urls) => {
      for (const input of urls) {
        if (!active || input.split('?')[0] !== redirectTo) continue
        const code = new URL(input).searchParams.get('code')
        if (!code) return finish(new Error('Google sign-in was cancelled.'))
        stop?.()
        client.auth
          .exchangeCodeForSession(code)
          .then(({ error }) => finish(error))
          .catch(finish)
        return
      }
    })
      .then((unlisten) => {
        if (!active) return unlisten()
        stop = unlisten
        return openUrl(browserUrl)
      })
      .catch(finish)
  })
}
