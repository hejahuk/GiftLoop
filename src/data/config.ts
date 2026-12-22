export function checkPublicConfig(env: Record<string, string | undefined>) {
  const url = env.VITE_SUPABASE_URL
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (
    Object.keys(env).some(
      (k) =>
        k.startsWith('VITE_') &&
        env[k] &&
        /(SECRET|PASSWORD|SERVICE_ROLE|ACCESS_TOKEN|PRIVATE_KEY)/i.test(k),
    )
  )
    throw Error('Remove private values from VITE_ settings before building.')
  if (!url && !key) return
  if (!url || !key || !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key))
    throw Error('Configure the Supabase URL and a public sb_publishable_ key together.')
  let endpoint: URL
  try {
    endpoint = new URL(url)
  } catch {
    throw Error('Invalid Supabase origin.')
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
  if (
    (endpoint.protocol !== 'https:' && !(local && endpoint.protocol === 'http:')) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.pathname !== '/'
  )
    throw Error('Use an HTTPS Supabase origin or a local development server.')
}
