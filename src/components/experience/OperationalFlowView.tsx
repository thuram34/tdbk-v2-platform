import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { DbkExperienceResolved, ExperienceEntityRecord } from '../../experience/types';
import { useAuth } from '../../client/AuthContext';
import { AlertCircle, CheckCircle, Package, Plus, Printer, RefreshCw, ScanLine, Send, ShoppingCart, Trash2 } from 'lucide-react';

interface OperationalFlowViewProps {
  experience: DbkExperienceResolved;
  capabilityId: string;
  onDispatchCommand: (commandType: string, payload: Record<string, unknown>) => Promise<any>;
}
interface CartLine { inventoryRecordId: string; quantity: number; }
interface TransactionResult {
  status: 'SUCCESS' | 'FAILED';
  message: string;
  saleId: string;
  totalAmountKes?: number;
  eventId?: string;
  timestamp: string;
}
interface ReceiptSnapshot {
  saleId: string;
  branchName: string;
  businessName: string;
  customerName: string;
  paymentStatus: 'PAID' | 'PENDING' | 'CREDIT';
  paymentMethod: 'CASH' | 'MPESA' | 'CARD' | 'BANK_TRANSFER' | 'CREDIT';
  paymentReference: string;
  lines: Array<{ name: string; code: string; quantity: number; unitPriceKes: number; lineTotalKes: number }>;
  totalAmountKes: number;
  timestamp: string;
}
const kes = (value: number) => `KES ${value.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const OperationalFlowView: React.FC<OperationalFlowViewProps> = ({ experience, capabilityId, onDispatchCommand }) => {
  const { getIdToken } = useAuth();
  const [inventoryRecords, setInventoryRecords] = useState<ExperienceEntityRecord[]>([]);
  const [scanCode, setScanCode] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<'PAID' | 'PENDING' | 'CREDIT'>('PAID');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'MPESA' | 'CARD' | 'BANK_TRANSFER' | 'CREDIT'>('CASH');
  const [paymentReference, setPaymentReference] = useState('');
  const [saleId, setSaleId] = useState(() => `sale-${Date.now()}`);
  const [isLoadingInventory, setIsLoadingInventory] = useState(false);
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transactionResult, setTransactionResult] = useState<TransactionResult | null>(null);
  const [receiptSnapshot, setReceiptSnapshot] = useState<ReceiptSnapshot | null>(null);
  const isSalesCounter = capabilityId === 'sales_counter' || capabilityId === 'barcode_pos';

  const loadInventory = useCallback(async () => {
    setIsLoadingInventory(true);
    setInventoryError(null);
    try {
      const idToken = await getIdToken();
      if (!idToken) throw new Error('Your session has expired. Sign in again.');
      const response = await fetch(`/api/experience/entities/${encodeURIComponent(experience.dbkId)}/stock_control`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error?.message || 'Unable to load stock for this branch.');
      const records = Array.isArray(data.records) ? data.records as ExperienceEntityRecord[] : [];
      setInventoryRecords(records);
      setSelectedProductId((current) => current && records.some((record) => record.id === current) ? current : records[0]?.id || '');
    } catch (error: any) {
      setInventoryRecords([]);
      setSelectedProductId('');
      setInventoryError(error?.message || 'Unable to load inventory.');
    } finally {
      setIsLoadingInventory(false);
    }
  }, [experience.dbkId, getIdToken]);

  useEffect(() => {
    if (isSalesCounter) void loadInventory();
  }, [isSalesCounter, loadInventory, experience.activeBranch.branchId]);

  const inventoryById = useMemo(() => new Map(inventoryRecords.map((record) => [record.id, record])), [inventoryRecords]);
  const productName = (record: ExperienceEntityRecord) => {
    const attrs = record.attributes || {};
    return String(attrs.itemName || attrs.productName || record.secondaryIdentifier || record.primaryIdentifier);
  };
  const productCode = (record: ExperienceEntityRecord) => {
    const attrs = record.attributes || {};
    return String(attrs.skuCode || attrs.sku || record.primaryIdentifier || '');
  };
  const productBarcode = (record: ExperienceEntityRecord) => {
    const attrs = record.attributes || {};
    return String(attrs.barcode || attrs.barcodeValue || attrs.ean || '');
  };

  const addToCart = (recordId: string) => {
    const record = inventoryById.get(recordId);
    if (!record) { setInventoryError('Select a valid product from this branch.'); return; }
    const available = Number(record.attributes?.quantityOnHand ?? 0);
    const current = cart.find((line) => line.inventoryRecordId === recordId)?.quantity ?? 0;
    if (available <= current) { setInventoryError(`No additional stock available for ${productName(record)}.`); return; }
    setInventoryError(null);
    setCart((lines) => {
      const existing = lines.find((line) => line.inventoryRecordId === recordId);
      return existing
        ? lines.map((line) => line.inventoryRecordId === recordId ? { ...line, quantity: line.quantity + 1 } : line)
        : [...lines, { inventoryRecordId: recordId, quantity: 1 }];
    });
    setTransactionResult(null);
  };

  const handleScan = (event: React.FormEvent) => {
    event.preventDefault();
    const code = scanCode.trim().toLowerCase();
    if (!code) return;
    const match = inventoryRecords.find((record) => [productBarcode(record), productCode(record), String(record.primaryIdentifier || '')]
      .some((value) => value.trim().toLowerCase() === code));
    if (!match) {
      setInventoryError(`No product matches barcode / SKU "${scanCode.trim()}".`);
      setScanCode('');
      return;
    }
    addToCart(match.id);
    setScanCode('');
  };

  const updateQuantity = (recordId: string, raw: string) => {
    const quantity = Number(raw);
    const record = inventoryById.get(recordId);
    if (!record || !Number.isSafeInteger(quantity) || quantity < 1) return;
    const available = Number(record.attributes?.quantityOnHand ?? 0);
    if (quantity > available) { setInventoryError(`Only ${available} units are available for ${productName(record)}.`); return; }
    setInventoryError(null);
    setCart((lines) => lines.map((line) => line.inventoryRecordId === recordId ? { ...line, quantity } : line));
  };

  const cartTotal = cart.reduce((total, line) => {
    const record = inventoryById.get(line.inventoryRecordId);
    return total + line.quantity * Number(record?.attributes?.unitPrice ?? 0);
  }, 0);

  const handleSale = async (event: React.FormEvent) => {
    event.preventDefault();
    if (cart.length === 0) { setInventoryError('Scan or add at least one product before checkout.'); return; }
    for (const line of cart) {
      const record = inventoryById.get(line.inventoryRecordId);
      if (!record || line.quantity > Number(record.attributes?.quantityOnHand ?? 0)) {
        setInventoryError('Stock changed or is insufficient. Refresh inventory and review the cart.');
        return;
      }
    }
    setIsProcessing(true);
    setTransactionResult(null);
    try {
      const response = await onDispatchCommand('EXECUTE_SALE', {
        saleId,
        items: cart.map((line) => ({ inventoryRecordId: line.inventoryRecordId, quantity: line.quantity })),
        paymentStatus,
        paymentMethod,
        paymentReference: paymentReference.trim() || undefined,
        customerName: customerName.trim() || undefined,
      });
      const command = response?.commandResponse;
      const result = command?.result || {};
      if (command?.success !== true) throw new Error(command?.error?.message || 'Sale was not accepted by the TDBK runtime.');
      const completedAt = command.serverTimestamp || new Date().toISOString();
      const receiptLines = cart.map((line) => {
        const record = inventoryById.get(line.inventoryRecordId)!;
        const unitPriceKes = Number(record.attributes?.unitPrice ?? 0);
        return { name: productName(record), code: productCode(record), quantity: line.quantity, unitPriceKes, lineTotalKes: unitPriceKes * line.quantity };
      });
      setReceiptSnapshot({ saleId: result.saleId || saleId, branchName: experience.activeBranch.name, businessName: experience.displayName, customerName: customerName.trim(), paymentStatus, paymentMethod, paymentReference: paymentReference.trim(), lines: receiptLines, totalAmountKes: Number(result.totalAmountKes ?? cartTotal), timestamp: completedAt });
      setTransactionResult({
        status: 'SUCCESS',
        message: paymentStatus === 'PAID'
          ? 'Sale committed. Payment was recorded as paid.'
          : paymentStatus === 'PENDING'
            ? 'Sale committed. Payment remains pending verification.'
            : 'Sale committed to the approved-credit workflow; reconcile the receivable.',
        saleId: result.saleId || saleId,
        totalAmountKes: result.totalAmountKes,
        eventId: result.eventId,
        timestamp: completedAt,
      });
      setCart([]);
      setCustomerName('');
      setPaymentReference('');
      setPaymentMethod('CASH');
      setPaymentStatus('PAID');
      setSaleId(`sale-${Date.now()}`);
      await loadInventory();
    } catch (error: any) {
      setTransactionResult({ status: 'FAILED', message: error?.message || 'Sale could not be completed.', saleId, timestamp: new Date().toISOString() });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <>
    <div className='space-y-6 print:hidden'>
      <div className='rounded-2xl border border-neutral-800 bg-neutral-950 p-5 text-white'>
        <div className='flex flex-wrap items-center gap-2'>
          <span className='rounded border border-emerald-500/30 bg-emerald-500/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300'>Retail POS</span>
          <span className='rounded bg-neutral-800 px-2 py-1 text-[10px] font-semibold text-neutral-300'>{experience.activeBranch.name}</span>
        </div>
        <h1 className='mt-2 text-2xl font-bold'>Supermarket checkout</h1>
        <p className='mt-1 text-xs text-neutral-400'>Barcode / SKU scanning · Multi-item cart · Server-authoritative stock and sale commit</p>
      </div>

      {!isSalesCounter ? (
        <div className='rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800'>This operational surface is not connected to a supported command.</div>
      ) : (
        <div className='grid grid-cols-1 gap-5 xl:grid-cols-3'>
          <section className='space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 xl:col-span-2'>
            <div className='flex items-center justify-between gap-3'>
              <h2 className='flex items-center gap-2 font-bold'><ScanLine className='h-5 w-5' /> Scan products</h2>
              <button type='button' onClick={() => void loadInventory()} disabled={isLoadingInventory || isProcessing} className='inline-flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-semibold hover:bg-neutral-50 disabled:opacity-50'>
                <RefreshCw className={`h-3.5 w-3.5 ${isLoadingInventory ? 'animate-spin' : ''}`} /> Refresh stock
              </button>
            </div>
            {inventoryError && <div role='alert' className='rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700'>{inventoryError}</div>}
            <form onSubmit={handleScan} className='flex gap-2'>
              <input autoFocus value={scanCode} onChange={(event) => setScanCode(event.target.value)} placeholder='Scan barcode or enter SKU, then press Enter' disabled={isLoadingInventory || isProcessing} className='min-w-0 flex-1 rounded-xl border border-neutral-300 px-4 py-3 text-sm outline-none focus:border-neutral-900' />
              <button type='submit' disabled={!scanCode.trim() || isLoadingInventory || isProcessing} className='rounded-xl bg-neutral-950 px-4 py-3 text-sm font-bold text-white disabled:opacity-40'>Add</button>
            </form>
            <div className='flex gap-2'>
              <select value={selectedProductId} onChange={(event) => setSelectedProductId(event.target.value)} disabled={isLoadingInventory || inventoryRecords.length === 0 || isProcessing} className='min-w-0 flex-1 rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm'>
                <option value=''>Choose product manually</option>
                {inventoryRecords.map((record) => <option key={record.id} value={record.id}>{productName(record)} · {productCode(record)} · {Number(record.attributes?.quantityOnHand ?? 0)} in stock</option>)}
              </select>
              <button type='button' onClick={() => selectedProductId && addToCart(selectedProductId)} disabled={!selectedProductId || isProcessing} className='inline-flex items-center gap-2 rounded-xl border border-neutral-300 px-3 py-2.5 text-sm font-semibold hover:bg-neutral-50 disabled:opacity-40'><Plus className='h-4 w-4' /> Add item</button>
            </div>
            <div className='overflow-x-auto rounded-xl border border-neutral-200'>
              <table className='w-full min-w-[540px] text-sm'>
                <thead className='bg-neutral-50 text-left text-xs text-neutral-500'><tr><th className='px-3 py-3'>Product</th><th className='px-3 py-3'>Price</th><th className='px-3 py-3'>Qty</th><th className='px-3 py-3 text-right'>Line total</th><th className='px-3 py-3'></th></tr></thead>
                <tbody className='divide-y divide-neutral-100'>
                  {cart.map((line) => {
                    const record = inventoryById.get(line.inventoryRecordId);
                    if (!record) return null;
                    const price = Number(record.attributes?.unitPrice ?? 0);
                    return <tr key={line.inventoryRecordId}>
                      <td className='px-3 py-3'><div className='font-semibold'>{productName(record)}</div><div className='text-xs text-neutral-500'>{productCode(record)} {productBarcode(record) ? `· ${productBarcode(record)}` : ''}</div></td>
                      <td className='px-3 py-3 tabular-nums'>{kes(price)}</td>
                      <td className='px-3 py-3'><input aria-label={`Quantity for ${productName(record)}`} type='number' min='1' max={Number(record.attributes?.quantityOnHand ?? 0)} value={line.quantity} onChange={(event) => updateQuantity(line.inventoryRecordId, event.target.value)} disabled={isProcessing} className='w-20 rounded-lg border border-neutral-300 px-2 py-1.5 tabular-nums' /></td>
                      <td className='px-3 py-3 text-right font-semibold tabular-nums'>{kes(price * line.quantity)}</td>
                      <td className='px-3 py-3 text-right'><button type='button' aria-label={`Remove ${productName(record)}`} onClick={() => setCart((lines) => lines.filter((item) => item.inventoryRecordId !== line.inventoryRecordId))} disabled={isProcessing} className='rounded-lg p-2 text-rose-600 hover:bg-rose-50'><Trash2 className='h-4 w-4' /></button></td>
                    </tr>;
                  })}
                  {cart.length === 0 && <tr><td colSpan={5} className='px-3 py-12 text-center text-sm text-neutral-400'><Package className='mx-auto mb-2 h-6 w-6' />Scan a product to begin a sale</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className='space-y-4 rounded-2xl border border-neutral-200 bg-white p-5'>
            <h2 className='flex items-center gap-2 font-bold'><ShoppingCart className='h-5 w-5' /> Checkout</h2>
            <div className='rounded-xl bg-neutral-950 p-4 text-white'><div className='text-xs text-neutral-400'>Total payable</div><div className='mt-1 text-3xl font-bold tabular-nums'>{kes(cartTotal)}</div><div className='mt-2 text-xs text-neutral-400'>{cart.reduce((sum, line) => sum + line.quantity, 0)} unit(s) · {cart.length} product line(s)</div></div>
            <form onSubmit={handleSale} className='space-y-3'>
              <label className='block text-xs font-semibold text-neutral-600'>Customer name (optional)<input value={customerName} onChange={(event) => setCustomerName(event.target.value)} disabled={isProcessing} className='mt-1 w-full rounded-xl border border-neutral-300 px-3 py-2.5 text-sm' /></label>
              <label className='block text-xs font-semibold text-neutral-600'>Payment method
                <select value={paymentMethod} onChange={(event) => {
                  const method = event.target.value as 'CASH' | 'MPESA' | 'CARD' | 'BANK_TRANSFER' | 'CREDIT';
                  setPaymentMethod(method);
                  setPaymentStatus(method === 'MPESA' ? 'PENDING' : method === 'CREDIT' ? 'CREDIT' : 'PAID');
                  setPaymentReference('');
                }} disabled={isProcessing} className='mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2.5 text-sm'>
                  <option value='CASH'>Cash</option><option value='MPESA'>M-Pesa — pending verification</option><option value='CARD'>Card — confirmed at terminal</option><option value='BANK_TRANSFER'>Bank transfer — confirmed</option><option value='CREDIT'>Approved customer credit</option>
                </select>
              </label>
              {paymentMethod === 'MPESA' && <label className='block text-xs font-semibold text-neutral-600'>M-Pesa reference (optional; not proof of payment)
                <input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} maxLength={120} disabled={isProcessing} className='mt-1 w-full rounded-xl border border-neutral-300 px-3 py-2.5 text-sm' />
                <span className='mt-1 block text-[11px] font-normal text-amber-700'>The sale remains pending until a verified Daraja callback or reconciliation confirms payment.</span>
              </label>}
              <button type='submit' disabled={isProcessing || isLoadingInventory || cart.length === 0} className='flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-3 text-sm font-bold text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40'>
                {isProcessing ? <><RefreshCw className='h-4 w-4 animate-spin' /> Committing sale…</> : <><Send className='h-4 w-4' /> Complete sale</>}
              </button>
            </form>
            {transactionResult && <div role='status' className={`rounded-xl border p-3 text-xs ${transactionResult.status === 'SUCCESS' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
              <div className='flex items-center gap-2 font-bold'>{transactionResult.status === 'SUCCESS' ? <CheckCircle className='h-4 w-4' /> : <AlertCircle className='h-4 w-4' />}{transactionResult.status === 'SUCCESS' ? 'Transaction committed' : 'Transaction failed'}</div>
              <p className='mt-2'>{transactionResult.message}</p><p className='mt-1 font-mono'>Sale: {transactionResult.saleId}</p>
              {transactionResult.totalAmountKes !== undefined && <p className='font-mono'>Total: {kes(Number(transactionResult.totalAmountKes))}</p>}
              {transactionResult.eventId && <p className='font-mono'>Event: {transactionResult.eventId}</p>}
              <p className='mt-1 text-[10px]'>{new Date(transactionResult.timestamp).toLocaleString()}</p>
              {transactionResult.status === 'SUCCESS' && receiptSnapshot && <button type='button' onClick={() => window.print()} className='mt-3 inline-flex items-center gap-2 rounded-lg bg-neutral-950 px-3 py-2 text-xs font-bold text-white hover:bg-neutral-800'><Printer className='h-3.5 w-3.5' /> Print receipt</button>}
            </div>}
          </section>
        </div>
      )}
    </div>
    {receiptSnapshot && (
      <>
      <style>{`@media print {
  @page { size: 80mm auto; margin: 3mm; }
  body * { visibility: hidden !important; }
  #retail-receipt, #retail-receipt * { visibility: visible !important; }
  #retail-receipt { display: block !important; position: absolute; left: 0; top: 0; width: 72mm; }
}`}</style>
      <div id='retail-receipt' className='hidden print:block mx-auto w-[72mm] bg-white p-2 font-mono text-[10px] text-black'>
        <div className='text-center'>
          <div className='text-sm font-bold'>{receiptSnapshot.businessName}</div>
          <div>{receiptSnapshot.branchName}</div>
          <div className='mt-2 border-b border-dashed border-black pb-2'>SALES RECEIPT</div>
        </div>
        <div className='my-2 space-y-1'>
          <div>Receipt: {receiptSnapshot.saleId}</div>
          <div>Date: {new Date(receiptSnapshot.timestamp).toLocaleString()}</div>
          {receiptSnapshot.customerName && <div>Customer: {receiptSnapshot.customerName}</div>}
        </div>
        <div className='border-y border-dashed border-black py-2'>
          {receiptSnapshot.lines.map((line, index) => (
            <div key={`${line.code}-${index}`} className='mb-2'>
              <div className='font-bold'>{line.name}</div>
              <div className='flex justify-between gap-2'><span>{line.quantity} x {line.unitPriceKes.toFixed(2)}</span><span>{line.lineTotalKes.toFixed(2)}</span></div>
            </div>
          ))}
        </div>
        <div className='mt-2 flex justify-between text-sm font-bold'><span>TOTAL KES</span><span>{receiptSnapshot.totalAmountKes.toFixed(2)}</span></div>
        <div className='mt-2 text-center'><div>Payment: {receiptSnapshot.paymentMethod} / {receiptSnapshot.paymentStatus}</div>
          {receiptSnapshot.paymentReference && <div>Reference: {receiptSnapshot.paymentReference}</div>}<div className='mt-3 border-t border-dashed border-black pt-2'>Thank you for shopping with us</div></div>
      </div>
      </>
    )}
    </>
  );
};
