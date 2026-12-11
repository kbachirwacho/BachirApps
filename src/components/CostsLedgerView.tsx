import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  VALIDATION_LIMITS,
  type Batch,
  type CostCategory,
  type CostRecord,
  type CostStatus,
  type CurrencyCode,
  type PaymentMethod,
} from '../types/broiler';
import { formatCurrency, type BatchAnalytics } from '../lib/broilerCurves';
import { deleteCostRecord, saveCostRecord } from '../lib/firestoreService';

interface Props {
  batch: Batch;
  costs: CostRecord[];
  analytics: BatchAnalytics;
}

const CATEGORIES: CostCategory[] = [
  'Day-Old Chicks',
  'Starter Feed',
  'Grower Feed',
  'Finisher Feed',
  'Vaccines & Vet',
  'Heating & Bedding',
  'Labor',
  'Processing & Packaging',
  'Transport & Utilities',
  'Other',
];
const CURRENCIES: CurrencyCode[] = ['USD', 'ZiG'];
const METHODS: PaymentMethod[] = ['Cash', 'EcoCash', 'Bank Transfer', 'ZiG Swipe', 'Credit'];
const STATUSES: CostStatus[] = ['Paid', 'Credit'];

export function CostsLedgerView({ batch, costs, analytics }: Props) {
  const today = new Date().toISOString().slice(0, 10);

  const [filterCurrency, setFilterCurrency] = useState<'ALL' | CurrencyCode>('ALL');
  const [editingId, setEditingId] = useState<string | null>(null);

  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<CostCategory>('Starter Feed');
  const [supplier, setSupplier] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [unit, setUnit] = useState('50kg bags');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [amount, setAmount] = useState('340');
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [status, setStatus] = useState<CostStatus>('Paid');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const isClosed = batch.status === 'closed';

  const resetForm = () => {
    const t = new Date().toISOString().slice(0, 10);
    setEditingId(null);
    setDate(t);
    setCategory('Starter Feed');
    setSupplier('');
    setDescription('');
    setQuantity('10');
    setUnit('50kg bags');
    setCurrency('USD');
    setAmount('340');
    setMethod('Cash');
    setStatus('Paid');
  };

  const startEdit = (row: CostRecord) => {
    setEditingId(row.id);
    setDate(row.date);
    setCategory(row.category);
    setSupplier(row.supplier);
    setDescription(row.description);
    setQuantity(String(row.quantity));
    setUnit(row.unit);
    setCurrency(row.currency);
    setAmount(String(row.amount));
    setMethod(row.method);
    setStatus(row.status);
    setFeedback(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isClosed) return;
    if (!supplier.trim() || !description.trim()) {
      setFeedback({ type: 'err', text: 'Supplier and item description are required.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await saveCostRecord(
        batch.id,
        {
          date,
          category,
          supplier: supplier.trim(),
          description: description.trim(),
          quantity: Number(quantity) || 1,
          unit: unit.trim() || 'units',
          currency,
          amount: Number(amount) || 0,
          method,
          status,
        },
        editingId ?? undefined,
      );
      setFeedback({
        type: 'ok',
        text: editingId ? 'Expense updated.' : `${currency} expense recorded.`,
      });
      resetForm();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save expense.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (costId: string) => {
    if (isClosed) return;
    try {
      await deleteCostRecord(batch.id, costId);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to delete expense.' });
    }
  };

  const filteredCosts =
    filterCurrency === 'ALL' ? costs : costs.filter((c) => c.currency === filterCurrency);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-semibold text-slate-900">
          Production Costs (USD &amp; ZiG Unmerged) · {batch.batchCode}
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Log feed phases, veterinary inputs, energy, labor, and processing costs in the exact currency paid so USD cost exposure stays transparent.
        </p>
      </div>

      {/* Unmerged Cost Summaries */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">USD Cost Breakdown</h3>
            <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
              {formatCurrency(analytics.usd.totalCosts, 'USD')}
            </span>
          </div>
          <div className="space-y-1.5 text-xs">
            {Object.entries(analytics.usd.costByCategory).length === 0 ? (
              <p className="text-slate-500">No USD expenses logged yet.</p>
            ) : (
              Object.entries(analytics.usd.costByCategory).map(([cat, total]) => (
                <div key={cat} className="flex justify-between text-slate-700">
                  <span>{cat}</span>
                  <span className="font-mono tabular-nums font-medium">{formatCurrency(total, 'USD')}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">ZiG Cost Breakdown</h3>
            <span className="font-mono tabular-nums text-sm font-semibold text-slate-900">
              {formatCurrency(analytics.zig.totalCosts, 'ZiG')}
            </span>
          </div>
          <div className="space-y-1.5 text-xs">
            {Object.entries(analytics.zig.costByCategory).length === 0 ? (
              <p className="text-slate-500">No ZiG expenses logged yet.</p>
            ) : (
              Object.entries(analytics.zig.costByCategory).map(([cat, total]) => (
                <div key={cat} className="flex justify-between text-slate-700">
                  <span>{cat}</span>
                  <span className="font-mono tabular-nums font-medium">{formatCurrency(total, 'ZiG')}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {!isClosed && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Expense Entry' : 'Record Expense Entry'}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CostCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Supplier</label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.SUPPLIER_MAX}
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="Profeeds, Agrivet, etc."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Description</label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.DESCRIPTION_MAX}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. 20 x 50kg Grower Pellet bags"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Quantity</label>
              <input
                type="number"
                required
                min={0.01}
                step="0.1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Unit</label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.UNIT_MAX}
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="bags, liters, hrs"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Currency</label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                {CURRENCIES.map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setCurrency(cur)}
                    className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      currency === cur
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Amount ({currency})</label>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Method</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CostStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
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
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Saving...' : editingId ? 'Update Expense' : `Add ${currency} Cost`}</span>
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Cost Entries ({filteredCosts.length})
          </h3>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'USD', 'ZiG'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterCurrency(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterCurrency === tab
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'ALL' ? 'All Currencies' : `${tab} Only`}
              </button>
            ))}
          </div>
        </div>

        {filteredCosts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No cost records logged for this filter yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Supplier</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3">Currency</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Method</th>
                  <th className="py-2.5 px-3">Status</th>
                  {!isClosed && <th className="py-2.5 px-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCosts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">{c.date}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">{c.category}</td>
                    <td className="py-2.5 px-3 text-slate-700">{c.supplier}</td>
                    <td className="py-2.5 px-3 text-slate-600 max-w-56 truncate" title={c.description}>
                      {c.description}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                      {c.quantity} {c.unit}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">{c.currency}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right font-medium text-slate-900">
                      {c.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{c.method}</td>
                    <td
                      className={`py-2.5 px-3 font-medium whitespace-nowrap ${
                        c.status === 'Paid' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {c.status}
                    </td>
                    {!isClosed && (
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => startEdit(c)}
                          aria-label="Edit expense"
                          className="p-1 text-slate-500 hover:text-slate-900 mr-1 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(c.id)}
                          aria-label="Delete expense"
                          className="p-1 text-slate-500 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
