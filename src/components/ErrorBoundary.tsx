// If something breaks while drawing, show what happened and a way out, instead of a blank page.
import { Component, type ErrorInfo, type ReactNode } from 'react'

const SAVE_KEY = 'color-studio/state/v1'

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Color Studio stopped:', error, info.componentStack)
  }

  override render() {
    if (!this.state.error) return this.props.children
    const fresh = () => {
      try { localStorage.removeItem(SAVE_KEY) } catch { /* private mode */ }
      location.hash = ''
      location.reload()
    }
    return (
      <div className="crash" role="alert">
        <div className="dialog glass">
          <h2>Something went wrong</h2>
          <p className="note">Color Studio hit a problem it could not handle: {this.state.error.message}</p>
          <p className="note">Reload to try again. If it happens again, start fresh: this clears the palette the app saved in this browser (files you saved are not touched).</p>
          <div className="actions">
            <button type="button" onClick={fresh}>Start fresh</button>
            <button type="button" className="primary" onClick={() => location.reload()}>Reload</button>
          </div>
        </div>
      </div>
    )
  }
}
