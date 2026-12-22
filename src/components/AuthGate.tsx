import { useState } from 'react';
import { AlertCircle, BookOpen, CheckCircle2, Play, Shield } from 'lucide-react';
import {
  isFirebaseConfigured,
  parseReadableError,
  signInWithGoogle,
} from '../firebase';
import { AppFooter } from './AppFooter';

interface AuthGateProps {
  connectionStatus: 'checking' | 'online' | 'offline' | 'unconfigured';
  onOpenDemo?: () => void;
  onOpenGuide?: () => void;
}

export function AuthGate({ connectionStatus, onOpenDemo, onOpenGuide }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(parseReadableError(err));
    } finally {
      setSigningIn(false);
    }
  };

  if (!isFirebaseConfigured || connectionStatus === 'unconfigured') {
    return (
      <div className="min-h-screen bg-canvas flex flex-col">
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-2xl w-full bg-surface border border-line rounded-xl p-8 sm:p-10 shadow-sm">
            <div className="flex items-center gap-3 text-navy">
              <AlertCircle className="w-6 h-6 shrink-0" aria-hidden="true" />
              <h1 className="font-serif text-2xl font-semibold">
                Firebase Configuration Required
              </h1>
            </div>
            <p className="mt-3 text-sm text-ink-muted leading-relaxed">
              Cloud synchronisation is not active because Firebase credentials are missing.
              This application does not simulate database operations or fall back to browser
              storage for official church records.
            </p>
            <ol className="mt-5 space-y-2.5 text-sm text-ink list-decimal pl-5 leading-relaxed">
              <li>Provision a Firebase project with Cloud Firestore and Google Authentication enabled.</li>
              <li>Populate <code className="font-mono text-xs bg-surface-subtle px-1.5 py-0.5 rounded">firebase-applet-config.json</code> with your project credentials and <code className="font-mono text-xs bg-surface-subtle px-1.5 py-0.5 rounded">firestoreDatabaseId</code>.</li>
              <li>Deploy the rules in <code className="font-mono text-xs bg-surface-subtle px-1.5 py-0.5 rounded">firestore.rules</code>.</li>
              <li>Reload this application to sign in and complete initial setup.</li>
            </ol>
          </div>
        </div>
        <AppFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <div className="flex-1 flex flex-col lg:flex-row">
      {/* Left institutional navy panel */}
      <div className="lg:w-[46%] bg-navy text-white px-8 py-12 lg:px-14 lg:py-16 flex flex-col justify-between">
        <div>
          <div className="inline-flex items-center gap-2.5 text-gold text-xs font-semibold tracking-[0.16em] uppercase">
            <Shield className="w-4 h-4" aria-hidden="true" />
            <span>Annual Programme Governance · 2027</span>
          </div>
          <h1 className="mt-6 font-serif text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight leading-[1.1] text-balance">
            RCI Congregational Annual Programme Planner
          </h1>
          <p className="mt-5 text-sm sm:text-base text-white/80 leading-relaxed max-w-md">
            Unified planning system coordinating the annual church calendar across RCI
            National Leadership, Rangano Huru units, and Local Congregations.
          </p>
        </div>

        <div className="mt-10 pt-8 border-t border-white/15 space-y-4">
          <div className="text-xs font-semibold tracking-[0.14em] uppercase text-gold">
            Authority Hierarchy
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="font-semibold text-white">01. National</div>
              <div className="text-xs text-white/70 mt-1">
                Establishes & publishes the official 2027 Master Programme.
              </div>
            </div>
            <div>
              <div className="font-semibold text-white">02. Rangano Huru</div>
              <div className="text-xs text-white/70 mt-1">
                Develops regional plans within the national calendar.
              </div>
            </div>
            <div>
              <div className="font-semibold text-white">03. Congregations</div>
              <div className="text-xs text-white/70 mt-1">
                Plans local activities aligned with Rangano Huru dates.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right white sign-in panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-surface border border-line rounded-xl p-8 sm:p-10 shadow-xs">
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
            Sign in to workspace
          </h2>
          <p className="mt-2 text-sm text-ink-muted leading-relaxed">
            Use your Google account to access published programmes and role-based planning
            tools. All records are securely stored in Cloud Firestore.
          </p>

          {connectionStatus === 'offline' && (
            <div className="mt-5 p-3.5 rounded-lg bg-amber-tint border border-gold-border text-xs text-amber-warn leading-relaxed">
              Unable to reach Cloud Firestore. Verify your network connection and Firebase
              configuration before signing in.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-5 p-3.5 rounded-lg bg-crimson-tint border border-red-200 text-xs text-crimson leading-relaxed"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleSignIn}
            className="mt-7 w-full inline-flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-navy hover:bg-navy-deep disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1H12v2.98h5.38c-.23 1.24-.94 2.29-1.99 2.99v2.48h3.22c1.89-1.74 2.98-4.3 2.98-7.32 0-.69-.06-1.36-.24-1.13z"
                opacity="0.9"
              />
              <path
                fill="currentColor"
                d="M12 22c2.7 0 4.96-.9 6.61-2.45l-3.22-2.48c-.9.6-2.04.96-3.39.96-2.61 0-4.82-1.76-5.61-4.13H3.07v2.56C4.71 19.72 8.09 22 12 22z"
                opacity="0.75"
              />
              <path
                fill="currentColor"
                d="M6.39 13.9A6.01 6.01 0 0 1 6.07 12c0-.66.11-1.3.32-1.9V7.54H3.07A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.07 4.46l3.32-2.56z"
                opacity="0.6"
              />
              <path
                fill="currentColor"
                d="M12 5.97c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 2.98 14.7 2 12 2 8.09 2 4.71 4.28 3.07 7.54l3.32 2.56c.79-2.37 3-4.13 5.61-4.13z"
                opacity="0.95"
              />
            </svg>
            <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          {onOpenDemo && (
            <button
              type="button"
              onClick={onOpenDemo}
              className="mt-3 w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-navy bg-gold-tint border border-gold-border hover:bg-amber-100 rounded-lg transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 text-gold-deep" aria-hidden="true" />
              <span>Run Scheduling Demo (Sample Data)</span>
            </button>
          )}

          {onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              className="mt-2.5 w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-ink bg-surface border border-line-strong hover:bg-surface-subtle rounded-lg transition-colors cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-navy" aria-hidden="true" />
              <span>How to Use This App</span>
            </button>
          )}

          <div className="mt-6 pt-5 border-t border-line space-y-2 text-xs text-ink-muted">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-cong shrink-0 mt-0.5" aria-hidden="true" />
              <span>New accounts start as General Member / Viewer until assigned an administrative role by the National Administrator.</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-cong shrink-0 mt-0.5" aria-hidden="true" />
              <span>Google sign-in is configured out of the box with Firebase Authentication.</span>
            </div>
          </div>
        </div>
      </div>
      </div>
      <AppFooter />
    </div>
  );
}
