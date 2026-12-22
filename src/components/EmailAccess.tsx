import { useState } from 'react'
import type { Repository, EmailAction } from '../data/types'
import { ErrorNotice, Spinner, useAction } from './Common'
import { Mail } from 'lucide-react'

const labels = {
  login: 'Sign in',
  register: 'Create account',
  forgot: 'Send reset code',
  verify: 'Verify email',
  reset: 'Set new password',
}
export function EmailAccess({ repo }: { repo: Repository }) {
  const [step, setStep] = useState<EmailAction>('login')
  const [email, setEmail] = useState('')
  const { run, busy, error, setError } = useAction()
  const code = step === 'verify' || step === 'reset'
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
          const form = new FormData(event.currentTarget)
          void run(async () => {
            const next = await action(
              step,
              email.trim(),
              String(form.get('password') ?? ''),
              String(form.get('code') ?? '').trim(),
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
            readOnly={code}
          />
        </label>
        {code && (
          <>
            <p role="status" className="text-sm muted">
              Enter the code from your email. Check your spam folder if it hasn’t arrived.
            </p>
            <label className="field">
              Email code
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                name="code"
                minLength={6}
                maxLength={10}
                required
              />
            </label>
          </>
        )}
        {step !== 'verify' && step !== 'forgot' && (
          <label className="field" key={step}>
            {step === 'reset' ? 'New password' : 'Password'}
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
          {(step === 'login' ? (['register', 'forgot', 'verify'] as const) : (['login'] as const)).map(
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
