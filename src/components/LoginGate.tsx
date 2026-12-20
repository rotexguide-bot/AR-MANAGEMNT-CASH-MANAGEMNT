import React, { useState } from 'react';
import {
  Lock,
  ShieldCheck,
  Clock,
  Ban,
  ArrowRight,
  Database,
  Sun,
  Moon,
  Eye,
  EyeOff,
  Loader2,
} from 'lucide-react';
import { AppUser, SyncConfig } from '../types';
import { isLiveSheetsEnabled, loginApi, registerApi } from '../lib/api';
import { GoogleSignInButton } from './GoogleSignInButton';

interface LoginGateProps {
  config: SyncConfig;
  darkMode: boolean;
  cloudAuthBusy?: boolean;
  cloudPendingUser?: AppUser | null;
  cloudBlocked?: boolean;
  onGoogleCloudLogin?: () => Promise<void>;
  onRefreshCloudStatus?: () => Promise<void>;
  onClearCloudStatus?: () => void;
  onToggleDark: () => void;
  onAuthenticated: (user: AppUser, sessionToken: string) => void;
  onOpenSyncSetup: () => void;
}

type AuthScreen = 'login' | 'register' | 'pending' | 'blocked';

export const LoginGate: React.FC<LoginGateProps> = ({
  config,
  darkMode,
  cloudAuthBusy = false,
  cloudPendingUser = null,
  cloudBlocked = false,
  onGoogleCloudLogin,
  onRefreshCloudStatus,
  onClearCloudStatus,
  onToggleDark,
  onAuthenticated,
  onOpenSyncSetup,
}) => {
  const [screen, setScreen] = useState<AuthScreen>('login');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingUser, setPendingUser] = useState<AppUser | null>(null);

  const effectiveScreen: AuthScreen = cloudBlocked
    ? 'blocked'
    : cloudPendingUser
    ? 'pending'
    : screen;
  const shownPendingUser = cloudPendingUser || pendingUser;

  const isLive = isLiveSheetsEnabled(config);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await loginApi(config, identifier, pin);
      if (!res.ok) {
        if (res.code === 'PENDING') {
          setPendingUser(res.data?.user || null);
          setScreen('pending');
          return;
        }
        if (res.code === 'BLOCKED') {
          setScreen('blocked');
          return;
        }
        setError(res.error || 'Unable to sign in.');
        return;
      }
      if (res.data?.user && res.data?.sessionToken) {
        onAuthenticated(res.data.user, res.data.sessionToken);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await registerApi(config, name, identifier, pin);
      if (!res.ok) {
        setError(res.error || 'Could not submit access request.');
        return;
      }
      setPendingUser(res.data?.user || null);
      setScreen('pending');
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (email: string, demoPin: string) => {
    setIdentifier(email);
    setPin(demoPin);
    setError('');
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-[#070C17] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top bar: single clean line */}
      <header className="flex items-center justify-between gap-8 px-6 lg:px-10 py-4 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0A1120]">
        <div className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          Bhagwati AR &amp; Cash Management
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <button
            type="button"
            onClick={onOpenSyncSetup}
            className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            {isLive ? 'Google Sheet Connected' : 'Connect Google Sheet'}
          </button>
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main split content */}
      <main className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
          {/* Left narrative column */}
          <div className="lg:col-span-6 space-y-8">
            <div className="space-y-4">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                {config.businessName} · Receivables &amp; Cash Control
              </p>
              <h1
                className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white leading-tight"
                style={{ textWrap: 'balance' }}
              >
                Every rupee overdue, every cash entry, under owner approval.
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-lg">
                Track showroom and wholesale receivables with live ageing buckets, daily cash-in-hand reconciliation, and one-click WhatsApp reminders backed directly by your Google Sheet.
              </p>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-6 grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Sheet-Backed DB</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Real-time sync via Apps Script with full audit history.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">Strict Owner RBAC</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Admin, Editor, and Viewer gates verified on every request.
                </p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">WhatsApp Recovery</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Polite English &amp; Hindi reminders in one click.
                </p>
              </div>
            </div>
          </div>

          {/* Right auth card */}
          <div className="lg:col-span-6">
            <div className="bg-white dark:bg-[#0E1626] border border-slate-200 dark:border-slate-800/90 rounded-xl p-6 sm:p-8 shadow-xl max-w-md mx-auto w-full">
              {effectiveScreen === 'pending' && (
                <div className="space-y-5 text-center py-4">
                  <div className="mx-auto w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-950/60 flex items-center justify-center">
                    <Clock className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                      Access Pending
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      Waiting for Owner Approval. Your account
                      {shownPendingUser ? ` (${shownPendingUser.emailOrUsername})` : ''} has been registered with status <span className="font-mono font-medium text-amber-700 dark:text-amber-400">PENDING</span>.
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                      Ask the business Owner (Admin) to approve your request and assign a Viewer or Editor role inside Users &amp; Access.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {cloudPendingUser && onRefreshCloudStatus && (
                      <button
                        type="button"
                        disabled={cloudAuthBusy}
                        onClick={onRefreshCloudStatus}
                        className="w-full py-2.5 px-4 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {cloudAuthBusy ? 'Checking...' : 'Check Approval Status'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onClearCloudStatus?.();
                        setScreen('login');
                        setError('');
                      }}
                      className="w-full py-2.5 px-4 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      Back to Sign In
                    </button>
                  </div>
                </div>
              )}

              {effectiveScreen === 'blocked' && (
                <div className="space-y-5 text-center py-4">
                  <div className="mx-auto w-12 h-12 rounded-full bg-rose-50 dark:bg-rose-950/60 flex items-center justify-center">
                    <Ban className="w-6 h-6 text-rose-600 dark:text-rose-400" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                      Account Blocked
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      Your access has been disabled by the Owner. Please contact your Administrator if this is unexpected.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClearCloudStatus?.();
                      setScreen('login');
                      setError('');
                    }}
                    className="w-full py-2.5 px-4 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </div>
              )}

              {(effectiveScreen === 'login' || effectiveScreen === 'register') && (
                <div className="space-y-5">
                  {onGoogleCloudLogin && (
                    <div className="space-y-2.5 pb-4 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          Live Shared Team Access
                        </span>
                        <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                          Firebase Cloud (Free)
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        Sign in with Google to save &amp; sync every entry live across all devices. New users stay Pending until Owner approves.
                      </p>
                      <GoogleSignInButton
                        onClick={onGoogleCloudLogin}
                        loading={cloudAuthBusy}
                        label={cloudAuthBusy ? 'Signing in...' : 'Sign in with Google (Live Sync)'}
                        className="w-full"
                      />
                    </div>
                  )}
                  {/* Segmented toggle */}
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setScreen('login');
                        setError('');
                      }}
                      className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        screen === 'login'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setScreen('register');
                        setError('');
                      }}
                      className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        screen === 'register'
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Request Access
                    </button>
                  </div>

                  <div>
                    <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                      {screen === 'login' ? 'Sign in to Bhagwati AR & Cash Management' : 'Request team access'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {screen === 'login'
                        ? isLive
                          ? 'Verified directly against your Google Sheet App_Users tab.'
                          : 'Running in local Demo Mode. Connect your Google Sheet anytime.'
                        : 'New accounts remain PENDING until approved by the Owner.'}
                    </p>
                  </div>

                  <form onSubmit={screen === 'login' ? handleLogin : handleRegister} className="space-y-4">
                    {screen === 'register' && (
                      <div className="space-y-1.5">
                        <label
                          htmlFor="auth-name"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          Full Name
                        </label>
                        <input
                          id="auth-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g., Suresh Gupta"
                          className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                        />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label
                        htmlFor="auth-identifier"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Email or Username
                      </label>
                      <input
                        id="auth-identifier"
                        type="text"
                        required
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="owner@khataflow.in"
                        className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="auth-pin"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        PIN / Password
                      </label>
                      <div className="relative">
                        <input
                          id="auth-pin"
                          type={showPin ? 'text' : 'password'}
                          required
                          minLength={4}
                          autoComplete={screen === 'login' ? 'current-password' : 'new-password'}
                          value={pin}
                          onChange={(e) => setPin(e.target.value)}
                          placeholder="Enter your PIN or password"
                          className="w-full px-3.5 py-2.5 pr-10 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPin((v) => !v)}
                          aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {error && (
                      <div
                        role="alert"
                        className="text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg px-3 py-2"
                      >
                        {error}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      {loading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : screen === 'login' ? (
                        <Lock className="w-4 h-4" />
                      ) : (
                        <ShieldCheck className="w-4 h-4" />
                      )}
                      {screen === 'login' ? 'Sign In' : 'Submit Access Request'}
                      {!loading && <ArrowRight className="w-4 h-4" />}
                    </button>
                  </form>

                  {/* Demo mode credential helpers */}
                  {!isLive && screen === 'login' && (
                    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Quick-fill demo role to preview permissions:
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => fillDemo('owner@khataflow.in', '2468')}
                          className="px-2 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          Admin
                        </button>
                        <button
                          type="button"
                          onClick={() => fillDemo('accounts@khataflow.in', '1234')}
                          className="px-2 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          Editor
                        </button>
                        <button
                          type="button"
                          onClick={() => fillDemo('auditor@khataflow.in', '1111')}
                          className="px-2 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          Viewer
                        </button>
                      </div>
                      <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                        Admin: owner@khataflow.in / 2468 · Editor: accounts@khataflow.in / 1234
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
