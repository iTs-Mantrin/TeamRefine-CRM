import { Component, ErrorInfo, ReactNode } from 'react'
import { ErrorState } from './empty-state'

interface ErrorBoundaryProps {
  children: ReactNode
  fallback?: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught render error:', error, errorInfo)
  }

  render(): ReactNode {
    if (this.state.hasError) {
      const message = this.state.error?.message ?? 'An unexpected error occurred while rendering this page.'
      return this.props.fallback ?? (
        <div className="mx-auto max-w-2xl p-8">
          <ErrorState message={message} onRetry={() => window.location.reload()} />
          <pre className="mt-4 overflow-auto rounded-lg bg-muted p-4 text-xs text-destructive">{message}</pre>
        </div>
      )
    }
    return this.props.children
  }
}
