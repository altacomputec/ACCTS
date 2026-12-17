import React, { useState } from 'react';
import { apiFetch, setSessionToken } from '../lib/api';
import type { AuthStatus, AuthUser } from '../types/platform';
import { ShieldCheck, ArrowRight, Building2, LockKeyhole, KeyRound } from 'lucide-react';

interface AuthGateProps {
  authStatus: AuthStatus;
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ authStatus, onAuthenticated }) => {
  const [mode, setMode] = useState<'claim' | 'signin' | 'register'>(
    authStatus.adminClaimed ? 'signin' : 'claim'
  );
  const [email, setEmail] = useState(authStatus.adminClaimed ? '' : 'admin@stratum.cloud');
  const [fullName, setFullName] = useState(authStatus.adminClaimed ? '' : 'Platform Executive');
  const [password, setPassword] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [industry, setIndustry] = useState('Financial Services');
  const [country, setCountry] = useState('United States');
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mfaChallengeToken) {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/auth/mfa/challenge', {
          method: 'POST',
          body: JSON.stringify({ mfaChallengeToken, code: mfaCode }),
        });
        setSessionToken(res.token);
        onAuthenticated(res.user);
        return;
      }

      if (mode === 'claim') {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/auth/claim-admin', {
          method: 'POST',
          body: JSON.stringify({ email, fullName, password }),
        });
        setSessionToken(res.token);
        onAuthenticated(res.user);
      } else if (mode === 'signin') {
        const res = await apiFetch<{
          token?: string;
          user?: AuthUser;
          mfaRequired?: boolean;
          mfaChallengeToken?: string;
        }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        if (res.mfaRequired && res.mfaChallengeToken) {
          setMfaChallengeToken(res.mfaChallengeToken);
          setMfaCode('');
          return;
        }
        if (res.token && res.user) {
          setSessionToken(res.token);
          onAuthenticated(res.user);
        }
      } else {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/auth/register-customer', {
          method: 'POST',
          body: JSON.stringify({ organizationName, industry, country, fullName, email, password }),
        });
        setSessionToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 bg-white border border-[#DCE5EF] rounded-xl overflow-hidden">
        {/* Left Brand Panel */}
        <div className="lg:col-span-5 bg-[#14422B] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="bg-white rounded-xl p-3 inline-flex items-center justify-center shadow-sm">
              <img
                src="/assets/aistudio/image_2b3d0558.png"
                alt="AACTS — Alta-Africom Cloud Technology Service"
                referrerPolicy="no-referrer"
                className="h-11 w-auto object-contain"
              />
            </div>

            <h1 className="mt-8 text-2xl font-semibold tracking-tight leading-snug text-white">
              Intelligent AI Cloud Services &amp; Token Commerce
            </h1>
            <p className="mt-3 text-sm text-emerald-50/85 leading-relaxed">
              Unified operating platform for commercial AI model routing, metered token billing, demand forecasting, dynamic pricing governance, and GPU capacity management.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-[#1F5D3D] space-y-3 text-xs text-emerald-50/85">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#6FCF97] shrink-0 mt-0.5" />
              <span>Multi-layer agent security with MFA, RBAC, AES-256-GCM encryption, threat detection, and failover control.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Building2 className="w-4 h-4 text-[#6EC1FF] shrink-0 mt-0.5" />
              <span>Strict multi-tenant isolation separating enterprise staff and customer portal accounts.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <LockKeyhole className="w-4 h-4 text-[#6FCF97] shrink-0 mt-0.5" />
              <span>Synthetic demonstration dataset pre-loaded across 8 multi-segment organizations.</span>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-7 p-8 sm:p-10">
          {!mfaChallengeToken && (
            <div className="flex items-center gap-1 p-1 bg-[#EFF4F9] rounded-lg mb-6">
              {!authStatus.adminClaimed && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('claim');
                    setError(null);
                  }}
                  className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'claim' ? 'bg-white text-[#0068B7] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Initial Admin Setup
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'signin' ? 'bg-white text-[#0068B7] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`flex-1 py-2 px-3 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'bg-white text-[#0068B7] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Customer Sign Up
              </button>
            </div>
          )}

          <h2 className="text-lg font-semibold text-[#0A1929]">
            {mfaChallengeToken
              ? 'Multi-Factor Authentication Required'
              : mode === 'claim'
                ? 'Claim Super Administrator Workspace'
                : mode === 'signin'
                  ? 'Sign in to AACTS Cloud Platform'
                  : 'Register Customer Portal Organization'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {mfaChallengeToken
              ? `Enter the 6-digit authenticator code or one-time backup code for ${email}.`
              : mode === 'claim'
                ? 'Set your primary administrator password to initialize RBAC governance and enter the console.'
                : mode === 'signin'
                  ? 'Access the executive console or your tenant customer portal.'
                  : 'Self-service onboarding with $100 starter sandbox credit and isolated API keys.'}
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mfaChallengeToken ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Authenticator TOTP or Backup Code
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      autoFocus
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value)}
                      placeholder="123456 or XXXX-XXXX"
                      className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-[#CBD7E6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0068B7]"
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMfaChallengeToken(null);
                      setMfaCode('');
                      setError(null);
                    }}
                    className="px-4 py-2.5 border border-[#CBD7E6] text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0068B7] text-white text-sm font-medium rounded-lg hover:bg-[#005291] disabled:opacity-50"
                  >
                    <span>{loading ? 'Verifying MFA...' : 'Verify & Sign In'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <>
                {mode === 'register' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Organization Name</label>
                      <input
                        type="text"
                        required
                        value={organizationName}
                        onChange={(e) => setOrganizationName(e.target.value)}
                        placeholder="Acme Intelligence Labs"
                        className="w-full px-3 py-2 text-sm border border-[#CBD7E6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0068B7]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Industry</label>
                        <input
                          type="text"
                          value={industry}
                          onChange={(e) => setIndustry(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-[#CBD7E6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0068B7]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
                        <input
                          type="text"
                          value={country}
                          onChange={(e) => setCountry(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-[#CBD7E6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0068B7]"
                        />
                      </div>
                    </div>
                  </>
                )}

                {(mode === 'claim' || mode === 'register') && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full px-3 py-2 text-sm border border-[#CBD7E6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0068B7]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Work Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full px-3 py-2 text-sm border border-[#CBD7E6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0068B7]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Password {mode !== 'signin' && <span className="text-slate-400">(minimum 8 characters)</span>}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={mode === 'signin' ? 1 : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter secure password"
                    className="w-full px-3 py-2 text-sm border border-[#CBD7E6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0068B7]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0068B7] text-white text-sm font-medium rounded-lg hover:bg-[#005291] disabled:opacity-50 transition-colors"
                >
                  <span>
                    {loading
                      ? 'Verifying...'
                      : mode === 'claim'
                        ? 'Claim Admin & Launch Platform'
                        : mode === 'signin'
                          ? 'Sign In'
                          : 'Create Customer Account'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
