import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../client/AuthContext';
import type { DbkExperienceResolved, ExperienceEntityRecord } from '../../experience/types';
import { AlertCircle, PlusCircle, RefreshCw, Wallet } from 'lucide-react';

const categories = ['UTILITIES', 'TRANSPORT', 'CLEANING', 'REPAIRS', 'STAFF_WELFARE', 'PACKAGING', 'SUPPLIES', 'OTHER'];
const kes = (value: number) => `KES ${value.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const RetailExpensesView: React.FC<{ experience: DbkExperienceResolved }> = ({ experience }) => {
  const { getIdToken } = useAuth();
  const [records, setRecords] = useState<ExperienceEntityRecord[]>([]);
  const [amountKes, setAmountKes] = useState('');
  const [expenseId, setExpenseId] = useState('');
  const [category, setCategory] = useState('SUPPLIES');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'MPESA' | 'CARD' | 'BANK_TRANSFER'>('CASH');
  const [description, setDescription] = useState('');
  const [receiptReference, setReceiptReference] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const api = useCallback(async (method: string, body?: Record<string, unknown>) => {
    const token = await getIdToken();
    if (!token) throw new Error('Your session has expired. Sign in again.');
    const response = await fetch(`/api/experience/finance/${encodeURIComponent(experience.dbkId)}/expenses?branchId=${encodeURIComponent(experience.activeBranch.branchId)}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify({ ...body, branchId: experience.activeBranch.branchId }) } : {}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || 'Finance operation could not be completed.');
    return data;
  }, [experience.activeBranch.branchId, experience.dbkId, getIdToken]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api('GET');
      setRecords(Array.isArray(data.records) ? data.records : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load expenses.');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const requestId = expenseId || `expense_${crypto.randomUUID().replace(/-/g, '')}`;
      setExpenseId(requestId);
      await api('POST', { expenseId: requestId, amountKes: Number(amountKes), category, paymentMethod, description, receiptReference });
      setExpenseId('');
      setAmountKes('');
      setDescription('');
      setReceiptReference('');
      setNotice('Expense recorded in the branch finance ledger.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record expense.');
    } finally {
      setSaving(false);
    }
  };

  const total = records.reduce((sum, record) => sum + Number(record.attributes?.amountKes || 0), 0);
  const cashTotal = records.filter((record) => record.attributes?.paymentMethod === 'CASH').reduce((sum, record) => sum + Number(record.attributes?.amountKes || 0), 0);

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <header className="rounded-2xl bg-neutral-950 p-6 text-white">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white/10 p-3"><Wallet className="h-6 w-6" /></div>
          <div><h1 className="text-xl font-bold">Store expenses</h1><p className="mt-1 text-sm text-neutral-300">{experience.displayName} · {experience.activeBranch.name}</p></div>
        </div>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-neutral-300">Record operating expenses against this branch. Cash expenses are deducted from the active cashier's expected drawer balance automatically.</p>
      </header>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5"><div className="text-xs text-neutral-500">Recorded expenses</div><div className="mt-2 text-2xl font-black text-neutral-900">{loading ? '—' : kes(total)}</div><div className="mt-1 text-xs text-neutral-500">{records.length} expense record(s)</div></div>
        <div className="rounded-2xl border border-neutral-200 bg-white p-5"><div className="text-xs text-neutral-500">Cash expenses</div><div className="mt-2 text-2xl font-black text-neutral-900">{loading ? '—' : kes(cashTotal)}</div><div className="mt-1 text-xs text-neutral-500">Deducted from till cash when recorded</div></div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5">
          <div className="flex items-center gap-2"><PlusCircle className="h-5 w-5 text-emerald-700" /><h2 className="font-bold text-neutral-900">Record an expense</h2></div>
          <label className="block text-sm font-medium text-neutral-700">Amount (KES)<input type="number" min="0.01" step="0.01" required value={amountKes} onChange={(event) => setAmountKes(event.target.value)} className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-3" /></label>
          <label className="block text-sm font-medium text-neutral-700">Category<select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-3">{categories.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></label>
          <label className="block text-sm font-medium text-neutral-700">Paid using<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as typeof paymentMethod)} className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-3"><option value="CASH">Cash from till</option><option value="MPESA">M-Pesa</option><option value="CARD">Card</option><option value="BANK_TRANSFER">Bank transfer</option></select></label>
          {paymentMethod === 'CASH' && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">A cashier must have an open till shift. This expense will reduce the expected cash at shift close.</p>}
          <label className="block text-sm font-medium text-neutral-700">Description<input required minLength={3} maxLength={240} value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-3" placeholder="e.g. Shop electricity token" /></label>
          <label className="block text-sm font-medium text-neutral-700">Receipt / reference (optional)<input maxLength={120} value={receiptReference} onChange={(event) => setReceiptReference(event.target.value)} className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-3" /></label>
          <button disabled={saving} className="w-full rounded-xl bg-neutral-950 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Recording…' : 'Record expense'}</button>
        </form>

        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between"><h2 className="font-bold text-neutral-900">Recent expenses</h2><button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-500"><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh</button></div>
          {loading ? <p className="py-8 text-center text-sm text-neutral-500">Loading expenses…</p> : records.length === 0 ? <p className="py-8 text-center text-sm text-neutral-500">No expenses recorded for this branch yet.</p> : (
            <div className="space-y-2">
              {records.slice(0, 30).map((record) => (
                <article key={record.id} className="rounded-xl border border-neutral-100 bg-neutral-50 p-3">
                  <div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="truncate text-sm font-semibold text-neutral-900">{String(record.attributes?.description || record.secondaryIdentifier || 'Expense')}</div><div className="mt-1 text-[11px] text-neutral-500">{String(record.attributes?.category || 'OTHER').replaceAll('_', ' ')} · {String(record.attributes?.paymentMethod || '')}</div></div><strong className="shrink-0 text-sm text-neutral-900">{kes(Number(record.attributes?.amountKes || 0))}</strong></div>
                  <div className="mt-2 text-[10px] text-neutral-400">{new Date(record.attributes?.recordedAt as string || record.createdAt).toLocaleString()}{record.attributes?.receiptReference ? ` · Ref ${String(record.attributes.receiptReference)}` : ''}</div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </section>
  );
};
