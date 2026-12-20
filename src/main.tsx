import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('AppErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#070C17',
            color: '#F1F5F9',
            fontFamily: 'system-ui, sans-serif',
            padding: '24px',
          }}
        >
          <div
            style={{
              maxWidth: '480px',
              width: '100%',
              backgroundColor: '#0E1626',
              border: '1px solid #334155',
              borderRadius: '12px',
              padding: '24px',
            }}
          >
            <h1 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 8px' }}>
              Bhagwati AR &amp; Cash Management
            </h1>
            <p style={{ fontSize: '13px', color: '#94A3B8', margin: '0 0 12px' }}>
              The app ran into an unexpected error. Please reload the page to continue.
            </p>
            <pre
              style={{
                fontSize: '11px',
                backgroundColor: '#020617',
                color: '#FDA4AF',
                padding: '10px',
                borderRadius: '8px',
                overflowX: 'auto',
                whiteSpace: 'pre-wrap',
                marginBottom: '16px',
              }}
            >
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                backgroundColor: '#2563EB',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '8px',
                padding: '8px 16px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
