import { useState, type FormEvent } from 'react';
import { Download, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  VALIDATION_LIMITS,
  type Batch,
  type CurrencyCode,
  type PaymentMethod,
  type SaleFormType,
  type SaleRecord,
  type SaleStatus,
} from '../types/broiler';
import { formatCurrency, type BatchAnalytics } from '../lib/broilerCurves';
import { deleteSaleRecord, saveSaleRecord } from '../lib/firestoreService';

interface Props {
  batch: Batch;
  sales: SaleRecord[];
  analytics: BatchAnalytics;
}

const FORMS: SaleFormType[] = ['Live', 'Dressed', 'Portions'];
const CURRENCIES: CurrencyCode[] = ['USD', 'ZiG'];
const METHODS: PaymentMethod[] = ['Cash', 'EcoCash', 'Bank Transfer', 'ZiG Swipe', 'Credit'];
const STATUSES: SaleStatus[] = ['Paid', 'Partial', 'Unpaid', 'Overdue'];

function deriveStatus(totalDue: number, paid: number, dueDate: string): SaleStatus {
  const bal = Number((totalDue - paid).toFixed(2));
  if (bal <= 0 && totalDue > 0) return 'Paid';
  const today = new Date().toISOString().slice(0, 10);
  if (dueDate < today && bal > 0) return 'Overdue';
  if (paid > 0 && bal > 0) return 'Partial';
  return 'Unpaid';
}

export function SalesLedgerView({ batch, sales, analytics }: Props) {
  const today = new Date().toISOString().slice(0, 10);

  const [filterCurrency, setFilterCurrency] = useState<'ALL' | CurrencyCode>('ALL');
  const [editingId, setEditingId] = useState<string | null>(null);

  const [date, setDate] = useState(today);
  const [buyer, setBuyer] = useState('');
  const [form, setForm] = useState<SaleFormType>('Live');
  const [birds, setBirds] = useState('50');
  const [totalWeightKg, setTotalWeightKg] = useState('95');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [totalDue, setTotalDue] = useState('300');
  const [paid, setPaid] = useState('300');
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [dueDate, setDueDate] = useState(today);
  const [status, setStatus] = useState<SaleStatus>('Paid');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const isClosed = batch.status === 'closed';
  const computedBalance = Number(((Number(totalDue) || 0) - (Number(paid) || 0)).toFixed(2));

  const resetForm = () => {
    const t = new Date().toISOString().slice(0, 10);
    setEditingId(null);
    setDate(t);
    setBuyer('');
    setForm('Live');
    setBirds('50');
    setTotalWeightKg('95');
    setCurrency('USD');
    setTotalDue('300');
    setPaid('300');
    setMethod('Cash');
    setDueDate(t);
    setStatus('Paid');
    setNotes('');
  };

  const handleAmountChange = (nextDue: string, nextPaid: string, nextDueDate: string) => {
    setTotalDue(nextDue);
    setPaid(nextPaid);
    setDueDate(nextDueDate);
    setStatus(deriveStatus(Number(nextDue) || 0, Number(nextPaid) || 0, nextDueDate));
  };

  const startEdit = (row: SaleRecord) => {
    setEditingId(row.id);
    setDate(row.date);
    setBuyer(row.buyer);
    setForm(row.form);
    setBirds(String(row.birds));
    setTotalWeightKg(String(row.totalWeightKg));
    setCurrency(row.currency);
    setTotalDue(String(row.totalDue));
    setPaid(String(row.paid));
    setMethod(row.method);
    setDueDate(row.dueDate);
    setStatus(row.status);
    setNotes(row.notes);
    setFeedback(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isClosed) return;
    if (!buyer.trim()) {
      setFeedback({ type: 'err', text: 'Buyer name is required.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await saveSaleRecord(
        batch.id,
        {
          date,
          buyer: buyer.trim(),
          form,
          birds: Number(birds) || 1,
          totalWeightKg: Number(totalWeightKg) || 0,
          currency,
          totalDue: Number(totalDue) || 0,
          paid: Number(paid) || 0,
          method,
          balance: computedBalance,
          dueDate,
          status,
          notes: notes.trim(),
        },
        editingId ?? undefined,
      );
      setFeedback({
        type: 'ok',
        text: editingId
          ? 'Sale entry updated.'
          : `${currency} sale recorded in unmerged ledger.`,
      });
      resetForm();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save sale.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (saleId: string) => {
    if (isClosed) return;
    try {
      await deleteSaleRecord(batch.id, saleId);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Unable to delete sale.' });
    }
  };

  const filteredSales =
    filterCurrency === 'ALL' ? sales : sales.filter((s) => s.currency === filterCurrency);

  const exportCsv = () => {
    const headers = [
      'Date',
      'Buyer',
      'Form',
      'Birds',
      'Total wt (kg)',
      'Currency',
      'Total due',
      'Paid',
      'Method',
      'Balance',
      'Due date',
      'Status',
    ];
    const lines = [
      headers.join(','),
      ...filteredSales.map((s) =>
        [
          s.date,
          `"${s.buyer.replace(/"/g, '""')}"`,
          s.form,
          s.birds,
          s.totalWeightKg,
          s.currency,
          s.totalDue.toFixed(2),
          s.paid.toFixed(2),
          s.method,
          s.balance.toFixed(2),
          s.dueDate,
          s.status,
        ].join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${batch.batchCode}_sales_${filterCurrency.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Sales Ledger (USD &amp; ZiG Unmerged) · {batch.batchCode}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Structured to match your sales ledger template. USD and ZiG invoices, collections, and balances are strictly separated and never merged.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          disabled={filteredSales.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      {/* Unmerged Currency Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">USD Sales Book</h3>
            <span className="text-xs text-slate-500">United States Dollar only</span>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <div className="text-xs text-slate-500">Total Billed</div>
              <div className="font-mono tabular-nums font-semibold text-slate-900 text-base mt-0.5">
                {formatCurrency(analytics.usd.salesBilled, 'USD')}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Collected</div>
              <div className="font-mono tabular-nums font-semibold text-emerald-700 text-base mt-0.5">
                {formatCurrency(analytics.usd.salesCollected, 'USD')}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Receivable Bal</div>
              <div className="font-mono tabular-nums font-semibold text-amber-700 text-base mt-0.5">
                {formatCurrency(analytics.usd.receivablesBalance, 'USD')}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">ZiG Sales Book</h3>
            <span className="text-xs text-slate-500">Zimbabwe Gold only</span>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <div className="text-xs text-slate-500">Total Billed</div>
              <div className="font-mono tabular-nums font-semibold text-slate-900 text-base mt-0.5">
                {formatCurrency(analytics.zig.salesBilled, 'ZiG')}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Collected</div>
              <div className="font-mono tabular-nums font-semibold text-emerald-700 text-base mt-0.5">
                {formatCurrency(analytics.zig.salesCollected, 'ZiG')}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Receivable Bal</div>
              <div className="font-mono tabular-nums font-semibold text-amber-700 text-base mt-0.5">
                {formatCurrency(analytics.zig.receivablesBalance, 'ZiG')}
              </div>
            </div>
          </div>
        </div>
      </div>

      {!isClosed && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {editingId ? 'Edit Sale Transaction' : 'Record Sale Transaction'}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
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
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Buyer</label>
              <input
                type="text"
                required
                maxLength={VALIDATION_LIMITS.BUYER_MAX}
                value={buyer}
                onChange={(e) => setBuyer(e.target.value)}
                placeholder="Customer, butchery, or lodge name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Form</label>
              <select
                value={form}
                onChange={(e) => setForm(e.target.value as SaleFormType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {FORMS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Birds</label>
              <input
                type="number"
                required
                min={1}
                max={500000}
                value={birds}
                onChange={(e) => setBirds(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Total wt (kg)</label>
              <input
                type="number"
                required
                min={0}
                step="0.1"
                value={totalWeightKg}
                onChange={(e) => setTotalWeightKg(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Total due ({currency})</label>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={totalDue}
                onChange={(e) => handleAmountChange(e.target.value, paid, dueDate)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Paid ({currency})</label>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={paid}
                onChange={(e) => handleAmountChange(totalDue, e.target.value, dueDate)}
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
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Due date</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => handleAmountChange(totalDue, paid, e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SaleStatus)}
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

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Notes · Calculated Balance: <span className="font-mono tabular-nums">{formatCurrency(computedBalance, currency)}</span>
              </label>
              <input
                type="text"
                maxLength={VALIDATION_LIMITS.SALE_NOTES_MAX}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Payment terms, invoice reference, or delivery details"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{saving ? 'Saving...' : editingId ? 'Update Sale' : `Add ${currency} Sale`}</span>
            </button>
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
        </form>
      )}

      {/* Sales Table matching PDF columns */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Sales Transactions ({filteredSales.length})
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

        {filteredSales.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No sales records match this currency filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Buyer</th>
                  <th className="py-2.5 px-3">Form</th>
                  <th className="py-2.5 px-3 text-right">Birds</th>
                  <th className="py-2.5 px-3 text-right">Total wt (kg)</th>
                  <th className="py-2.5 px-3">Currency</th>
                  <th className="py-2.5 px-3 text-right">Total due</th>
                  <th className="py-2.5 px-3 text-right">Paid</th>
                  <th className="py-2.5 px-3">Method</th>
                  <th className="py-2.5 px-3 text-right">Balance</th>
                  <th className="py-2.5 px-3">Due date</th>
                  <th className="py-2.5 px-3">Status</th>
                  {!isClosed && <th className="py-2.5 px-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">{s.date}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 max-w-44 truncate" title={s.buyer}>
                      {s.buyer}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{s.form}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right">{s.birds}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right">{s.totalWeightKg.toFixed(1)}</td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">{s.currency}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                      {s.totalDue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-right text-emerald-700">
                      {s.paid.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{s.method}</td>
                    <td
                      className={`py-2.5 px-3 font-mono tabular-nums text-right font-medium ${
                        s.balance > 0 ? 'text-amber-700' : 'text-slate-600'
                      }`}
                    >
                      {s.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">{s.dueDate}</td>
                    <td
                      className={`py-2.5 px-3 font-medium whitespace-nowrap ${
                        s.status === 'Paid'
                          ? 'text-emerald-700'
                          : s.status === 'Overdue'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {s.status}
                    </td>
                    {!isClosed && (
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => startEdit(s)}
                          aria-label="Edit sale"
                          className="p-1 text-slate-500 hover:text-slate-900 mr-1 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(s.id)}
                          aria-label="Delete sale"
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
