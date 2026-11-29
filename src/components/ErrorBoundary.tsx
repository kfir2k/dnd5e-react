import { Component, type ReactNode } from 'react';

/** One broken panel must never take the whole sheet (or the player's unsaved edits) down with it. */
export class ErrorBoundary extends Component<{ what: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel" role="alert">
        <h2>Something went wrong</h2>
        <p className="prep-note">{`${this.props.what} could not be shown (${this.state.error.message}). Your character is safe — back it up from Settings, then try again.`}</p>
        <button type="button" className="add-btn" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    );
  }
}
