import { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  generateBreedSeries,
  getBreedCurvePoint,
  type BatchAnalytics,
} from '../lib/broilerCurves';
import {
  PreviewSessionError,
  refreshPreviewSession,
  requestGeminiAdvisory,
} from '../lib/advisorClient';
import { saveAdvisorySnapshot } from '../lib/firestoreService';
import type {
  Batch,
  BreedName,
  StructuredAdvisoryResponse,
} from '../types/broiler';

interface Props {
  batch: Batch;
  analytics: BatchAnalytics;
  onNavigateToDailyLog: () => void;
  onNavigateToAdvisor: () => void;
}

type CurveMetric = 'weight' | 'feed' | 'mortality';

const BREED_OPTIONS: BreedName[] = ['Ross 308', 'Cobb 500', 'Hubbard'];

export function GrowthBenchmarkCharts({
  batch,
  analytics,
  onNavigateToDailyLog,
  onNavigateToAdvisor,
}: Props) {
  const [selectedMetric, setSelectedMetric] = useState<CurveMetric>('weight');
  const [compareBreed, setCompareBreed] = useState<BreedName>(batch.breed);
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);

  const [generating, setGenerating] = useState(false);
  const [aiError, setAiError] = useState('');
  const [isSessionAuthError, setIsSessionAuthError] = useState(false);
  const [aiResult, setAiResult] = useState<StructuredAdvisoryResponse | null>(null);

  const maxDay = Math.max(42, Math.min(49, analytics.currentDayAge));
  const standardSeries = useMemo(
    () => generateBreedSeries(compareBreed, maxDay),
    [compareBreed, maxDay],
  );

  const actualByDay = useMemo(() => {
    const map = new Map<
      number,
      {
        weightGrams: number;
        feedPerBirdGrams: number;
        cumMortalityPct: number;
        fcr: number;
        tempRange: string;
      }
    >();
    for (const row of analytics.benchmarkRows) {
      map.set(row.log.dayAge, {
        weightGrams: row.log.avgWeightGrams,
        feedPerBirdGrams: row.feedPerBirdGrams,
        cumMortalityPct: row.cumMortalityPct,
        fcr: row.actualFcrAtDay,
        tempRange: `${row.log.tempMinC}–${row.log.tempMaxC}°C`,
      });
    }
    return map;
  }, [analytics.benchmarkRows]);

  // Compute SVG chart geometry
  const width = 760;
  const height = 270;
  const pad = { top: 20, right: 24, bottom: 34, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const getStdValue = (day: number): number => {
    const pt = standardSeries[day] ?? getBreedCurvePoint(compareBreed, day);
    if (selectedMetric === 'weight') return pt.weightGrams;
    if (selectedMetric === 'feed') return pt.dailyFeedGrams;
    return pt.maxMortalityPct;
  };

  const getActualValue = (day: number): number | null => {
    const entry = actualByDay.get(day);
    if (!entry) return null;
    if (selectedMetric === 'weight') return entry.weightGrams > 0 ? entry.weightGrams : null;
    if (selectedMetric === 'feed') return entry.feedPerBirdGrams;
    return entry.cumMortalityPct;
  };

  const yMax = useMemo(() => {
    let peak = 0;
    for (let d = 0; d <= maxDay; d += 1) {
      peak = Math.max(peak, getStdValue(d), getActualValue(d) ?? 0);
    }
    if (selectedMetric === 'mortality') return Math.max(5, Math.ceil(peak + 1));
    if (selectedMetric === 'feed') return Math.max(220, Math.ceil((peak * 1.15) / 20) * 20);
    return Math.max(2500, Math.ceil((peak * 1.1) / 250) * 250);
  }, [maxDay, selectedMetric, compareBreed, actualByDay]);

  const xPos = (day: number) => pad.left + (day / Math.max(1, maxDay)) * plotW;
  const yPos = (val: number) => pad.top + plotH - (Math.min(yMax, Math.max(0, val)) / yMax) * plotH;

  const stdPath = useMemo(() => {
    return standardSeries
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xPos(pt.day).toFixed(1)} ${yPos(getStdValue(pt.day)).toFixed(1)}`)
      .join(' ');
  }, [standardSeries, selectedMetric, yMax]);

  const actualPoints = useMemo(() => {
    const pts: Array<{ day: number; value: number }> = [];
    for (let d = 0; d <= maxDay; d += 1) {
      const val = getActualValue(d);
      if (val !== null) pts.push({ day: d, value: val });
    }
    return pts;
  }, [maxDay, selectedMetric, actualByDay]);

  const actualPath = useMemo(() => {
    if (actualPoints.length === 0) return '';
    return actualPoints
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${xPos(pt.day).toFixed(1)} ${yPos(pt.value).toFixed(1)}`)
      .join(' ');
  }, [actualPoints, yMax]);

  const yTicks = useMemo(() => {
    const count = 4;
    return Array.from({ length: count + 1 }, (_, i) => Number(((yMax / count) * i).toFixed(1)));
  }, [yMax]);

  const activeDay = hoveredDay ?? analytics.currentDayAge;
  const activeStd = getBreedCurvePoint(compareBreed, activeDay);
  const activeActual = actualByDay.get(activeDay);

  const latestRow = analytics.benchmarkRows[analytics.benchmarkRows.length - 1];
  const latestStd = getBreedCurvePoint(compareBreed, analytics.currentDayAge);

  const handleGenerateTailoredAdvice = async () => {
    setGenerating(true);
    setAiError('');
    setIsSessionAuthError(false);
    try {
      const report = await requestGeminiAdvisory(batch, analytics, 'benchmark');
      setAiResult(report);
      await saveAdvisorySnapshot(batch.id, 'benchmark', report);
    } catch (err) {
      setIsSessionAuthError(err instanceof PreviewSessionError);
      setAiError(
        err instanceof Error ? err.message : 'Unable to generate feeding recommendations.',
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Benchmark KPI Comparison */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">
            Weight vs {compareBreed} (Day {analytics.currentDayAge})
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono tabular-nums text-xl font-semibold text-slate-900">
              {analytics.latestAvgWeightGrams} g
            </span>
            <span className="font-mono tabular-nums text-xs text-slate-500">
              Std {latestStd.weightGrams} g
            </span>
          </div>
          <div
            className={`mt-1 text-xs font-mono tabular-nums font-medium ${
              analytics.latestAvgWeightGrams >= latestStd.weightGrams
                ? 'text-emerald-700'
                : 'text-amber-700'
            }`}
          >
            {analytics.latestAvgWeightGrams - latestStd.weightGrams >= 0 ? '+' : ''}
            {analytics.latestAvgWeightGrams - latestStd.weightGrams} g variance
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Daily Feed Intake / Bird</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono tabular-nums text-xl font-semibold text-slate-900">
              {latestRow ? `${latestRow.feedPerBirdGrams} g` : '—'}
            </span>
            <span className="font-mono tabular-nums text-xs text-slate-500">
              Std {latestStd.dailyFeedGrams} g
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            Total fed: {analytics.cumulativeFeedKg.toLocaleString()} kg
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Estimated FCR vs Target</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono tabular-nums text-xl font-semibold text-slate-900">
              {analytics.estimatedFcr > 0 ? analytics.estimatedFcr.toFixed(2) : '—'}
            </span>
            <span className="font-mono tabular-nums text-xs text-slate-500">
              Std {latestStd.targetFcr.toFixed(2)}
            </span>
          </div>
          <div
            className={`mt-1 text-xs font-medium ${
              analytics.estimatedFcr === 0
                ? 'text-slate-500'
                : analytics.estimatedFcr <= latestStd.targetFcr + 0.05
                ? 'text-emerald-700'
                : 'text-amber-700'
            }`}
          >
            {analytics.estimatedFcr === 0
              ? 'Log weights & feed to compute'
              : analytics.estimatedFcr <= latestStd.targetFcr + 0.05
              ? 'Efficient feed conversion'
              : 'Feed conversion drifting high'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Cumulative Mortality vs Limit</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono tabular-nums text-xl font-semibold text-slate-900">
              {analytics.mortalityPct.toFixed(2)}%
            </span>
            <span className="font-mono tabular-nums text-xs text-slate-500">
              Max {latestStd.maxMortalityPct.toFixed(2)}%
            </span>
          </div>
          <div
            className={`mt-1 text-xs font-medium ${
              analytics.mortalityPct <= latestStd.maxMortalityPct
                ? 'text-emerald-700'
                : 'text-red-700'
            }`}
          >
            {analytics.totalMortality} deaths · {analytics.aliveBirds.toLocaleString()} alive
          </div>
        </div>
      </div>

      {/* Main Chart Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Growth Curve Benchmarking ({compareBreed} Standard vs Actual)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Hover over any day along the curve to inspect exact flock variance against commercial breed standards.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Compare against breed curve"
              value={compareBreed}
              onChange={(e) => setCompareBreed(e.target.value as BreedName)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            >
              {BREED_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  Standard: {b}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['weight', 'Body Weight (g)'],
                  ['feed', 'Daily Feed (g/bird)'],
                  ['mortality', 'Mortality (%)'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedMetric(key)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedMetric === key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Legend & Hover Readout Strip */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 mb-2 border-b border-slate-100 text-xs">
          <div className="flex items-center gap-5">
            <span className="inline-flex items-center gap-2 text-slate-700">
              <span className="w-5 h-0.5 bg-slate-400 inline-block" style={{ borderTop: '2px dashed #64748b' }} />
              {compareBreed} Target Curve
            </span>
            <span className="inline-flex items-center gap-2 text-slate-900 font-medium">
              <span className="w-5 h-0.5 bg-emerald-700 inline-block" />
              Actual Batch ({batch.batchCode})
            </span>
          </div>

          <div className="font-mono tabular-nums text-slate-700 flex flex-wrap items-center gap-4">
            <span>Day {activeDay}</span>
            <span>
              Std:{' '}
              {selectedMetric === 'weight'
                ? `${activeStd.weightGrams} g`
                : selectedMetric === 'feed'
                ? `${activeStd.dailyFeedGrams} g/bird`
                : `${activeStd.maxMortalityPct}%`}
            </span>
            <span className="font-semibold text-emerald-800">
              Actual:{' '}
              {activeActual
                ? selectedMetric === 'weight'
                  ? activeActual.weightGrams > 0
                    ? `${activeActual.weightGrams} g`
                    : 'Not weighed'
                  : selectedMetric === 'feed'
                  ? `${activeActual.feedPerBirdGrams} g/bird`
                  : `${activeActual.cumMortalityPct}%`
                : 'No log'}
            </span>
          </div>
        </div>

        {analytics.benchmarkRows.length === 0 ? (
          <div className="py-12 text-center">
            <Activity className="w-6 h-6 text-slate-400 mx-auto mb-2" />
            <p className="text-sm text-slate-600 mb-3">
              No daily log measurements recorded yet for this cycle.
            </p>
            <button
              type="button"
              onClick={onNavigateToDailyLog}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              Log First Daily Entry
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full min-w-[540px] h-auto select-none"
              onMouseLeave={() => setHoveredDay(null)}
            >
              {/* Horizontal Grid Lines */}
              {yTicks.map((tick) => {
                const y = yPos(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={pad.left}
                      y1={y}
                      x2={width - pad.right}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeWidth="1"
                    />
                    <text
                      x={pad.left - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-500 text-[10px] font-mono"
                    >
                      {selectedMetric === 'mortality' ? `${tick}%` : tick}
                    </text>
                  </g>
                );
              })}

              {/* X Axis Day Ticks */}
              {Array.from({ length: Math.floor(maxDay / 7) + 1 }, (_, i) => i * 7).map((d) => (
                <g key={d}>
                  <line
                    x1={xPos(d)}
                    y1={pad.top}
                    x2={xPos(d)}
                    y2={height - pad.bottom}
                    stroke="#f1f5f9"
                    strokeWidth="1"
                  />
                  <text
                    x={xPos(d)}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-mono"
                  >
                    D{d}
                  </text>
                </g>
              ))}

              {/* Standard Curve */}
              <path
                d={stdPath}
                fill="none"
                stroke="#64748b"
                strokeWidth="2"
                strokeDasharray="5 4"
              />

              {/* Actual Curve */}
              {actualPath && (
                <path
                  d={actualPath}
                  fill="none"
                  stroke={selectedMetric === 'mortality' ? '#b45309' : '#15803d'}
                  strokeWidth="2.5"
                />
              )}

              {/* Hover guideline */}
              {hoveredDay !== null && (
                <line
                  x1={xPos(hoveredDay)}
                  y1={pad.top}
                  x2={xPos(hoveredDay)}
                  y2={height - pad.bottom}
                  stroke="#94a3b8"
                  strokeWidth="1"
                />
              )}

              {/* Actual Data Points */}
              {actualPoints.map((pt) => {
                const isSelected = hoveredDay === pt.day;
                const color =
                  selectedMetric === 'mortality'
                    ? pt.value > getBreedCurvePoint(compareBreed, pt.day).maxMortalityPct
                      ? '#dc2626'
                      : '#b45309'
                    : '#15803d';
                return (
                  <circle
                    key={pt.day}
                    cx={xPos(pt.day)}
                    cy={yPos(pt.value)}
                    r={isSelected ? 5.5 : 4}
                    fill={color}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                );
              })}

              {/* Invisible interactive day columns */}
              {Array.from({ length: maxDay + 1 }, (_, d) => (
                <rect
                  key={d}
                  x={xPos(d) - plotW / (maxDay * 2)}
                  y={pad.top}
                  width={plotW / maxDay}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoveredDay(d)}
                />
              ))}
            </svg>
          </div>
        )}
      </div>

      {/* Tailored Gemini Feeding & Management Recommendations Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Tailored Feeding &amp; Flock Management Recommendations
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Gemini compares your daily feed intake, mortality, house temperatures, and weight curve against {compareBreed} targets to recommend immediate adjustments.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleGenerateTailoredAdvice}
              disabled={generating}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {generating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{generating ? 'Analyzing Curves...' : 'Generate Feeding & Management Plan'}</span>
            </button>
            <button
              type="button"
              onClick={onNavigateToAdvisor}
              className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Full FX &amp; Strategy Report
            </button>
          </div>
        </div>

        {aiError && (
          <div className="mt-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p>{aiError}</p>
              {isSessionAuthError && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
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

        {!aiResult && !generating && !aiError && (
          <p className="mt-4 text-xs text-slate-500">
            Click &ldquo;Generate Feeding &amp; Management Plan&rdquo; above to get tailored feed-phase timing, temperature/ventilation fixes, and culling/biosecurity steps based on your logged growth curve.
          </p>
        )}

        {aiResult && (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-slate-800 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-4">
              {aiResult.executiveSummary}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {aiResult.benchmarkGuidance.map((item, idx) => (
                <div key={idx} className="border border-slate-200 rounded-lg p-4">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-sm font-semibold text-slate-900">{item.area}</span>
                    <span
                      className={`text-xs font-medium ${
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
                  <p className="text-xs text-slate-600 mb-2 leading-relaxed">{item.observation}</p>
                  <p className="text-xs text-slate-900 font-medium leading-relaxed">
                    Action: {item.feedingAndManagementAction}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
