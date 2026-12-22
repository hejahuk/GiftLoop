import { onOpenUrl } from '@tauri-apps/plugin-deep-link'
import { openUrl } from '@tauri-apps/plugin-opener'

// Only accept an authorization code for the registered callback, never tokens from an intent.
export async function nativeCode(redirectTo: string, url: string, signal: AbortSignal) {
  let stop: (() => void) | undefined
  try {
    return await new Promise<string>((resolve, reject) => {
      signal.throwIfAborted()
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      onOpenUrl((urls) => {
        for (const input of urls) {
          if (input.split(/[?#]/, 1)[0] !== redirectTo) continue
          const callback = new URL(input)
          const code = callback.searchParams.get('code')
          if (code && !callback.searchParams.has('error')) resolve(code)
          else reject(new Error('Google sign-in was cancelled or denied.'))
          return
        }
      })
        .then((unlisten) => {
          if (signal.aborted) return unlisten()
          stop = unlisten
          return openUrl(url)
        })
        .catch(reject)
    })
  } finally {
    stop?.()
  }
}
