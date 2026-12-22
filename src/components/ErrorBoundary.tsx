import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { parseReadableError } from '../firebase';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      const readable = parseReadableError(this.state.error);
      return (
        <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-surface border border-line rounded-xl p-8 text-center shadow-sm">
            <div className="mx-auto w-12 h-12 rounded-full bg-crimson-tint flex items-center justify-center text-crimson">
              <AlertTriangle className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-serif text-2xl font-semibold text-ink">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-ink-muted leading-relaxed">
              {readable}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-navy hover:bg-navy-deep rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Reload application</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
