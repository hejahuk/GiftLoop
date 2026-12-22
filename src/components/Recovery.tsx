import { Component, type ReactNode } from 'react'

export class Recovery extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="frame main stack" role="alert">
        <h1>GiftLoop couldn’t display this view</h1>
        <p>Reload to reconnect. Unsaved changes and temporary demo edits will be lost.</p>
        <button
          className="btn"
          onClick={() => {
            location.hash = 'items'
            location.reload()
          }}
        >
          Reload My Items
        </button>
      </main>
    )
  }
}
