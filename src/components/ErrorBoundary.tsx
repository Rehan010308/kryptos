import { Component, type ReactNode } from 'react';

/** Keeps a crash in one page from blanking the whole hunt. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error('Page crashed:', error);
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 pt-24 text-center">
        <h1 className="text-3xl font-bold tracking-tight">The screen glitched.</h1>
        <p className="mt-3 text-ash">Something broke on this page. Your progress is saved on the server. Reload to continue.</p>
        <button type="button" className="btn btn-primary mt-8" onClick={() => window.location.reload()}>Reload the page</button>
      </div>
    );
  }
}
