import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { getQuotaUpgradeUrl, isQuotaExceededError } from '../lib/firebase';
import { btnPrimary } from './ui';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuota: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', isQuota: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const isQuota = isQuotaExceededError(error);
    let message = error?.message || 'Something went wrong while syncing data.';
    if (message.startsWith('{') && message.includes('operationType')) {
      try {
        const parsed = JSON.parse(message) as { error?: string; path?: string };
        message = parsed.error || message;
      } catch {
        // leave message as-is
      }
    }
    return { hasError: true, message, isQuota };
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen bg-bg px-4 py-12">
        <div className="card-shadow mx-auto max-w-[440px] rounded-[20px] bg-white p-6 text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-[14px] bg-red-soft text-red">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="m-0 text-[18px] font-extrabold text-ink">
            {this.state.isQuota ? 'Daily cloud limit reached' : 'Could not load app data'}
          </h2>
          <p className="m-0 mt-2 text-[12px] leading-relaxed text-muted">
            {this.state.isQuota
              ? 'The free-tier daily Firestore quota has been reached. Quota resets automatically at midnight Pacific time.'
              : this.state.message}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {this.state.isQuota && (
              <a
                href={getQuotaUpgradeUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className={btnPrimary}
              >
                View quota options
              </a>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 rounded-[12px] border border-line bg-white px-4 py-2.5 text-[12px] font-bold text-navy hover:bg-[#f4f7fa]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reload app
            </button>
          </div>
        </div>
      </div>
    );
  }
}
