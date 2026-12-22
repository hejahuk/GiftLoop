// Run explicitly from a trusted shell. Nothing in the frontend imports this file.
import { pathToFileURL } from 'node:url'

function required(env, field) {
  const value = env[field]?.trim()
  if (!value) throw new Error('Missing ' + field + '. See .env.example.')
  return value
}

function webRedirect(input) {
  const origin = input.trim().replace(/\/$/, '')
  const url = new URL(origin)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    url.origin !== origin ||
    /[*?\[\]{}]/.test(origin.replace('[::1]', '')) ||
    !(url.protocol === 'https:' || (local && url.protocol === 'http:'))
  ) {
    throw new Error('Use an exact HTTPS origin or HTTP localhost in GIFTLOOP_WEB_ORIGINS.')
  }
  return origin + '/oauth-callback.html?request=*'
}

export async function setupGoogle(env, request = fetch) {
  const project = required(env, 'VITE_SUPABASE_URL').match(/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/)
  if (!project) throw new Error('Use your hosted Supabase project URL.')
  const clientId = required(env, 'GOOGLE_CLIENT_ID')
  const secret = required(env, 'GOOGLE_CLIENT_SECRET')
  const token = required(env, 'SUPABASE_ACCESS_TOKEN')
  if (!clientId.endsWith('.apps.googleusercontent.com')) {
    throw new Error('GOOGLE_CLIENT_ID must be the client ID for a Google Web application.')
  }
  const web = required(env, 'GIFTLOOP_WEB_ORIGINS').split(',').map(webRedirect)
  const endpoint = 'https://api.supabase.com/v1/projects/' + project[1] + '/config/auth'
  const call = async (method, body) => {
    const response = await request(endpoint, {
      method,
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    })
    // Never log the response or request body. Both can contain secrets.
    if (!response.ok)
      throw new Error(
        'Supabase Auth configuration ' + method + ' failed (HTTP ' + response.status + ').',
      )
    return response
  }
  const current = await (await call('GET')).json()
  if (current.uri_allow_list !== null && typeof current.uri_allow_list !== 'string')
    throw new Error('Could not read existing redirect URLs.')
  const existing = (current.uri_allow_list ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const redirects = [...new Set([...existing, ...web, 'com.hejahuk.giftloop://auth/callback'])]
  await call('PATCH', {
    external_google_enabled: true,
    external_google_client_id: clientId,
    external_google_secret: secret,
    uri_allow_list: redirects.join(','),
  })
  return project[1]
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  setupGoogle(process.env)
    .then((ref) => console.log('Configured Google sign-in and GiftLoop redirects for ' + ref + '.'))
    .catch((error) => {
      console.error(error.message)
      process.exitCode = 1
    })
}
