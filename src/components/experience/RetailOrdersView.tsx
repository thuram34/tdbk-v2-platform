import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock3, Copy, ExternalLink, Globe2, LoaderCircle, MapPin, PackageCheck, RefreshCw, Truck, XCircle } from 'lucide-react';

type RetailOrder = {
  id: string;
  status: string;
  branchId?: string;
  attributes?: {
    customerName?: string;
    customerPhone?: string;
    fulfilmentType?: 'PICKUP' | 'DELIVERY';
    deliveryAddress?: string | null;
    deliveryInstructions?: string | null;
    items?: Array<{ inventoryRecordId: string; itemName?: string; skuCode?: string; quantity: number; unitPriceKes: number; lineTotalKes: number }>;
    totalAmountKes?: number;
    paymentStatus?: string;
    paymentMethod?: string;
    reservationExpiresAt?: string;
    createdAt?: string;
  };
};

interface RetailOrdersViewProps {
  tenantId: string;
  branchId: string;
  getIdToken: () => Promise<string | null>;
}

const money = (value: number) => new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 2 }).format(value);

export const RetailOrdersView: React.FC<RetailOrdersViewProps> = ({ tenantId, branchId, getIdToken }) => {
  const [orders, setOrders] = useState<RetailOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [storefrontEnabled, setStorefrontEnabled] = useState(false);
  const [savingStorefront, setSavingStorefront] = useState(false);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Your session has expired. Sign in again.');
      const response = await fetch(`/api/experience/orders/${encodeURIComponent(tenantId)}?branchId=${encodeURIComponent(branchId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error?.message || 'Unable to load online orders.');
      setOrders(Array.isArray(data.records) ? data.records : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load online orders.');
    } finally {
      setLoading(false);
    }
  }, [tenantId, branchId, getIdToken]);

  useEffect(() => { void loadOrders(); }, [loadOrders]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await getIdToken();
        if (!token) return;
        const response = await fetch(`/api/experience/storefront/${encodeURIComponent(tenantId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await response.json().catch(() => ({}));
        if (active && response.ok) setStorefrontEnabled(data.settings?.enabled === true);
      } catch {
        if (active) setStorefrontEnabled(false);
      }
    })();
    return () => { active = false; };
  }, [tenantId, getIdToken]);

  const toggleStorefront = async () => {
    setSavingStorefront(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Your session has expired. Sign in again.');
      const response = await fetch(`/api/experience/storefront/${encodeURIComponent(tenantId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ enabled: !storefrontEnabled, pickupEnabled: true, deliveryEnabled: true }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error?.message || 'Unable to update your storefront.');
      setStorefrontEnabled(data.settings?.enabled === true);
      setNotice(data.settings?.enabled ? 'Your public storefront is now published.' : 'Your public storefront has been unpublished.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update your storefront.');
    } finally {
      setSavingStorefront(false);
    }
  };

  const storefrontUrl = `${window.location.origin}/shop/${encodeURIComponent(tenantId)}?branchId=${encodeURIComponent(branchId)}`;
  const copyStorefrontUrl = async () => {
    try {
      await navigator.clipboard.writeText(storefrontUrl);
      setNotice('Storefront link copied.');
    } catch {
      setNotice(storefrontUrl);
    }
  };

  const runOrderAction = async (order: RetailOrder, action: 'cash' | string) => {
    setBusyOrderId(order.id);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Your session has expired. Sign in again.');
      const isCash = action === 'cash';
      const url = isCash
        ? `/api/experience/orders/${encodeURIComponent(tenantId)}/${encodeURIComponent(order.id)}/cash-payment`
        : `/api/experience/orders/${encodeURIComponent(tenantId)}/${encodeURIComponent(order.id)}/status`;
      const response = await fetch(url, {
        method: isCash ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(isCash ? { branchId } : { branchId, status: action }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error?.message || 'The order action was rejected.');
      setNotice(isCash ? `Cash payment recorded for ${order.id}.` : `${order.id} moved to ${action}.`);
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The order action failed.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const nextStatus = (order: RetailOrder): string | null => {
    switch (order.status) {
      case 'PLACED': return 'ACCEPTED';
      case 'ACCEPTED': return 'PICKING';
      case 'PICKING': return 'PACKED';
      case 'PACKED': return 'READY';
      case 'READY': return order.attributes?.fulfilmentType === 'DELIVERY' ? 'DISPATCHED' : 'COMPLETED';
      case 'DISPATCHED': return 'COMPLETED';
      default: return null;
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Customer orders</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">Online order queue</h2>
          <p className="mt-1 text-sm text-neutral-500">Prepare, collect and dispatch orders from this branch.</p>
        </div>
        <button type="button" onClick={() => void loadOrders()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh orders
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white p-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-800"><Globe2 className="h-5 w-5" /></div>
          <div><p className="text-sm font-bold text-neutral-900">Customer storefront</p><p className="mt-1 text-xs text-neutral-500">{storefrontEnabled ? 'Published — customers can browse and place orders.' : 'Not published — only staff can see the store catalogue.'}</p>
            {storefrontEnabled && <p className="mt-2 break-all text-xs font-semibold text-emerald-800">{storefrontUrl}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {storefrontEnabled && <><a href={storefrontUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-bold text-neutral-700"><ExternalLink className="h-3.5 w-3.5" /> Open shop</a><button type="button" onClick={() => void copyStorefrontUrl()} className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-bold text-neutral-700"><Copy className="h-3.5 w-3.5" /> Copy link</button></>}
          <button type="button" disabled={savingStorefront} onClick={() => void toggleStorefront()} className={`rounded-lg px-3 py-2 text-xs font-bold text-white disabled:opacity-50 ${storefrontEnabled ? 'bg-neutral-700' : 'bg-emerald-700'}`}>{savingStorefront ? 'Saving…' : storefrontEnabled ? 'Unpublish shop' : 'Publish shop'}</button>
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-neutral-200 bg-white p-12 text-sm text-neutral-500"><LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Loading orders…</div>
      ) : orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white p-12 text-center">
          <PackageCheck className="mx-auto h-8 w-8 text-neutral-300" />
          <h3 className="mt-3 text-sm font-bold text-neutral-800">No online orders yet</h3>
          <p className="mt-1 text-sm text-neutral-500">New orders for this branch will appear here.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.sort((a, b) => String(b.attributes?.createdAt || b.id).localeCompare(String(a.attributes?.createdAt || a.id))).map((order) => {
            const attributes = order.attributes || {};
            const isBusy = busyOrderId === order.id;
            const next = nextStatus(order);
            const canCancel = ['PLACED', 'ACCEPTED', 'PICKING'].includes(order.status);
            const canRecordCash = attributes.paymentStatus !== 'PAID' && order.status !== 'CANCELLED' && order.status !== 'COMPLETED' && attributes.paymentMethod === 'CASH';
            return (
              <article key={order.id} className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-black text-neutral-950">{order.id}</h3>
                      <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-neutral-700">{order.status}</span>
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${attributes.paymentStatus === 'PAID' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{attributes.paymentStatus || 'PAYMENT PENDING'}</span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-neutral-800">{attributes.customerName || 'Customer'} · {attributes.customerPhone || 'No phone'}</p>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-neutral-500">
                      {attributes.fulfilmentType === 'DELIVERY' ? <Truck className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5" />}
                      {attributes.fulfilmentType === 'DELIVERY' ? attributes.deliveryAddress : 'Customer collection'}
                    </p>
                  </div>
                  <p className="text-lg font-black tabular-nums text-neutral-950">{money(Number(attributes.totalAmountKes || 0))}</p>
                </div>
                <div className="mt-4 border-t border-neutral-100 pt-3">
                  <div className="space-y-1.5">
                    {(attributes.items || []).map((item) => (
                      <div key={item.inventoryRecordId} className="flex items-center justify-between gap-3 text-xs">
                        <span className="min-w-0 truncate text-neutral-700">{item.quantity} × {item.itemName || item.skuCode || item.inventoryRecordId}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-neutral-800">{money(Number(item.lineTotalKes || 0))}</span>
                      </div>
                    ))}
                  </div>
                  {attributes.deliveryInstructions && <p className="mt-3 rounded-lg bg-neutral-50 p-2.5 text-xs text-neutral-600">Delivery instructions: {attributes.deliveryInstructions}</p>}
                </div>
                {order.status !== 'COMPLETED' && order.status !== 'CANCELLED' && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-neutral-100 pt-3">
                    {canRecordCash && <button type="button" disabled={isBusy} onClick={() => void runOrderAction(order, 'cash')} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 disabled:opacity-50"><CheckCircle2 className="h-3.5 w-3.5" /> Record cash received</button>}
                    {next && (next !== 'COMPLETED' || attributes.paymentStatus === 'PAID') && <button type="button" disabled={isBusy} onClick={() => void runOrderAction(order, next)} className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-950 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{isBusy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Clock3 className="h-3.5 w-3.5" />} {next === 'ACCEPTED' ? 'Accept order' : next === 'PICKING' ? 'Start picking' : next === 'PACKED' ? 'Mark packed' : next === 'READY' ? 'Mark ready' : next === 'DISPATCHED' ? 'Dispatch order' : 'Complete collection'}</button>}
                    {canCancel && <button type="button" disabled={isBusy} onClick={() => void runOrderAction(order, 'CANCELLED')} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50"><XCircle className="h-3.5 w-3.5" /> Cancel</button>}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
