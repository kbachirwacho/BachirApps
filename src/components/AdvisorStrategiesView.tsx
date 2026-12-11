import { useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type {
  AdvisoryRecord,
  AdvisorFocus,
  Batch,
  StructuredAdvisoryResponse,
} from '../types/broiler';
import { formatCurrency, type BatchAnalytics } from '../lib/broilerCurves';
import {
  PreviewSessionError,
  refreshPreviewSession,
  requestGeminiAdvisory,
} from '../lib/advisorClient';
import { saveAdvisorySnapshot } from '../lib/firestoreService';

interface Props {
  batch: Batch;
  analytics: BatchAnalytics;
  savedAdvisories: AdvisoryRecord[];
}

const FOCUS_OPTIONS: Array<{ value: AdvisorFocus; label: string }> = [
  { value: 'full', label: 'Full Cycle Review' },
  { value: 'fx', label: 'FX Risk Audit (USD vs ZiG)' },
  { value: 'benchmark', label: 'Feeding & Growth Curve' },
  { value: 'growth', label: 'Business & Broiler Expansion' },
];

export function AdvisorStrategiesView({ batch, analytics, savedAdvisories }: Props) {
  const [focus, setFocus] = useState<AdvisorFocus>('full');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isSessionAuthError, setIsSessionAuthError] = useState(false);
  const [liveReport, setLiveReport] = useState<StructuredAdvisoryResponse | null>(null);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string>('');

  const activeReport: StructuredAdvisoryResponse | null = (() => {
    if (selectedHistoryId) {
      const found = savedAdvisories.find((a) => a.id === selectedHistoryId);
      if (found) return found;
    }
    if (liveReport) return liveReport;
    return savedAdvisories[0] ?? null;
  })();

  const handleRunAdvisor = async () => {
    setLoading(true);
    setError('');
    setIsSessionAuthError(false);
    setSelectedHistoryId('');
    try {
      const result = await requestGeminiAdvisory(batch, analytics, focus);
      setLiveReport(result);
      await saveAdvisorySnapshot(batch.id, focus, result);
    } catch (err) {
      setIsSessionAuthError(err instanceof PreviewSessionError);
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to contact Gemini Advisory service.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Gemini Business Advisor, FX Risk &amp; Growth Strategies
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Evaluates your separate USD and ZiG books, flags currency mismatch exposure, and produces practical strategies for both broiler efficiency and farm expansion.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleRunAdvisor}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          <span>{loading ? 'Generating Advice...' : 'Run Gemini Analysis'}</span>
        </button>
      </div>

      {/* Context Snapshot Strip (Unmerged USD & ZiG) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 mb-1">USD Exposure Snapshot</div>
          <div className="font-mono tabular-nums text-sm text-slate-900">
            Costs: {formatCurrency(analytics.usd.totalCosts, 'USD')} · Collected:{' '}
            {formatCurrency(analytics.usd.salesCollected, 'USD')}
          </div>
          <div className="font-mono tabular-nums text-xs text-amber-700 mt-1">
            Receivables: {formatCurrency(analytics.usd.receivablesBalance, 'USD')}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 mb-1">ZiG Exposure Snapshot</div>
          <div className="font-mono tabular-nums text-sm text-slate-900">
            Costs: {formatCurrency(analytics.zig.totalCosts, 'ZiG')} · Collected:{' '}
            {formatCurrency(analytics.zig.salesCollected, 'ZiG')}
          </div>
          <div className="font-mono tabular-nums text-xs text-amber-700 mt-1">
            Receivables: {formatCurrency(analytics.zig.receivablesBalance, 'ZiG')} (Overdue:{' '}
            {formatCurrency(analytics.zig.overdueReceivables, 'ZiG')})
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500 mb-1">Focus Mode &amp; Saved Reports</div>
          <div className="flex items-center gap-2 mt-1">
            <select
              aria-label="Advisory focus"
              value={focus}
              onChange={(e) => setFocus(e.target.value as AdvisorFocus)}
              className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {FOCUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>

            {savedAdvisories.length > 0 && (
              <select
                aria-label="Saved advisory snapshots"
                value={selectedHistoryId}
                onChange={(e) => setSelectedHistoryId(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                <option value="">Latest Report</option>
                {savedAdvisories.map((a, index) => (
                  <option key={a.id} value={a.id}>
                    Snapshot #{savedAdvisories.length - index} ({a.focus})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Unable to complete Gemini analysis</p>
            <p className="text-xs mt-1">{error}</p>
            {isSessionAuthError && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshPreviewSession()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Preview Session
                </button>
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in New Tab
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {!activeReport && !loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <Sparkles className="w-7 h-7 text-emerald-700 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-900 mb-1">
            Generate your first batch strategy &amp; FX audit
          </h3>
          <p className="text-sm text-slate-600 max-w-xl mx-auto mb-5">
            Click &ldquo;Run Gemini Analysis&rdquo; to evaluate USD vs ZiG currency mismatch risks, broiler growth curve deviations, flock feeding improvements, and new poultry business growth models.
          </p>
          <button
            type="button"
            onClick={handleRunAdvisor}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Run Gemini Analysis
          </button>
        </div>
      )}

      {activeReport && (
        <div className="space-y-6">
          {/* Executive Summary */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">Executive Brief</h3>
            <p className="text-sm text-slate-700 leading-relaxed">{activeReport.executiveSummary}</p>
          </div>

          {/* FX Risks Section */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <ShieldAlert className="w-4 h-4 text-amber-700" />
              <h3 className="text-base font-semibold text-slate-900">
                FX Risk Flags (USD vs ZiG Separation)
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeReport.fxRisks.map((risk, idx) => (
                <div key={idx} className="border border-slate-200 rounded-lg p-4">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-sm font-semibold text-slate-900">{risk.title}</span>
                    <span
                      className={`text-xs font-semibold ${
                        risk.severity === 'High'
                          ? 'text-red-700'
                          : risk.severity === 'Medium'
                          ? 'text-amber-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {risk.severity} Risk
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed mb-2">{risk.detail}</p>
                  <p className="text-xs text-slate-900 font-medium leading-relaxed">
                    Mitigation: {risk.action}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Benchmark & Feeding Guidance */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp className="w-4 h-4 text-emerald-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Flock Curve &amp; Feeding Adjustments
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeReport.benchmarkGuidance.map((item, idx) => (
                <div key={idx} className="border border-slate-200 rounded-lg p-4">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-sm font-semibold text-slate-900">{item.area}</span>
                    <span
                      className={`text-xs font-semibold ${
                        item.status === 'On Track'
                          ? 'text-emerald-700'
                          : item.status === 'Watch'
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed mb-2">{item.observation}</p>
                  <p className="text-xs text-slate-900 font-medium leading-relaxed">
                    Action: {item.feedingAndManagementAction}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Dual Growth Tracks: Broiler Production Strategies + Business Ideas */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <TrendingUp className="w-4 h-4 text-emerald-700" />
                <h3 className="text-base font-semibold text-slate-900">
                  Broiler Production Growth Strategies
                </h3>
              </div>
              <div className="divide-y divide-slate-100">
                {activeReport.broilerStrategies.map((st, idx) => (
                  <div key={idx} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-3 mb-1">
                      <h4 className="text-sm font-semibold text-slate-900">{st.strategyTitle}</h4>
                      <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                        {st.timeframe}
                      </span>
                    </div>
                    <p className="text-xs text-emerald-800 font-medium mb-1">{st.expectedImpact}</p>
                    <p className="text-xs text-slate-600 leading-relaxed">{st.steps}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <Briefcase className="w-4 h-4 text-emerald-700" />
                <h3 className="text-base font-semibold text-slate-900">
                  Agribusiness &amp; Revenue Expansion Ideas
                </h3>
              </div>
              <div className="divide-y divide-slate-100">
                {activeReport.businessIdeas.map((idea, idx) => (
                  <div key={idx} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-3 mb-1">
                      <h4 className="text-sm font-semibold text-slate-900">{idea.ideaTitle}</h4>
                      <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                        {idea.capitalIntensity} Capital
                      </span>
                    </div>
                    <p className="text-xs text-emerald-800 font-medium mb-1">{idea.revenueModel}</p>
                    <p className="text-xs text-slate-600 leading-relaxed">{idea.implementationPlan}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
