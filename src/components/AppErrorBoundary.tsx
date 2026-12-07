import { Component } from "react";
import type { ReactNode } from "react";
export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="app-recovery" role="alert">
        <span className="eyebrow">AYAN / LET'S GET YOU BACK</span>
        <h1>Something interrupted your workspace.</h1>
        <p>
          Reload AYAN to reconnect. Your saved Garage, journeys and comparisons
          are kept in your account. Unsaved inputs may need to be entered again.
        </p>
        <button
          className="button button-yellow"
          onClick={() => window.location.reload()}
        >
          Reload AYAN
        </button>
        <a href="/">Back to AYAN</a>
      </main>
    ) : (
      this.props.children
    );
  }
}
