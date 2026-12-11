import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  ClipboardList,
  Coins,
  FileSpreadsheet,
  LogOut,
  Menu,
  Plus,
  Receipt,
  Sparkles,
  Sprout,
  X,
} from 'lucide-react';
import { auth } from './lib/firebase';
import {
  ensureUserProfile,
  seedSampleBatch,
  subscribeBatches,
  subscribeBatchSubcollections,
} from './lib/firestoreService';
import { computeBatchAnalytics, formatCurrency } from './lib/broilerCurves';
import type {
  AdvisoryRecord,
  Batch,
  CostRecord,
  DailyLog,
  SaleRecord,
} from './types/broiler';
import { AuthGate } from './components/AuthGate';
import { GrowthBenchmarkCharts } from './components/GrowthBenchmarkCharts';
import { BatchSummaryView } from './components/BatchSummaryView';
import { DailyLogView } from './components/DailyLogView';
import { SalesLedgerView } from './components/SalesLedgerView';
import { CostsLedgerView } from './components/CostsLedgerView';
import { AdvisorStrategiesView } from './components/AdvisorStrategiesView';

type NavSection = 'benchmarks' | 'batch' | 'daily' | 'sales' | 'costs' | 'advisor';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Activity }> = [
  { id: 'benchmarks', label: 'Growth Benchmarks', icon: BarChart3 },
  { id: 'batch', label: 'Batch Summary', icon: ClipboardList },
  { id: 'daily', label: 'Daily Log', icon: Activity },
  { id: 'sales', label: 'Sales (USD & ZiG)', icon: FileSpreadsheet },
  { id: 'costs', label: 'Costs (USD & ZiG)', icon: Receipt },
  { id: 'advisor', label: 'Gemini Advisor & FX', icon: Sparkles },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchesLoading, setBatchesLoading] = useState(true);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [isNewBatchMode, setIsNewBatchMode] = useState(false);

  const [dailyLogs, setDailyLogs] = useState<DailyLog[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [costs, setCosts] = useState<CostRecord[]>([]);
  const [advisories, setAdvisories] = useState<AdvisoryRecord[]>([]);

  const [section, setSection] = useState<NavSection>('benchmarks');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [globalError, setGlobalError] = useState('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        try {
          await ensureUserProfile();
        } catch (err) {
          setGlobalError(err instanceof Error ? err.message : 'Profile setup failed.');
        }
      } else {
        setBatches([]);
        setSelectedBatchId('');
        setBatchesLoading(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    setBatchesLoading(true);
    const unsub = subscribeBatches(
      user.uid,
      (rows) => {
        setBatches(rows);
        setBatchesLoading(false);
        setSelectedBatchId((prev) => {
          if (prev && rows.some((b) => b.id === prev)) return prev;
          return rows[0]?.id ?? '';
        });
      },
      (err) => {
        setGlobalError(err.message);
        setBatchesLoading(false);
      },
    );
    return unsub;
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !selectedBatchId) {
      setDailyLogs([]);
      setSales([]);
      setCosts([]);
      setAdvisories([]);
      return;
    }
    const unsub = subscribeBatchSubcollections(user.uid, selectedBatchId, {
      onDailyLogs: setDailyLogs,
      onSales: setSales,
      onCosts: setCosts,
      onAdvisories: setAdvisories,
      onError: (err) => setGlobalError(err.message),
    });
    return unsub;
  }, [authReady, user, selectedBatchId]);

  const activeBatch = useMemo(
    () => batches.find((b) => b.id === selectedBatchId) ?? null,
    [batches, selectedBatchId],
  );

  const analytics = useMemo(() => {
    if (!activeBatch) return null;
    return computeBatchAnalytics(activeBatch, dailyLogs, sales, costs);
  }, [activeBatch, dailyLogs, sales, costs]);

  const handleLoadSample = async () => {
    setSeeding(true);
    setGlobalError('');
    try {
      const newId = await seedSampleBatch();
      setSelectedBatchId(newId);
      setIsNewBatchMode(false);
      setSection('benchmarks');
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Could not create sample batch.');
    } finally {
      setSeeding(false);
    }
  };

  const handleStartNewBatch = () => {
    setIsNewBatchMode(true);
    setSection('batch');
    setMobileMenuOpen(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-600">Initializing farm workspace...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const sectionLabel =
    NAV_ITEMS.find((item) => item.id === section)?.label ?? 'Dashboard';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              My Broiler Ledger
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 border-b border-slate-100">
            <label className="block text-xs font-medium text-slate-500 mb-1.5">
              Active Farm Cycle
            </label>
            <select
              aria-label="Select broiler cycle"
              value={isNewBatchMode ? '' : selectedBatchId}
              onChange={(e) => {
                setIsNewBatchMode(false);
                setSelectedBatchId(e.target.value);
              }}
              disabled={batches.length === 0}
              className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-50"
            >
              {batches.length === 0 ? (
                <option value="">No cycles yet</option>
              ) : (
                batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchCode} · {b.breed} ({b.status})
                  </option>
                ))
              )}
            </select>
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = section === item.id && !isNewBatchMode;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setIsNewBatchMode(false);
                    setSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-900 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-700' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="text-xs">
            <div className="font-medium text-slate-900 truncate">
              {user.displayName || 'Farm Manager'}
            </div>
            <div className="text-slate-500 truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary CTA on right */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>Cycles</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="text-slate-700 font-medium">
                {isNewBatchMode ? 'New Cycle' : activeBatch?.batchCode ?? 'Setup'}
              </span>
              <span className="mx-2 hidden sm:inline" aria-hidden="true">/</span>
              <span className="hidden sm:inline text-slate-900 font-semibold">
                {isNewBatchMode ? 'Batch Summary' : sectionLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartNewBatch}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Broiler Cycle
          </button>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto">
          {globalError && (
            <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-4">
              <span>{globalError}</span>
              <button
                type="button"
                onClick={() => setGlobalError('')}
                className="font-semibold underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {batchesLoading ? (
            <div className="space-y-4">
              <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
              <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          ) : isNewBatchMode ? (
            <BatchSummaryView
              batch={null}
              analytics={null}
              isNewMode={true}
              onCancelNew={() => setIsNewBatchMode(false)}
              onBatchCreated={(newId) => {
                setSelectedBatchId(newId);
                setIsNewBatchMode(false);
                setSection('benchmarks');
              }}
              onBatchDeleted={() => {}}
            />
          ) : !activeBatch || !analytics ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto mt-8">
              <Sprout className="w-8 h-8 text-emerald-700 mx-auto mb-3" />
              <h2 className="text-xl font-semibold text-slate-900 mb-2">
                Start your first broiler farm cycle
              </h2>
              <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                Create a blank cycle with your placement count and breed benchmark, or load a sample 6-week (42-day) Ross 308 cycle with unmerged USD and ZiG ledgers to explore analytics and Gemini FX advisory.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleStartNewBatch}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Create Blank Cycle
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleLoadSample}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <Coins className="w-4 h-4 text-emerald-700" />
                  {seeding ? 'Loading Sample...' : 'Load Sample 6-Week Cycle'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {section === 'benchmarks' && (
                <>
                  {/* Separate Unmerged USD & ZiG Cashflow Header Strip */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs text-slate-500">USD Cashflow (Unmerged)</div>
                        <div
                          className={`font-mono tabular-nums text-lg font-semibold mt-0.5 ${
                            analytics.usd.netCashflow >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatCurrency(analytics.usd.netCashflow, 'USD')}
                        </div>
                      </div>
                      <div className="text-right text-xs text-slate-600 font-mono tabular-nums">
                        <div>Collected: {formatCurrency(analytics.usd.salesCollected, 'USD')}</div>
                        <div>Costs: {formatCurrency(analytics.usd.totalCosts, 'USD')}</div>
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs text-slate-500">ZiG Cashflow (Unmerged)</div>
                        <div
                          className={`font-mono tabular-nums text-lg font-semibold mt-0.5 ${
                            analytics.zig.netCashflow >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {formatCurrency(analytics.zig.netCashflow, 'ZiG')}
                        </div>
                      </div>
                      <div className="text-right text-xs text-slate-600 font-mono tabular-nums">
                        <div>Collected: {formatCurrency(analytics.zig.salesCollected, 'ZiG')}</div>
                        <div>Receivables: {formatCurrency(analytics.zig.receivablesBalance, 'ZiG')}</div>
                      </div>
                    </div>
                  </div>

                  <GrowthBenchmarkCharts
                    batch={activeBatch}
                    analytics={analytics}
                    onNavigateToDailyLog={() => setSection('daily')}
                    onNavigateToAdvisor={() => setSection('advisor')}
                  />
                </>
              )}

              {section === 'batch' && (
                <BatchSummaryView
                  batch={activeBatch}
                  analytics={analytics}
                  isNewMode={false}
                  onCancelNew={() => setIsNewBatchMode(false)}
                  onBatchCreated={(newId) => setSelectedBatchId(newId)}
                  onBatchDeleted={() => setSelectedBatchId('')}
                />
              )}

              {section === 'daily' && (
                <DailyLogView batch={activeBatch} analytics={analytics} />
              )}

              {section === 'sales' && (
                <SalesLedgerView
                  batch={activeBatch}
                  sales={sales}
                  analytics={analytics}
                />
              )}

              {section === 'costs' && (
                <CostsLedgerView
                  batch={activeBatch}
                  costs={costs}
                  analytics={analytics}
                />
              )}

              {section === 'advisor' && (
                <AdvisorStrategiesView
                  batch={activeBatch}
                  analytics={analytics}
                  savedAdvisories={advisories}
                />
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
