import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../client/AuthContext';
import type { DbkExperienceResolved } from '../../experience/types';
import { AlertCircle, CheckCircle2, Clock3, LockKeyhole, RefreshCw, Wallet } from 'lucide-react';

interface TillShift {
  shiftId: string;
  branchId: string;
  cashierId: string;
  status: 'OPEN' | 'CLOSED';
  openingFloatKes: number;
  cashSalesKes: number;
  cashExpensesKes: number;
  cashTransactions: number;
  openedAt: string;
  closedAt?: string;
}
interface Reconciliation {
  expectedCashKes: number;
  declaredCashKes: number;
  cashDropKes: number;
  varianceKes: number;
}
const kes = (value: number) => `KES ${value.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const TillReconciliationView: React.FC<{ experience: DbkExperienceResolved }> = ({ experience }) => {
  const { getIdToken } = useAuth();
  const [activeShift, setActiveShift] = useState<TillShift | null>(null);
  const [openingFloat, setOpeningFloat] = useState('0');
  const [countedCash, setCountedCash] = useState('');
  const [cashDrop, setCashDrop] = useState('0');
  const [closeNote, setCloseNote] = useState('');
  const [lastReconciliation, setLastReconciliation] = useState<Reconciliation | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const request = useCallback(async (path: string, method = 'GET', body?: Record<string, unknown>) => {
    const token = await getIdToken();
    if (!token) throw new Error('Your session has expired. Sign in again.');
    const response = await fetch(path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error?.message || 'The till operation could not be completed.');
    return data;
  }, [getIdToken]);

  const loadShift = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = `?branchId=${encodeURIComponent(experience.activeBranch.branchId)}`;
      const data = await request(`/api/experience/till/${encodeURIComponent(experience.dbkId)}/active${query}`);
      setActiveShift(data.activeShift || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load the till shift.');
    } finally {
      setLoading(false);
    }
  }, [experience.activeBranch.branchId, experience.dbkId, request]);

  useEffect(() => { void loadShift(); }, [loadShift]);

  const openShift = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const data = await request(`/api/experience/till/${encodeURIComponent(experience.dbkId)}/open`, 'POST', {
        branchId: experience.activeBranch.branchId,
        openingFloatKes: Number(openingFloat),
      });
      setActiveShift(data.shift);
      setLastReconciliation(null);
      setNotice('Till opened. Cash sales will now be counted against this shift.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open the till.');
    } finally {
      setSaving(false);
    }
  };

  const closeShift = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const data = await request(`/api/experience/till/${encodeURIComponent(experience.dbkId)}/close`, 'POST', {
        branchId: experience.activeBranch.branchId,
        declaredCashKes: Number(countedCash),
        cashDropKes: Number(cashDrop),
        note: closeNote,
      });
      setLastReconciliation(data.reconciliation);
      setActiveShift(null);
      setCountedCash('');
      setCashDrop('0');
      setCloseNote('');
      setNotice('Till closed and reconciliation recorded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to close the till.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <header className="rounded-2xl bg-neutral-950 p-6 text-white">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white/10 p-3"><Wallet className="h-6 w-6" /></div>
          <div>
            <h1 className="text-xl font-bold">Till reconciliation</h1>
            <p className="mt-1 text-sm text-neutral-300">{experience.displayName} · {experience.activeBranch.name}</p>
          </div>
        </div>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-neutral-300">Open a cashier shift before taking cash payments. TDBK records cash sales in the same transaction as the sale and calculates the expected drawer balance at close.</p>
      </header>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{notice}</div>}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-neutral-200 bg-white p-12 text-sm text-neutral-500"><RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading till status…</div>
      ) : activeShift ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <article className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-900"><Clock3 className="h-4 w-4" /> Shift currently open</div>
            <div className="mt-4 text-xs text-emerald-800">Opened {new Date(activeShift.openedAt).toLocaleString()}</div>
            <div className="mt-5 space-y-3">
              <div className="flex justify-between text-sm"><span>Opening float</span><strong>{kes(activeShift.openingFloatKes)}</strong></div>
              <div className="flex justify-between text-sm"><span>Cash sales</span><strong>{kes(activeShift.cashSalesKes)}</strong></div>
              <div className="flex justify-between text-sm"><span>Cash transactions</span><strong>{activeShift.cashTransactions}</strong></div>
              <div className="flex justify-between text-sm"><span>Cash expenses</span><strong>{kes(activeShift.cashExpensesKes || 0)}</strong></div>
              <div className="border-t border-emerald-200 pt-3 flex justify-between text-sm"><span className="font-semibold">Expected before drops</span><strong>{kes(activeShift.openingFloatKes + activeShift.cashSalesKes - (activeShift.cashExpensesKes || 0))}</strong></div>
            </div>
          </article>
          <form onSubmit={closeShift} className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5">
            <h2 className="font-bold text-neutral-900">Close and count drawer</h2>
            <label className="block text-sm font-medium text-neutral-700">Cash drop / banking amount (KES)
              <input type="number" min="0" step="0.01" required value={cashDrop} onChange={(event) => setCashDrop(event.target.value)} className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-3" />
            </label>
            <label className="block text-sm font-medium text-neutral-700">Physical cash counted (KES)
              <input type="number" min="0" step="0.01" required value={countedCash} onChange={(event) => setCountedCash(event.target.value)} className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-3" />
            </label>
            <label className="block text-sm font-medium text-neutral-700">Closing note (optional)
              <textarea value={closeNote} onChange={(event) => setCloseNote(event.target.value)} maxLength={500} rows={2} className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-2" />
            </label>
            <button disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"><LockKeyhole className="h-4 w-4" />{saving ? 'Closing shift…' : 'Close till and reconcile'}</button>
          </form>
        </div>
      ) : (
        <form onSubmit={openShift} className="max-w-xl rounded-2xl border border-neutral-200 bg-white p-6">
          <div className="mb-4 flex items-center gap-2 text-neutral-900"><Wallet className="h-5 w-5" /><h2 className="font-bold">Open cashier shift</h2></div>
          <p className="mb-5 text-sm leading-6 text-neutral-600">Record the cash float placed in the drawer before trading begins. Cash sales will be added automatically to this shift.</p>
          <label className="block text-sm font-medium text-neutral-700">Opening float (KES)
            <input type="number" min="0" step="0.01" required value={openingFloat} onChange={(event) => setOpeningFloat(event.target.value)} className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-3" />
          </label>
          <button disabled={saving} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Opening shift…' : 'Open till'}</button>
        </form>
      )}

      {lastReconciliation && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <h2 className="font-bold text-neutral-900">Last reconciliation</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-neutral-50 p-4"><div className="text-xs text-neutral-500">Expected cash</div><div className="mt-1 text-lg font-bold">{kes(lastReconciliation.expectedCashKes)}</div></div>
            <div className="rounded-xl bg-neutral-50 p-4"><div className="text-xs text-neutral-500">Counted cash</div><div className="mt-1 text-lg font-bold">{kes(lastReconciliation.declaredCashKes)}</div></div>
            <div className="rounded-xl bg-neutral-50 p-4"><div className="text-xs text-neutral-500">Cash drop</div><div className="mt-1 text-lg font-bold">{kes(lastReconciliation.cashDropKes)}</div></div>
            <div className="rounded-xl bg-neutral-50 p-4"><div className="text-xs text-neutral-500">Variance</div><div className={`mt-1 text-lg font-bold ${lastReconciliation.varianceKes === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{kes(lastReconciliation.varianceKes)}</div></div>
          </div>
        </section>
      )}
      <div className="flex justify-end"><button type="button" onClick={() => void loadShift()} disabled={loading || saving} className="text-xs font-semibold text-neutral-500 hover:text-neutral-900">Refresh till status</button></div>
    </section>
  );
};
