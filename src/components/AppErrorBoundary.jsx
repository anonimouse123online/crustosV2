import React from 'react';
import { Button } from '@/components/ui/button';

export default class AppErrorBoundary extends React.Component {
  state = { error: null };

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) {
      console.error('[Crustos ERP] React render error:', error);
      console.error('[Crustos ERP] Component stack:', info?.componentStack || '(unavailable)');
    }
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <main role="alert" className="flex min-h-screen items-center justify-center bg-background p-6">
        <section className="w-full max-w-lg space-y-4 rounded-lg border bg-card p-6 text-card-foreground shadow-sm">
          <h1 className="text-xl font-semibold">This page could not be displayed</h1>
          <p className="text-sm text-muted-foreground">Your session and data are unchanged. Try rendering the page again, or return to the previous route.</p>
          <div className="flex gap-2">
            <Button onClick={() => this.setState({ error: null })}>Try again</Button>
            <Button variant="outline" onClick={() => window.location.assign('/')}>Go to Dashboard</Button>
          </div>
        </section>
      </main>
    );
  }
}
