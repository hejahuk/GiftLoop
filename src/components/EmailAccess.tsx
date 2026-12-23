import { useState } from 'react'
import type { Repository, EmailAction } from '../data/types'
import { ErrorNotice, Spinner, useAction } from './Common'
import { Mail } from 'lucide-react'

const labels: Record<EmailAction, string> = {
  login: 'Sign in',
  register: 'Create account',
  forgot: 'Send reset link',
  verify: 'Back to sign in',
  reset: 'Back to sign in',
}

export function EmailAccess({ repo }: { repo: Repository }) {
  const [step, setStep] = useState<EmailAction>('login')
  const [email, setEmail] = useState('')
  const { run, busy, error, setError } = useAction()
  const noticeOnly = step === 'reset' || step === 'verify'
  const action = repo.emailAccess
  if (!action) return null
  return (
    <details className="access">
      <summary>
        <Mail size={17} /> Continue with email
      </summary>
      <form
        className="stack mt-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (noticeOnly) {
            setStep('login')
            return
          }
          const form = new FormData(event.currentTarget)
          void run(async () => {
            const next = await action(
              step,
              email.trim(),
              String(form.get('password') ?? ''),
              '',
            )
            if (next) setStep(next)
          })
        }}
      >
        <label className="field">
          Email address
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
            readOnly={noticeOnly}
          />
        </label>
        {step === 'reset' && (
          <p role="status" className="text-sm muted">
            If an account exists for that email, we sent a password reset link. Check your spam folder if it hasn’t arrived.
          </p>
        )}
        {!noticeOnly && step !== 'forgot' && (
          <label className="field" key={step}>
            Password
            <input
              name="password"
              type="password"
              autoComplete={step === 'login' ? 'current-password' : 'new-password'}
              minLength={step === 'login' ? 1 : 10}
              required
              placeholder={step === 'login' ? '' : 'At least 10 characters'}
            />
          </label>
        )}
        <ErrorNotice error={error} />
        <button disabled={busy} className="btn">
          {busy && <Spinner />}
          {labels[step]}
        </button>
        <div className="flex flex-wrap gap-4 text-sm font-bold">
          {(step === 'login' ? (['register', 'forgot'] as const) : (['login'] as const)).map(
            (k) => (
              <button
                key={k}
                disabled={busy}
                type="button"
                onClick={() => {
                  setStep(k)
                  setError('')
                }}
              >
                {k === 'forgot' ? 'Forgot password?' : k === 'login' ? 'Back to sign in' : labels[k]}
              </button>
            ),
          )}
        </div>
      </form>
    </details>
  )
}
