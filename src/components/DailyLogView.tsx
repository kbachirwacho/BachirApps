import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  VALIDATION_LIMITS,
  type Batch,
  type DailyLog,
  type FeedType,
} from '../types/broiler';
import type { BatchAnalytics } from '../lib/broilerCurves';
import { deleteDailyLog, saveDailyLog } from '../lib/firestoreService';

interface Props {
  batch: Batch;
  analytics: BatchAnalytics;
}

const FEED_TYPES: FeedType[] = ['Starter Crumble', 'Grower Pellet', 'Finisher Pellet'];

function computeDayAge(startDate: string, logDate: string): number {
  const start = new Date(`${startDate}T00:00:00`).getTime();
  const curr = new Date(`${logDate}T00:00:00`).getTime();
  if (Number.isNaN(start) || Number.isNaN(curr)) return 1;
  return Math.max(0, Math.min(120, Math.round((curr - start) / 86400000)));
}

function suggestFeedType(dayAge: number): FeedType {
  if (dayAge <= 14) return 'Starter Crumble';
  if (dayAge <= 26) return 'Grower Pellet';
  return 'Finisher Pellet';
}

export function DailyLogView({ batch, analytics }: Props) {
  const today = new Date().toISOString().slice(0, 10);
  const initialDayAge = computeDayAge(batch.startDate, today);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [date, setDate] = useState(today);
  const [dayAge, setDayAge] = useState(String(initialDayAge));
  const [mortalityCount, setMortalityCount] = useState('0');
  const [cullsCount, setCullsCount] = useState('0');
  const [feedGivenKg, setFeedGivenKg] = useState('50');
  const [feedType, setFeedType] = useState<FeedType>(suggestFeedType(initialDayAge));
  const [avgWeightGrams, setAvgWeightGrams] = useState('0');
  const [waterLiters, setWaterLiters] = useState('100');
  const [tempMinC, setTempMinC] = useState('22');
  const [tempMaxC, setTempMaxC] = useState('28');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const isClosed = batch.status === 'closed';

  const resetForm = () => {
    const t = new Date().toISOString().slice(0, 10);
    const d = computeDayAge(batch.startDate, t);
    setEditingId(null);
    setDate(t);
    setDayAge(String(d));
    setMortalityCount('0');
    setCullsCount('0');
    setFeedGivenKg('50');
    setFeedType(suggestFeedType(d));
    setAvgWeightGrams('0');
    setWaterLiters('100');
    setTempMinC('22');
    setTempMaxC('28');
    setNotes('');
  };

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    if (!editingId) {
      const calcAge = computeDayAge(batch.startDate, nextDate);
      setDayAge(String(calcAge));
      setFeedType(suggestFeedType(calcAge));
    }
  };

  const startEdit = (row: DailyLog) => {
    setEditingId(row.id);
    setDate(row.date);
    setDayAge(String(row.dayAge));
    setMortalityCount(String(row.mortalityCount));
    setCullsCount(String(row.cullsCount));
    setFeedGivenKg(String(row.feedGivenKg));
    setFeedType(row.feedType);
    setAvgWeightGrams(String(row.avgWeightGrams));
    setWaterLiters(String(row.waterLiters));
    setTempMinC(String(row.tempMinC));
    setTempMaxC(String(row.tempMaxC));
    setNotes(row.notes);
    setFeedback(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isClosed) return;
    setSaving(true);
    setFeedback(null);
    try {
      await saveDailyLog(
        batch.id,
        {
          date,
          dayAge: Number(dayAge) || 0,
          mortalityCount: Number(mortalityCount) || 0,
          cullsCount: Number(cullsCount) || 0,
          feedGivenKg: Number(feedGivenKg) || 0,
          feedType,
          avgWeightGrams: Number(avgWeightGrams) || 0,
          waterLiters: Number(waterLiters) || 0,
          tempMinC: Number(tempMinC) || 0,
          tempMaxC: Number(tempMaxC) || 0,
          notes: notes.trim(),
        },
        editingId ?? undefined,
      );
      setFeedback({ type: 'ok', text: editingId ? 'Daily log updated.' : 'Daily log recorded.' });
      resetForm();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save daily log.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (logId: string) => {
    if (isClosed) return;
    try {
      await deleteDailyLog(batch.id, logId);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to delete entry.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-semibold text-slate-900">Daily Log · {batch.batchCode}</h2>
        <p className="text-sm text-slate-600 mt-1">
          Record daily mortality, culls, feed intake, sample body weight (0 if not weighed), water usage, and brooder/house temperature.
        </p>
      </div>

      {!isClosed && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Daily Entry' : 'New Daily Entry'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Flock Age (Days)</label>
              <input
                type="number"
                required
                min={0}
                max={120}
                value={dayAge}
                onChange={(e) => setDayAge(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Mortality (Birds)</label>
              <input
                type="number"
                required
                min={0}
                max={500000}
                value={mortalityCount}
                onChange={(e) => setMortalityCount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Culls (Birds)</label>
              <input
                type="number"
                required
                min={0}
                max={500000}
                value={cullsCount}
                onChange={(e) => setCullsCount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Feed Given (kg)</label>
              <input
                type="number"
                required
                min={0}
                step="0.5"
                value={feedGivenKg}
                onChange={(e) => setFeedGivenKg(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Feed Phase</label>
              <select
                value={feedType}
                onChange={(e) => setFeedType(e.target.value as FeedType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {FEED_TYPES.map((ft) => (
                  <option key={ft} value={ft}>
                    {ft}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Avg Weight (g)</label>
              <input
                type="number"
                min={0}
                max={8000}
                value={avgWeightGrams}
                onChange={(e) => setAvgWeightGrams(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Water (Liters)</label>
              <input
                type="number"
                min={0}
                step="1"
                value={waterLiters}
                onChange={(e) => setWaterLiters(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Min Temp (°C)</label>
              <input
                type="number"
                step="0.5"
                min={-10}
                max={55}
                value={tempMinC}
                onChange={(e) => setTempMinC(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Max Temp (°C)</label>
              <input
                type="number"
                step="0.5"
                min={-10}
                max={60}
                value={tempMaxC}
                onChange={(e) => setTempMaxC(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Observations / Vet Notes</label>
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.DAILY_NOTES_MAX}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Litter, vaccines, curtains..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-lg text-xs border ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Saving...' : editingId ? 'Update Log' : 'Save Daily Log'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">
            Daily Log History ({analytics.benchmarkRows.length} entries)
          </h3>
          <span className="text-xs text-slate-500">
            Comparing against {batch.breed} growth standard
          </span>
        </div>

        {analytics.benchmarkRows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No daily logs recorded yet. Log Day 1 placement feed and mortality above to populate your growth curve.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3 text-right">Day</th>
                  <th className="py-2.5 px-3 text-right">Mort / Cull</th>
                  <th className="py-2.5 px-3 text-right">Cum Mort %</th>
                  <th className="py-2.5 px-3 text-right">Feed (kg)</th>
                  <th className="py-2.5 px-3 text-right">Feed/Bird vs Std</th>
                  <th className="py-2.5 px-3 text-right">Avg Wt vs Std</th>
                  <th className="py-2.5 px-3 text-right">FCR</th>
                  <th className="py-2.5 px-3 text-right">Temp (°C)</th>
                  <th className="py-2.5 px-3">Notes</th>
                  {!isClosed && <th className="py-2.5 px-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...analytics.benchmarkRows].reverse().map((row) => {
                  const wtDiff = row.weightVarianceGrams;
                  const feedDiff = row.feedVarianceGrams;
                  const mortExceeds = row.cumMortalityPct > row.std.maxMortalityPct;
                  return (
                    <tr key={row.log.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">{row.log.date}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right font-medium">
                        {row.log.dayAge}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                        {row.log.mortalityCount} / {row.log.cullsCount}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono tabular-nums text-right font-medium ${
                          mortExceeds ? 'text-red-700' : 'text-slate-700'
                        }`}
                      >
                        {row.cumMortalityPct.toFixed(2)}%
                        <span className="text-slate-400 font-normal"> / {row.std.maxMortalityPct}%</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                        {row.log.feedGivenKg.toFixed(1)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                        {row.feedPerBirdGrams}g{' '}
                        <span className={feedDiff >= 0 ? 'text-emerald-700' : 'text-amber-700'}>
                          ({feedDiff >= 0 ? `+${feedDiff}` : feedDiff}g)
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                        {row.log.avgWeightGrams > 0 ? (
                          <>
                            {row.log.avgWeightGrams}g{' '}
                            <span className={wtDiff >= 0 ? 'text-emerald-700' : 'text-red-700'}>
                              ({wtDiff >= 0 ? `+${wtDiff}` : wtDiff}g)
                            </span>
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                        {row.actualFcrAtDay > 0 ? row.actualFcrAtDay.toFixed(2) : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                        {row.log.tempMinC}–{row.log.tempMaxC}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-52 truncate" title={row.log.notes}>
                        {row.log.notes || '—'}
                      </td>
                      {!isClosed && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => startEdit(row.log)}
                            aria-label="Edit log"
                            className="p-1 text-slate-500 hover:text-slate-900 mr-1 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(row.log.id)}
                            aria-label="Delete log"
                            className="p-1 text-slate-500 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
