import React from 'react';
import {
  AlertCircle,
  ArrowLeft,
  KeyRound,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type { StudentUser } from '../shared/types.ts';

interface AdminLoginPageProps {
  user: StudentUser | null;
  authToken: string | null;
  onAuthenticated: (user: StudentUser, token: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onBackToCalculator: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({
  user,
  authToken,
  onAuthenticated,
  onLogout,
  onBackToCalculator,
}) => {
  const [adminStatus, setAdminStatus] = React.useState<{
    adminConfigured: boolean;
    envPasscodeConfigured: boolean;
    canClaimInitialAdmin: boolean;
    isAdmin: boolean;
  } | null>(null);
  const [mode, setMode] = React.useState<'login' | 'setup'>('login');

  const [name, setName] = React.useState('');
  const [usn, setUsn] = React.useState('ADMIN001');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [passcode, setPasscode] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  const safeFetchJson = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await fetch(input, init);
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error(
        text.trim().startsWith('<')
          ? 'Server error or endpoint not found (HTML response received).'
          : text || `HTTP error ${res.status}`
      );
    }
    if (!res.ok) {
      throw new Error(String(data.error || `HTTP error ${res.status}`));
    }
    return data;
  };

  const loadStatus = React.useCallback(async () => {
    try {
      const data = await safeFetchJson('/api/admin/status', {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      });
      setAdminStatus(data as {
        adminConfigured: boolean;
        envPasscodeConfigured: boolean;
        canClaimInitialAdmin: boolean;
        isAdmin: boolean;
      });
      if ((data as { canClaimInitialAdmin?: boolean }).canClaimInitialAdmin) {
        setMode('setup');
      }
    } catch {
      // ignore transient error
    }
  }, [authToken]);

  React.useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint =
        mode === 'login' ? '/api/admin/auth/login' : '/api/admin/auth/setup';
      const payload =
        mode === 'login'
          ? { email, password }
          : { name, usn, email, password, passcode };

      const data = await safeFetchJson(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      await onAuthenticated(
        (data as { user: StudentUser }).user,
        (data as { token: string }).token
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach the server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const setupLocked =
    adminStatus !== null &&
    !adminStatus.canClaimInitialAdmin &&
    !adminStatus.envPasscodeConfigured;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between px-4 py-8 sm:px-6 lg:px-8">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={onBackToCalculator}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-700 mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to GradeWise Student Calculator
        </button>

        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-200 bg-slate-900 text-white">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-blue-200">
                  GradeWise VTU Administration
                </div>
                <h1 className="font-display text-lg font-bold">
                  Administrator Portal Sign In
                </h1>
              </div>
            </div>
          </div>

          {user && user.role !== 'ADMIN' ? (
            <div className="p-6 space-y-4">
              <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                <div className="text-xs text-red-900 space-y-1">
                  <div className="font-bold text-sm">Access Denied — Administrator Required</div>
                  <p>
                    You are currently signed in as <span className="font-semibold">{user.name}</span>{' '}
                    ({user.email}) with role <span className="font-mono font-bold">STUDENT</span>.
                    Normal student accounts cannot access or modify the VTU syllabus database.
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out &amp; Use Admin Account
                </button>
                <button
                  type="button"
                  onClick={onBackToCalculator}
                  className="flex-1 inline-flex items-center justify-center h-10 px-4 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Return to Calculator
                </button>
              </div>
            </div>
          ) : (
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-1.5 ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Admin Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('setup');
                    setError(null);
                  }}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors inline-flex items-center justify-center gap-1.5 ${
                    mode === 'setup'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Create Admin
                </button>
              </div>

              {adminStatus?.canClaimInitialAdmin && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 leading-relaxed">
                  <span className="font-semibold">First-Run Setup Available:</span> No
                  administrator account exists yet. Create the primary GradeWise administrator
                  account below to lock down setup and manage the VTU database.
                </div>
              )}

              {mode === 'setup' && setupLocked && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-xs text-amber-900">
                  <KeyRound className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Administrator Setup Locked</div>
                    <p className="mt-0.5">
                      An administrator account is already registered. Sign in with your
                      administrator credentials, or set{' '}
                      <code className="font-mono bg-amber-100 px-1 rounded">
                        GRADEWISE_ADMIN_PASSCODE
                      </code>{' '}
                      in server environment variables to authorize additional administrators.
                    </p>
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs font-medium text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'setup' && !setupLocked && (
                  <>
                    <div>
                      <label
                        htmlFor="admin-name"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Administrator Name
                      </label>
                      <input
                        id="admin-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g., Dr. Kavitha Rao"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="admin-id-code"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Staff / Admin ID
                      </label>
                      <input
                        id="admin-id-code"
                        type="text"
                        value={usn}
                        onChange={(e) => setUsn(e.target.value)}
                        placeholder="ADMIN001"
                        className="w-full h-10 px-3 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </>
                )}

                {(!setupLocked || mode === 'login') && (
                  <>
                    <div>
                      <label
                        htmlFor="admin-email"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Administrator Email
                      </label>
                      <input
                        id="admin-email"
                        type="email"
                        required
                        autoComplete="username"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@institution.edu.in"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-password"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Password
                      </label>
                      <input
                        id="admin-password"
                        type="password"
                        required
                        minLength={8}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    {mode === 'setup' && adminStatus?.envPasscodeConfigured && (
                      <div>
                        <label
                          htmlFor="admin-passcode"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          Server Admin Passcode (GRADEWISE_ADMIN_PASSCODE)
                        </label>
                        <input
                          id="admin-passcode"
                          type="password"
                          required
                          value={passcode}
                          onChange={(e) => setPasscode(e.target.value)}
                          placeholder="Enter configured server passcode"
                          className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full h-11 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors"
                    >
                      {loading
                        ? 'Authenticating...'
                        : mode === 'login'
                          ? 'Sign In to Admin Dashboard'
                          : 'Create Administrator Account'}
                    </button>
                  </>
                )}
              </form>
            </div>
          )}
        </div>
      </div>

      <footer className="text-center text-xs text-slate-500 mt-8">
        Protected by server-side role verification &amp; scrypt credential hashing.
      </footer>
    </div>
  );
};
