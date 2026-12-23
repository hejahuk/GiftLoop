const REQUIRED_FIREBASE_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
] as const

export function checkPublicConfig(env: Record<string, string | undefined>) {
  if (
    Object.keys(env).some(
      (k) =>
        k.startsWith('VITE_') &&
        env[k] &&
        /(SECRET|PASSWORD|SERVICE_ROLE|ACCESS_TOKEN|PRIVATE_KEY)/i.test(k),
    )
  ) {
    throw Error('Remove private values from VITE_ settings before building.')
  }

  const values = REQUIRED_FIREBASE_KEYS.map((k) => env[k]?.trim() ?? '')
  const present = values.filter(Boolean).length
  if (present === 0) return

  if (present !== REQUIRED_FIREBASE_KEYS.length) {
    throw Error(
      'Configure all Firebase public settings together (VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID).',
    )
  }

  const projectId = env.VITE_FIREBASE_PROJECT_ID!.trim()
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) {
    throw Error('Invalid Firebase project ID.')
  }

  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN!.trim()
  if (/[/?#@]/.test(authDomain) || !authDomain.includes('.')) {
    throw Error('Invalid Firebase auth domain.')
  }

  const storageBucket = env.VITE_FIREBASE_STORAGE_BUCKET?.trim()
  if (storageBucket && (/[/?#@]/.test(storageBucket) || !storageBucket.includes('.'))) {
    throw Error('Invalid Firebase storage bucket.')
  }
}
