import { useState, useEffect, type FormEvent } from 'react';
import { Lock, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  VALIDATION_LIMITS,
  type Batch,
  type BatchStatus,
  type BreedName,
} from '../types/broiler';
import { formatCurrency, type BatchAnalytics } from '../lib/broilerCurves';
import {
  createBatch,
  deleteBatch,
  setBatchStatus,
  updateBatch,
} from '../lib/firestoreService';

interface Props {
  batch: Batch | null;
  analytics: BatchAnalytics | null;
  isNewMode: boolean;
  onCancelNew: () => void;
  onBatchCreated: (batchId: string) => void;
  onBatchDeleted: () => void;
}

const BREEDS: BreedName[] = ['Ross 308', 'Cobb 500', 'Hubbard'];
const STATUSES: BatchStatus[] = ['active', 'harvesting', 'closed'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(iso: string, days: number): string {
  const base = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(base.getTime())) return iso;
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
}

export function BatchSummaryView({
  batch,
  analytics,
  isNewMode,
  onCancelNew,
  onBatchCreated,
  onBatchDeleted,
}: Props) {
  const [batchCode, setBatchCode] = useState('');
  const [houseName, setHouseName] = useState('');
  const [breed, setBreed] = useState<BreedName>('Ross 308');
  const [startDate, setStartDate] = useState(todayIso());
  const [targetSaleDate, setTargetSaleDate] = useState(addDaysIso(todayIso(), 42));
  const [initialChicks, setInitialChicks] = useState('1000');
  const [chickCostUsd, setChickCostUsd] = useState('0');
  const [chickCostZig, setChickCostZig] = useState('0');
  const [targetWeightKg, setTargetWeightKg] = useState('2.55');
  const [status, setStatus] = useState<BatchStatus>('active');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setFeedback(null);
    setConfirmDelete(false);
    if (isNewMode || !batch) {
      const today = todayIso();
      setBatchCode(`BR-${today.slice(0, 4)}-H1`);
      setHouseName('House 1');
      setBreed('Ross 308');
      setStartDate(today);
      setTargetSaleDate(addDaysIso(today, 42));
      setInitialChicks('1000');
      setChickCostUsd('850');
      setChickCostZig('0');
      setTargetWeightKg('2.55');
      setStatus('active');
      setNotes('');
    } else {
      setBatchCode(batch.batchCode);
      setHouseName(batch.houseName);
      setBreed(batch.breed);
      setStartDate(batch.startDate);
      setTargetSaleDate(batch.targetSaleDate);
      setInitialChicks(String(batch.initialChicks));
      setChickCostUsd(String(batch.chickCostUsd));
      setChickCostZig(String(batch.chickCostZig));
      setTargetWeightKg(String(batch.targetWeightKg));
      setStatus(batch.status);
      setNotes(batch.notes);
    }
  }, [batch, isNewMode]);

  const isClosed = !isNewMode && batch?.status === 'closed';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!batchCode.trim() || !houseName.trim()) {
      setFeedback({ type: 'err', text: 'Batch code and house name are required.' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        batchCode: batchCode.trim(),
        houseName: houseName.trim(),
        breed,
        startDate,
        targetSaleDate,
        initialChicks: Number(initialChicks) || 1,
        chickCostUsd: Number(chickCostUsd) || 0,
        chickCostZig: Number(chickCostZig) || 0,
        targetWeightKg: Number(targetWeightKg) || 2.1,
        status,
        notes: notes.trim(),
      };
      if (isNewMode || !batch) {
        const newId = await createBatch(payload);
        setFeedback({ type: 'ok', text: 'New broiler cycle created.' });
        onBatchCreated(newId);
      } else {
        await updateBatch(batch.id, payload);
        setFeedback({ type: 'ok', text: 'Batch summary updated.' });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save batch summary.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReopen = async () => {
    if (!batch) return;
    setSaving(true);
    try {
      await setBatchStatus(batch.id, 'active');
      setFeedback({ type: 'ok', text: 'Cycle reopened for editing.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to reopen.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!batch) return;
    setSaving(true);
    try {
      await deleteBatch(batch.id);
      onBatchDeleted();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Delete failed.' });
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {isNewMode ? 'Create New Broiler Cycle' : `Batch Summary · ${batch?.batchCode ?? ''}`}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Configure placement headcount, target harvest dates, breed curve, and initial chick cost in separate USD and ZiG lines.
          </p>
        </div>
        {isNewMode && (
          <button
            type="button"
            onClick={onCancelNew}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cancel New Cycle
          </button>
        )}
      </div>

      {isClosed && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 text-amber-900 text-sm">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              This cycle is marked closed. Daily logs, sales, and costs are locked to protect final records.
            </span>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleReopen}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-white border border-amber-300 text-amber-900 rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reopen Cycle
          </button>
        </div>
      )}

      {!isNewMode && batch && analytics && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500 mb-3">Flock Standing</p>
            <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
              <div>
                <div className="text-xs text-slate-500">Alive Birds</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 text-lg">
                  {analytics.aliveBirds.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Mortality Rate</div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 text-lg">
                  {analytics.mortalityPct.toFixed(2)}%
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Total Feed Used</div>
                <div className="font-mono tabular-nums font-medium text-slate-800">
                  {analytics.cumulativeFeedKg.toLocaleString()} kg
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Estimated FCR</div>
                <div className="font-mono tabular-nums font-medium text-slate-800">
                  {analytics.estimatedFcr > 0 ? analytics.estimatedFcr.toFixed(2) : '—'}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500 mb-3">USD Ledger (Unmerged)</p>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Collected Revenue</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatCurrency(analytics.usd.salesCollected, 'USD')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Receivables Due</span>
                <span className="font-mono tabular-nums text-amber-700">
                  {formatCurrency(analytics.usd.receivablesBalance, 'USD')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Total Costs</span>
                <span className="font-mono tabular-nums text-slate-800">
                  {formatCurrency(analytics.usd.totalCosts, 'USD')}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-100 flex justify-between font-semibold">
                <span className="text-slate-800">Net USD Cashflow</span>
                <span
                  className={`font-mono tabular-nums ${
                    analytics.usd.netCashflow >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatCurrency(analytics.usd.netCashflow, 'USD')}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <p className="text-xs font-medium text-slate-500 mb-3">ZiG Ledger (Unmerged)</p>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Collected Revenue</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatCurrency(analytics.zig.salesCollected, 'ZiG')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Receivables Due</span>
                <span className="font-mono tabular-nums text-amber-700">
                  {formatCurrency(analytics.zig.receivablesBalance, 'ZiG')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Total Costs</span>
                <span className="font-mono tabular-nums text-slate-800">
                  {formatCurrency(analytics.zig.totalCosts, 'ZiG')}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-100 flex justify-between font-semibold">
                <span className="text-slate-800">Net ZiG Cashflow</span>
                <span
                  className={`font-mono tabular-nums ${
                    analytics.zig.netCashflow >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {formatCurrency(analytics.zig.netCashflow, 'ZiG')}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Batch Code</label>
            <input
              type="text"
              required
              disabled={isClosed}
              maxLength={VALIDATION_LIMITS.BATCH_CODE_MAX}
              value={batchCode}
              onChange={(e) => setBatchCode(e.target.value)}
              placeholder="e.g. BR-2026-H1"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">House / Pen Name</label>
            <input
              type="text"
              required
              disabled={isClosed}
              maxLength={VALIDATION_LIMITS.HOUSE_NAME_MAX}
              value={houseName}
              onChange={(e) => setHouseName(e.target.value)}
              placeholder="e.g. House 1 — North Brooder"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Breed Benchmark Curve</label>
            <select
              disabled={isClosed}
              value={breed}
              onChange={(e) => setBreed(e.target.value as BreedName)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
            >
              {BREEDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Placement Date</label>
            <input
              type="date"
              required
              disabled={isClosed}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Target Sale Date</label>
            <input
              type="date"
              required
              disabled={isClosed}
              value={targetSaleDate}
              onChange={(e) => setTargetSaleDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Initial Chicks Placed</label>
            <input
              type="number"
              required
              min={1}
              max={500000}
              disabled={isClosed}
              value={initialChicks}
              onChange={(e) => setInitialChicks(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Target Market Weight (kg)</label>
            <input
              type="number"
              required
              step="0.05"
              min={0.5}
              max={6.0}
              disabled={isClosed}
              value={targetWeightKg}
              onChange={(e) => setTargetWeightKg(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Day-Old Chick Cost (USD)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              disabled={isClosed}
              value={chickCostUsd}
              onChange={(e) => setChickCostUsd(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Day-Old Chick Cost (ZiG)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              disabled={isClosed}
              value={chickCostZig}
              onChange={(e) => setChickCostZig(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Cycle Status</label>
            <select
              disabled={isClosed}
              value={status}
              onChange={(e) => setStatus(e.target.value as BatchStatus)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.charAt(0).toUpperCase() + s.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">Brooding &amp; Cycle Notes</label>
          <textarea
            rows={3}
            disabled={isClosed}
            maxLength={VALIDATION_LIMITS.NOTES_MAX}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Hatchery source, litter type, vaccination schedule, or market contracts..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:bg-slate-100"
          />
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          {!isNewMode && batch ? (
            <div>
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Cycle
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-red-700 font-medium">Confirm delete?</span>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDelete}
                    className="px-3 py-1.5 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700 cursor-pointer"
                  >
                    Yes, Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div />
          )}

          {!isClosed && (
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isNewMode ? <Plus className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Saving...' : isNewMode ? 'Create Cycle' : 'Save Batch Summary'}</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
