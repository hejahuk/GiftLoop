import { useApp } from '../state'
import { Picture } from '../components/Common'
import { GoogleSignIn } from '../components/GoogleSignIn'
import { DemoAccounts } from '../components/DemoAccounts'
import { ArrowRight, Mail } from 'lucide-react'

export function Welcome() {
  const { data, me, go, open, repo } = useApp()
  const catalog = data.listings
    .filter(
      (l) =>
        l.ownerId !== me.id &&
        l.status === 'active' &&
        !l.mystery &&
        !l.sealed &&
        (!l.terms?.expires || l.terms.expires > Date.now()),
    )
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 4)
  return (
    <>
      <section className="village-account">
        <div>
          <h2>Keep your gifts and swaps</h2>
          <p>
            Sign in before listing to keep access across devices. You can join a live room as a guest.
          </p>
        </div>
        <GoogleSignIn repo={repo} />
        <button className="btn outline" onClick={() => go('profile')}>
          <Mail size={17} />
          Email sign-in
        </button>
      </section>
      <section className="village-catalog">
        <header>
          <h2>Available to swap</h2>
          <button className="back-link" onClick={() => go('explore')}>
            Explore <ArrowRight size={17} />
          </button>
        </header>
        {catalog.length ? (
          <div>
            {catalog.map((l) => (
              <button key={l.id} onClick={() => open({ kind: 'explore', id: l.id })}>
                <Picture src={l.photo} alt="" />
                <span>
                  <b>{l.name}</b>
                  <small>
                    {l.category} · {l.condition}
                  </small>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="muted">
            No active listings yet. Add a gift or start a private village with friends.
          </p>
        )}
      </section>
      {data.demoReady && repo.signInDemo && (
        <details className="sample-profiles">
          <summary>Try sample profiles</summary>
          <DemoAccounts welcome />
        </details>
      )}
    </>
  )
}
