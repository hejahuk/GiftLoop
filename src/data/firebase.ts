import { initializeApp } from 'firebase/app'
import { createFirebaseRepo } from './firestore'

const env = import.meta.env
const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  appId: env.VITE_FIREBASE_APP_ID,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
})
export const firebaseRepo = createFirebaseRepo(
  app,
  env.DEV && env.VITE_FIREBASE_USE_EMULATORS === 'true',
)
