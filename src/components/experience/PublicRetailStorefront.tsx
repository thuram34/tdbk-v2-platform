import React, { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CheckCircle2, LoaderCircle, MapPin, Minus, Plus, Search, ShoppingBag, Store, Truck, X } from 'lucide-react';

type StoreProduct = {
  id: string;
  skuCode: string;
  name: string;
  description: string;
  category: string;
  unitOfMeasure: string;
  unitPriceKes: number;
  imageUrl: string | null;
  inStock: boolean;
};
type StorefrontData = {
  dbkId: string;
  name: string;
  description: string;
  phone: string;
  branchId: string;
  branchName: string;
  location?: { county?: string; town?: string; address?: string } | null;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  deliveryNotice: string;
};
type CartLine = { product: StoreProduct; quantity: number };

const kes = (amount: number) => new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 2 }).format(amount);

export function PublicRetailStorefront({ dbkId }: { dbkId: string }) {
  const [store, setStore] = useState<StorefrontData | null>(null);
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{ orderId: string; total: number } | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [fulfilmentType, setFulfilmentType] = useState<'PICKUP' | 'DELIVERY'>('PICKUP');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [website, setWebsite] = useState('');
  const [checkoutAttemptId, setCheckoutAttemptId] = useState(() => crypto.randomUUID());

  useEffect(() => {
    document.title = 'Shop Online';
    let active = true;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const branchId = new URLSearchParams(window.location.search).get('branchId');
        const suffix = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
        const response = await fetch(`/api/public/retail/${encodeURIComponent(dbkId)}${suffix}`);
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error?.message || 'This store is not available online right now.');
        if (!active) return;
        setStore(data.store);
        setProducts(Array.isArray(data.products) ? data.products : []);
        if (!data.store?.pickupEnabled && data.store?.deliveryEnabled) setFulfilmentType('DELIVERY');
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to open this store.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [dbkId]);

  const categories = useMemo(() => ['All', ...Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort()], [products]);
  const visibleProducts = useMemo(() => products.filter((p) => {
    const matchesCategory = category === 'All' || p.category === category;
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || p.name.toLowerCase().includes(term) || p.skuCode.toLowerCase().includes(term) || p.description.toLowerCase().includes(term);
    return matchesCategory && matchesSearch;
  }), [products, category, search]);
  const cartLines = Object.values(cart);
  const itemCount = cartLines.reduce((sum, line) => sum + line.quantity, 0);
  const total = cartLines.reduce((sum, line) => sum + line.quantity * line.product.unitPriceKes, 0);

  const changeQuantity = (product: StoreProduct, delta: number) => {
    setCart((current) => {
      const next = { ...current };
      const quantity = (next[product.id]?.quantity || 0) + delta;
      if (quantity <= 0) delete next[product.id];
      else next[product.id] = { product, quantity };
      return next;
    });
  };

  const submitOrder = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!store || !cartLines.length) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/public/retail/${encodeURIComponent(dbkId)}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': checkoutAttemptId },
        body: JSON.stringify({
          website,
          branchId: store.branchId,
          items: cartLines.map((line) => ({ inventoryRecordId: line.product.id, quantity: line.quantity })),
          customerName, customerPhone, fulfilmentType,
          deliveryAddress: fulfilmentType === 'DELIVERY' ? deliveryAddress : undefined,
          deliveryInstructions: fulfilmentType === 'DELIVERY' ? deliveryInstructions : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error?.message || 'Your order could not be submitted.');
      setSuccess({ orderId: data.order.orderId, total: data.order.totalAmountKes });
      setCheckoutAttemptId(crypto.randomUUID());
      setCart({});
      setCheckoutOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-[#f7f8f5] text-sm text-neutral-500"><LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Opening store…</main>;
  if (error && !store) return <main className="flex min-h-screen items-center justify-center bg-[#f7f8f5] px-5"><section className="max-w-md rounded-3xl border border-neutral-200 bg-white p-8 text-center"><Store className="mx-auto h-9 w-9 text-neutral-400" /><h1 className="mt-4 text-xl font-bold">Store unavailable</h1><p className="mt-2 text-sm text-neutral-500">{error}</p><a href="/" className="mt-6 inline-flex rounded-xl bg-neutral-950 px-4 py-3 text-sm font-bold text-white">Back to TDBK</a></section></main>;
  if (success) return <main className="flex min-h-screen items-center justify-center bg-[#f7f8f5] px-5 py-12"><section className="w-full max-w-lg rounded-3xl border border-neutral-200 bg-white p-8 text-center shadow-sm sm:p-10"><div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"><CheckCircle2 className="h-9 w-9" /></div><p className="mt-6 text-xs font-black uppercase tracking-[0.2em] text-emerald-700">Order received</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-neutral-950">Thank you for shopping</h1><p className="mt-3 text-sm leading-6 text-neutral-600">Your order has been sent to {store?.name}. The store will contact you to confirm fulfilment.</p><div className="mt-6 rounded-2xl bg-neutral-50 p-5 text-left"><div className="flex justify-between gap-4 text-sm"><span className="text-neutral-500">Order reference</span><strong className="text-neutral-900">{success.orderId}</strong></div><div className="mt-3 flex justify-between gap-4 text-sm"><span className="text-neutral-500">Order total</span><strong className="text-neutral-900">{kes(success.total)}</strong></div><p className="mt-3 text-xs text-neutral-500">Payment is currently arranged directly with the store at collection or delivery.</p></div><button onClick={() => setSuccess(null)} className="mt-7 w-full rounded-xl bg-[#152a24] px-4 py-3.5 text-sm font-bold text-white">Continue shopping</button></section></main>;

  return (
    <main className="min-h-screen bg-[#f7f8f5] pb-28 text-neutral-950">
      <header className="sticky top-0 z-30 border-b border-neutral-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#152a24] text-white"><Store className="h-5 w-5" /></div>
            <div className="min-w-0"><h1 className="truncate text-base font-black tracking-tight">{store?.name}</h1><p className="truncate text-xs text-neutral-500">{store?.branchName}{store?.location?.town ? ` · ${store.location.town}` : ''}</p></div>
          </div>
          <button onClick={() => setCheckoutOpen(true)} disabled={!itemCount} className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#152a24] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"><ShoppingBag className="h-4 w-4" /> Basket <span className="rounded-full bg-white/15 px-2 py-0.5">{itemCount}</span></button>
        </div>
      </header>

      <section className="bg-[#152a24] text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 md:grid-cols-[1.3fr_0.7fr] md:items-end md:py-16">
          <div><p className="text-xs font-black uppercase tracking-[0.22em] text-emerald-300">Shop online · Kenya</p><h2 className="mt-4 max-w-2xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">Your everyday shopping, made easier.</h2><p className="mt-4 max-w-xl text-sm leading-6 text-white/65">{store?.description || 'Browse available products, place your order and choose collection or delivery.'}</p></div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4"><div className="flex items-center gap-2 text-sm font-semibold"><MapPin className="h-4 w-4 text-emerald-300" /> {store?.branchName}</div><p className="mt-2 text-xs leading-5 text-white/60">{store?.location?.address || store?.location?.town || store?.location?.county || 'Store location confirmed after checkout'}</p>{store?.phone && <p className="mt-3 text-xs text-white/75">Store: {store.phone}</p>}</div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-xs font-black uppercase tracking-[0.18em] text-emerald-700">Store catalogue</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">Find what you need</h2></div>
          <label className="flex w-full items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-3 sm:max-w-sm"><Search className="h-4 w-4 text-neutral-400" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products or SKU…" className="w-full bg-transparent text-sm outline-none" /></label>
        </div>
        <div className="mt-5 flex gap-2 overflow-x-auto pb-2">{categories.map((item) => <button key={item} onClick={() => setCategory(item)} className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold ${category === item ? 'bg-[#152a24] text-white' : 'border border-neutral-200 bg-white text-neutral-600'}`}>{item}</button>)}</div>
        {error && <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
        {visibleProducts.length === 0 ? <div className="mt-6 rounded-2xl border border-dashed border-neutral-300 bg-white p-12 text-center"><ShoppingBag className="mx-auto h-8 w-8 text-neutral-300" /><p className="mt-3 text-sm font-semibold text-neutral-700">No products match this search</p><p className="mt-1 text-xs text-neutral-500">Try another product name or category.</p></div> : (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {visibleProducts.map((product) => {
              const quantity = cart[product.id]?.quantity || 0;
              return <article key={product.id} className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
                <div className="relative aspect-square bg-neutral-100">{product.imageUrl ? <img src={product.imageUrl} alt={product.name} loading="lazy" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-neutral-300"><ShoppingBag className="h-10 w-10" /></div>}<span className={`absolute left-2 top-2 rounded-full px-2 py-1 text-[9px] font-black uppercase ${product.inStock ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-200 text-neutral-600'}`}>{product.inStock ? 'In stock' : 'Out of stock'}</span></div>
                <div className="p-3 sm:p-4"><p className="truncate text-[10px] font-bold uppercase tracking-wide text-neutral-400">{product.category}</p><h3 className="mt-1 line-clamp-2 min-h-10 text-sm font-bold text-neutral-900">{product.name}</h3><p className="mt-1 text-xs text-neutral-500">Per {product.unitOfMeasure}</p><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><strong className="text-sm font-black tabular-nums">{kes(product.unitPriceKes)}</strong>{quantity ? <div className="flex items-center gap-2"><button onClick={() => changeQuantity(product,-1)} className="rounded-lg border border-neutral-200 p-1.5"><Minus className="h-3.5 w-3.5" /></button><span className="min-w-4 text-center text-xs font-bold">{quantity}</span><button onClick={() => changeQuantity(product,1)} disabled={!product.inStock} className="rounded-lg bg-[#152a24] p-1.5 text-white disabled:opacity-30"><Plus className="h-3.5 w-3.5" /></button></div> : <button onClick={() => changeQuantity(product,1)} disabled={!product.inStock} className="rounded-lg bg-[#152a24] px-3 py-2 text-[10px] font-bold text-white disabled:cursor-not-allowed disabled:bg-neutral-300">Add</button>}</div></div>
              </article>;
            })}
          </div>
        )}
      </section>

      {itemCount > 0 && <div className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200 bg-white/95 p-3 shadow-[0_-8px_30px_rgba(0,0,0,0.08)] backdrop-blur sm:hidden"><button onClick={() => setCheckoutOpen(true)} className="flex w-full items-center justify-between rounded-xl bg-[#152a24] px-4 py-3.5 text-sm font-bold text-white"><span className="flex items-center gap-2"><ShoppingBag className="h-4 w-4" /> View basket · {itemCount} items</span><span>{kes(total)}</span></button></div>}

      {checkoutOpen && <div className="fixed inset-0 z-50 flex justify-end bg-neutral-950/45" onClick={() => setCheckoutOpen(false)}><aside onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-xl flex-col overflow-y-auto bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-neutral-200 p-5"><div><p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Checkout</p><h2 className="text-xl font-semibold">Your basket</h2></div><button onClick={() => setCheckoutOpen(false)} className="rounded-full p-2 hover:bg-neutral-100"><X className="h-5 w-5" /></button></div>
        <div className="flex-1 space-y-5 p-5">
          <div className="space-y-3">{cartLines.map((line) => <div key={line.product.id} className="flex items-center gap-3"><div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-neutral-100">{line.product.imageUrl ? <img src={line.product.imageUrl} alt="" className="h-full w-full object-cover" /> : <ShoppingBag className="h-5 w-5 text-neutral-300" />}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{line.product.name}</p><p className="text-xs text-neutral-500">{line.quantity} × {kes(line.product.unitPriceKes)}</p></div><strong className="text-sm">{kes(line.quantity * line.product.unitPriceKes)}</strong><button onClick={() => changeQuantity(line.product,-line.quantity)} className="p-1 text-neutral-400"><X className="h-4 w-4" /></button></div>)}</div>
          <div className="border-t border-neutral-200 pt-4"><div className="flex justify-between text-sm"><span className="text-neutral-500">Order total</span><strong className="text-lg">{kes(total)}</strong></div><p className="mt-1 text-xs text-neutral-500">Final availability is checked when you place the order.</p></div>
          <form id="retail-public-checkout" onSubmit={submitOrder} className="space-y-4">
            <label className="hidden" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
            <h3 className="text-sm font-black">Your details</h3>
            <label className="block text-xs font-semibold text-neutral-700">Full name<input required maxLength={120} value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-200 px-3 py-3 text-sm outline-none focus:border-emerald-700" /></label>
            <label className="block text-xs font-semibold text-neutral-700">Mobile number<input required type="tel" maxLength={20} placeholder="+2547…" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-200 px-3 py-3 text-sm outline-none focus:border-emerald-700" /></label>
            <div><p className="mb-2 text-xs font-semibold text-neutral-700">How would you like to receive your order?</p><div className="grid grid-cols-2 gap-2">{store?.pickupEnabled && <button type="button" onClick={() => setFulfilmentType('PICKUP')} className={`rounded-xl border p-3 text-left ${fulfilmentType === 'PICKUP' ? 'border-emerald-700 bg-emerald-50' : 'border-neutral-200'}`}><MapPin className="mb-2 h-4 w-4" /><span className="text-xs font-bold">Collect in store</span></button>}{store?.deliveryEnabled && <button type="button" onClick={() => setFulfilmentType('DELIVERY')} className={`rounded-xl border p-3 text-left ${fulfilmentType === 'DELIVERY' ? 'border-emerald-700 bg-emerald-50' : 'border-neutral-200'}`}><Truck className="mb-2 h-4 w-4" /><span className="text-xs font-bold">Deliver to me</span></button>}</div></div>
            {fulfilmentType === 'DELIVERY' && <><label className="block text-xs font-semibold text-neutral-700">Delivery address / area<input required maxLength={500} placeholder="Estate, building, street or landmark" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} className="mt-1.5 w-full rounded-xl border border-neutral-200 px-3 py-3 text-sm outline-none focus:border-emerald-700" /></label><label className="block text-xs font-semibold text-neutral-700">Delivery instructions (optional)<textarea maxLength={500} value={deliveryInstructions} onChange={(e) => setDeliveryInstructions(e.target.value)} rows={2} className="mt-1.5 w-full rounded-xl border border-neutral-200 px-3 py-3 text-sm outline-none focus:border-emerald-700" /></label><p className="rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">{store?.deliveryNotice}</p></>}
            {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
          </form>
        </div>
        <div className="border-t border-neutral-200 p-5"><button form="retail-public-checkout" type="submit" disabled={submitting || !cartLines.length} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#152a24] px-4 py-4 text-sm font-black text-white disabled:opacity-50">{submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShoppingBag className="h-4 w-4" />} Place order · {kes(total)}</button><p className="mt-2 text-center text-[10px] leading-4 text-neutral-500">No online payment is taken yet. Pay directly to the store when your order is collected or delivered.</p></div>
      </aside></div>}
    </main>
  );
}
