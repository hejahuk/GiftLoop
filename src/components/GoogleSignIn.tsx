import { useEffect, useRef } from 'react'
import type { Repository } from '../data/types'
import { ErrorNotice, Spinner, useAction } from './Common'

export function GoogleSignIn({ repo }: { repo: Repository }) {
  const { run, busy, error } = useAction()
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const signIn = repo.signIn
  if (!signIn) return null
  return (
    <div className="flex flex-col items-start gap-2">
      <button
        className="btn outline bg-white"
        disabled={busy}
        onClick={() =>
          run(async () => {
            const controller = new AbortController()
            pending.current = controller
            try {
              await signIn(controller.signal)
            } finally {
              pending.current = null
            }
          })
        }
      >
        {busy ? (
          <Spinner />
        ) : (
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48">
            <path
              fill="#FFC107"
              d="M44 24.5c0-1.5-.1-2.7-.4-4H24v8h11.3C33.6 33 29.2 36 24 36a12 12 0 1 1 8.2-20.8l5.7-5.7A20 20 0 1 0 44 24.5Z"
            />
            <path
              fill="#EA4335"
              d="M6.1 15.1 12.9 20A12 12 0 0 1 32.2 15.2l5.7-5.7A20 20 0 0 0 6.1 15.1Z"
            />
            <path
              fill="#34A853"
              d="M24 44a20 20 0 0 0 13.7-5.3l-6.3-5A12 12 0 0 1 13 28.6l-6.9 5A20 20 0 0 0 24 44Z"
            />
            <path
              fill="#4285F4"
              d="M44 24.5c0-1.5-.1-2.7-.4-4H24v8h11.3a12 12 0 0 1-3.9 5.2l6.3 5C42 34.8 44 30 44 24.5Z"
            />
          </svg>
        )}
        {busy ? 'Waiting for Google…' : 'Sign in with Google'}
      </button>
      {busy && (
        <button className="text-sm underline" onClick={() => pending.current?.abort()}>
          Cancel sign-in
        </button>
      )}
      <ErrorNotice error={error} />
    </div>
  )
}
