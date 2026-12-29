import { Component, type ErrorInfo, type ReactNode } from 'react';
import { tr } from '../i18n/locales';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Unhandled UI error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="lm-error-boundary">
          <h1>{tr('Something went wrong')}</h1>
          <p>{tr('The screen crashed unexpectedly. Reload to continue.')}</p>
          <button
            type="button"
            className="lm-btn lm-btn-primary"
            onClick={() => window.location.reload()}
          >
            {tr('Reload')}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
