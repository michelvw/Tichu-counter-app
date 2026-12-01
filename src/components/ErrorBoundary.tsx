import React from "react";

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || "An unexpected error occurred.",
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("Uncaught application error:", error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-bg text-ink flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-surface border border-line p-6 space-y-4 text-center shadow-sm">
            <h1 className="text-xl font-bold text-ink">Something went wrong</h1>
            <p className="text-sm text-ink-muted">{this.state.errorMessage}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-12 rounded-xl bg-brand text-on-brand font-bold px-4 py-2.5 cursor-pointer hover:bg-brand-strong transition-colors"
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
