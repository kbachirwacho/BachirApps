import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, BarChart3, Coins, ShieldCheck, Sprout } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';

export function AuthGate() {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setSigningIn(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setError(msg);
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-6 py-12">
      <div className="max-w-4xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-emerald-800 mb-3">
              My Broiler Ledger · Farm Cycle &amp; Dual-Currency Workbench
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 mb-4 text-balance">
              Track broiler cycles, separate USD and ZiG ledgers, and benchmark flock growth.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-8">
              Designed for commercial broiler producers operating in dual-currency environments. Keep batch summaries, daily logs, unmerged sales receivables, and feed costs isolated by farm account, backed by breed growth curves and Gemini advisory.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="border border-slate-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm mb-1.5">
                  <Coins className="w-4 h-4 text-emerald-700" />
                  Unmerged USD &amp; ZiG Ledgers
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Track cash, EcoCash, swipe, and credit sales in USD and ZiG independently without distorted blended totals.
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm mb-1.5">
                  <BarChart3 className="w-4 h-4 text-emerald-700" />
                  Breed Growth Benchmarking
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Compare daily weight gain, feed intake, FCR, and mortality against Ross 308, Cobb 500, and Hubbard standards.
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm mb-1.5">
                  <Sprout className="w-4 h-4 text-emerald-700" />
                  Gemini FX &amp; Strategy Engine
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Flag currency mismatch exposure and receive practical broiler efficiency and agribusiness expansion plans.
                </p>
              </div>
              <div className="border border-slate-200 rounded-lg p-4">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm mb-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  Verified Account Isolation
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Every batch, log, sale, and cost record is secured per verified farmer UID under strict server-side rules.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-center">
          <h2 className="text-xl font-semibold text-slate-900 mb-2">Sign in to your farm ledger</h2>
          <p className="text-sm text-slate-600 mb-6">
            Authenticate with your verified Google account to access or start a broiler production cycle.
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleSignIn}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <span>{signingIn ? 'Connecting...' : 'Continue with Google'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <p className="mt-6 text-xs text-slate-500 leading-relaxed">
            Your farm records remain private to your authenticated account. Dual-currency analytics and Gemini AI consultations run over encrypted HTTPS requests.
          </p>
        </div>
      </div>
    </div>
  );
}
