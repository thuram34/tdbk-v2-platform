import React, { useState, useEffect } from 'react';
import { DbkExperienceResolved, ExperienceEntityRecord, ExperienceEntityField } from '../../experience/types';
import { capabilityViewRegistry } from '../../experience/registry/viewRegistry';
import { useAuth } from '../../client/AuthContext';
import { Plus, Search, Filter, RefreshCw, CheckCircle2, FileText, Download, PackagePlus } from 'lucide-react';

interface EntityListViewProps {
  experience: DbkExperienceResolved;
  capabilityId: string;
  onDispatchCommand: (commandType: string, payload: Record<string, unknown>) => Promise<any>;
}

export const EntityListView: React.FC<EntityListViewProps> = ({
  experience,
  capabilityId,
  onDispatchCommand,
}) => {
  const [records, setRecords] = useState<ExperienceEntityRecord[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<ExperienceEntityRecord | null>(null);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [formData, setFormData] = useState<Record<string, any>>({});
  const [isLoading, setIsLoading] = useState(false);
  const { getIdToken } = useAuth();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [receiveDraft, setReceiveDraft] = useState({ inventoryRecordId: '', quantity: '1', reason: 'Supplier delivery received', reference: '', movementId: '' });
  const [receiveError, setReceiveError] = useState<string | null>(null);
  const [isReceiving, setIsReceiving] = useState(false);
  const [receiveSuccess, setReceiveSuccess] = useState<string | null>(null);

  const viewDef = capabilityViewRegistry.getViewDefinition(capabilityId);
  const termKey = viewDef?.terminologyKey;
  const terminology = experience.terminology as Record<string, { singular: string; plural: string }>;

  const singularName = (termKey && terminology?.[termKey]?.singular) || viewDef?.defaultNavLabel || 'Record';
  const pluralName = (termKey && terminology?.[termKey]?.plural) || viewDef?.defaultNavLabel || 'Records';
  const fields: ExperienceEntityField[] = (viewDef?.entitySchema || []).map((f: any) => ({
    key: f.key || f.name || '',
    label: f.label,
    type: f.type || 'string',
    required: f.required,
    options: f.options,
  }));

  const isStockControl = capabilityId === 'stock_control';
  const isReadOnly = capabilityId === 'sales_counter' || capabilityId === 'stock_movements';
  const displayFields = isReadOnly ? fields : fields.slice(1, 9);

  const loadRecords = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const idToken = await getIdToken();
      if (!idToken) throw new Error('Your session has expired. Please sign in again.');
      const res = await fetch(`/api/experience/entities/${encodeURIComponent(experience.dbkId)}/${encodeURIComponent(capabilityId)}?branchId=${encodeURIComponent(experience.activeBranch.branchId)}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setRecords(data.records || []);
      } else {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error?.message || 'Unable to load records');
      }
    } catch (err: any) {
      setRecords([]);
      setLoadError(err?.message || 'Unable to load records');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadRecords();
  }, [experience.dbkId, capabilityId, experience.activeBranch.branchId]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Preserve stock quantities through the stock ledger, never by editing a product form.
    const existingRecord = editingRecordId ? records.find((record) => record.id === editingRecordId) : undefined;
    const normalizedAttributes = Object.fromEntries(fields
      .filter((field) => !(isStockControl && field.key === 'quantityOnHand'))
      .map((field) => {
        const value = formData[field.key];
        if (value === '' || value === undefined || value === null) {
          return [field.key, field.type === 'number' || field.type === 'currency' ? undefined : value];
        }
        if (field.type === 'number' || field.type === 'currency') return [field.key, Number(value)];
        return [field.key, value];
      }));
    if (isStockControl) {
      normalizedAttributes.quantityOnHand = Number(existingRecord?.attributes?.quantityOnHand ?? 0);
    }
    const primaryId = normalizedAttributes[fields[0]?.key] || `ID-${Date.now().toString().slice(-4)}`;
    const secondaryId = normalizedAttributes[fields[1]?.key] || '';
    const now = new Date().toISOString();

    const newRecord: ExperienceEntityRecord = {
      id: existingRecord?.id || `rec_${Date.now()}`,
      entityType: capabilityId,
      primaryIdentifier: String(primaryId),
      secondaryIdentifier: String(secondaryId),
      status: existingRecord?.status || formData.status || 'ACTIVE',
      branchId: existingRecord?.branchId || experience.activeBranch.branchId,
      attributes: normalizedAttributes,
      createdAt: existingRecord?.createdAt || now,
      updatedAt: now,
    };

    try {
      const response = await onDispatchCommand('SUBMIT_ENTITY', { capabilityId, record: newRecord });
      if (response?.commandResponse && response.commandResponse.success !== true) {
        throw new Error(response.commandResponse.error?.message || 'The record was not saved.');
      }
      setIsCreateModalOpen(false);
      setFormData({});
      setEditingRecordId(null);
      setCreateError(null);
      await loadRecords();
    } catch (error: any) {
      setCreateError(error?.message || 'Unable to save this record.');
    }
  };

  const handleReceiveStock = async (event: React.FormEvent) => {
    event.preventDefault();
    const quantity = Number(receiveDraft.quantity);
    if (!receiveDraft.inventoryRecordId || !Number.isSafeInteger(quantity) || quantity <= 0 || !receiveDraft.reason.trim()) {
      setReceiveError('Select a product, enter a positive whole-number quantity, and provide a reason.');
      return;
    }
    setIsReceiving(true);
    setReceiveError(null);
    setReceiveSuccess(null);
    try {
      const response = await onDispatchCommand('RECORD_STOCK_MOVEMENT', {
        movementId: receiveDraft.movementId,
        movementType: 'RECEIVE',
        inventoryRecordId: receiveDraft.inventoryRecordId,
        quantity,
        reason: receiveDraft.reason.trim(),
        reference: receiveDraft.reference.trim() || undefined,
      });
      if (response?.commandResponse?.success !== true) {
        throw new Error(response?.commandResponse?.error?.message || 'Stock receipt was not accepted.');
      }
      setReceiveSuccess(`Received ${quantity} unit(s). Inventory movement ${receiveDraft.movementId} was posted.`);
      setIsReceiveModalOpen(false);
      await loadRecords();
    } catch (error: any) {
      setReceiveError(error?.message || 'Unable to receive stock.');
    } finally {
      setIsReceiving(false);
    }
  };

  const filteredRecords = records.filter((r) => {
    const term = searchTerm.toLowerCase();
    return (
      r.primaryIdentifier.toLowerCase().includes(term) ||
      (r.secondaryIdentifier && r.secondaryIdentifier.toLowerCase().includes(term)) ||
      JSON.stringify(r.attributes).toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6">
      {/* Entity Header */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                {capabilityId}
              </span>
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold uppercase rounded bg-neutral-800 text-neutral-300 border border-neutral-700">
                {filteredRecords.length} {pluralName}
              </span>
            </div>
            <h1 className="text-xl font-bold text-white mt-2">{pluralName} Directory</h1>
            <p className="text-xs text-neutral-400 mt-1">
              Sector-specific entity records projected with live schema validation and terminology mapping.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            {isStockControl && (
              <button
                type='button'
                onClick={() => {
                  setReceiveError(null);
                  setReceiveSuccess(null);
                  setReceiveDraft({ inventoryRecordId: records[0]?.id || '', quantity: '1', reason: 'Supplier delivery received', reference: '', movementId: `move_${Date.now()}` });
                  setIsReceiveModalOpen(true);
                }}
                className='flex items-center space-x-1.5 rounded border border-emerald-700 bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-600'
              >
                <PackagePlus className='h-3.5 w-3.5' /><span>Receive Stock</span>
              </button>
            )}
            {!isReadOnly && (
            <button
              onClick={() => { setCreateError(null); setEditingRecordId(null); setFormData({}); setIsCreateModalOpen(true); }}
              className="flex items-center space-x-1.5 px-3 py-2 text-xs font-semibold rounded bg-indigo-600 hover:bg-indigo-500 text-white transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add New {singularName}</span>
            </button>
            )}

            <button
              onClick={loadRecords}
              className="p-2 text-xs font-semibold rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={`Search ${pluralName.toLowerCase()} by ID, name, or metadata...`}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-neutral-900 border border-neutral-800 rounded-lg pl-10 pr-4 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {receiveSuccess && (
        <div role='status' className='rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800'>{receiveSuccess}</div>
      )}

      {loadError && (
        <div className="bg-red-950/30 border border-red-900 rounded-lg p-3 text-xs text-red-300" role="alert">
          {loadError}
        </div>
      )}

      {/* Entity Table */}
      <div className="bg-neutral-900 border border-neutral-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-950 text-neutral-400 uppercase font-mono text-[10px] tracking-wider border-b border-neutral-800">
              <tr>
                <th className="px-4 py-3">Identifier / Name</th>
                {displayFields.map((f) => (
                  <th key={f.key} className="px-4 py-3">
                    {f.label}
                  </th>
                ))}
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800/60 text-neutral-300">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={displayFields.length + 3} className="px-4 py-8 text-center text-neutral-500">
                    No {pluralName.toLowerCase()} found matching your criteria.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-neutral-800/30 transition">
                    <td className="px-4 py-3 font-semibold text-white">
                      <div>{r.primaryIdentifier}</div>
                      {r.secondaryIdentifier && (
                        <div className="text-[11px] text-neutral-400 font-normal">{r.secondaryIdentifier}</div>
                      )}
                    </td>

                    {displayFields.map((f) => (
                      <td key={f.key} className="px-4 py-3">
                        {f.type === 'currency' ? (
                          <span className="font-mono font-semibold text-emerald-400">
                            KES {Number(r.attributes[f.key] || 0).toLocaleString()}
                          </span>
                        ) : (
                          String(r.attributes[f.key] ?? '—')
                        )}
                      </td>
                    ))}

                    <td className="px-4 py-3">
                      {(() => {
                        const lowStock = isStockControl &&
                          Number(r.attributes?.quantityOnHand ?? 0) <= Number(r.attributes?.reorderLevel ?? -1);
                        return (
                          <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${lowStock ? 'bg-amber-500/20 text-amber-300 border-amber-500/30' : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'}`}>
                            {lowStock ? 'LOW STOCK' : r.status || 'ACTIVE'}
                          </span>
                        );
                      })()}
                    </td>

                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedRecord(r)}
                        className="text-[11px] text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
                        aria-label={`View details for ${r.primaryIdentifier}`}
                      >
                        View Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Record Details */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setSelectedRecord(null)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="entity-record-details-title"
            className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-lg border border-neutral-800 bg-neutral-900 p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-neutral-800 pb-4">
              <div className="min-w-0">
                <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-indigo-400">{capabilityId}</p>
                <h2 id="entity-record-details-title" className="mt-1 truncate text-base font-bold text-white">{selectedRecord.primaryIdentifier}</h2>
                {selectedRecord.secondaryIdentifier && <p className="mt-1 text-xs text-neutral-400">{selectedRecord.secondaryIdentifier}</p>}
              </div>
              <div className='flex gap-2'>
                {!isReadOnly && <button type='button' onClick={() => { setCreateError(null); setEditingRecordId(selectedRecord.id); setFormData({ ...(selectedRecord.attributes || {}) }); setSelectedRecord(null); setIsCreateModalOpen(true); }} className='rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500'>Edit {isStockControl ? 'product' : 'record'}</button>}
                <button type="button" onClick={() => setSelectedRecord(null)} className="rounded-lg px-3 py-2 text-xs font-semibold text-neutral-300 hover:bg-neutral-800">Close</button>
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded border border-neutral-800 bg-neutral-950 p-3">
                <dt className="text-[10px] font-mono uppercase text-neutral-500">Record status</dt>
                <dd className="mt-1 text-xs font-semibold text-white">{selectedRecord.status || 'ACTIVE'}</dd>
              </div>
              {Object.entries(selectedRecord.attributes || {}).map(([key, value]) => (
                <div key={key} className="min-w-0 rounded border border-neutral-800 bg-neutral-950 p-3">
                  <dt className="text-[10px] font-mono uppercase text-neutral-500">{fields.find((field) => field.key === key)?.label || key}</dt>
                  <dd className="mt-1 break-words text-xs text-neutral-200">{value === null || value === undefined || value === '' ? '—' : String(value)}</dd>
                </div>
              ))}
              <div className="rounded border border-neutral-800 bg-neutral-950 p-3">
                <dt className="text-[10px] font-mono uppercase text-neutral-500">Created</dt>
                <dd className="mt-1 text-xs text-neutral-200">{selectedRecord.createdAt ? new Date(selectedRecord.createdAt).toLocaleString() : '—'}</dd>
              </div>
              <div className="rounded border border-neutral-800 bg-neutral-950 p-3">
                <dt className="text-[10px] font-mono uppercase text-neutral-500">Last updated</dt>
                <dd className="mt-1 text-xs text-neutral-200">{selectedRecord.updatedAt ? new Date(selectedRecord.updatedAt).toLocaleString() : '—'}</dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {isReceiveModalOpen && isStockControl && (
        <div className='fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4'>
          <section role='dialog' aria-modal='true' aria-labelledby='receive-stock-title' className='w-full max-w-lg space-y-4 rounded-xl border border-neutral-700 bg-neutral-900 p-6 text-white'>
            <div className='flex items-center justify-between border-b border-neutral-800 pb-3'>
              <h2 id='receive-stock-title' className='text-base font-bold'>Receive supplier stock</h2>
              <button type='button' onClick={() => setIsReceiveModalOpen(false)} className='rounded-lg px-3 py-2 text-xs text-neutral-300 hover:bg-neutral-800'>Close</button>
            </div>
            <p className='text-xs leading-5 text-neutral-400'>Post an auditable stock receipt. Use the supplier delivery note or invoice number as the reference.</p>
            {receiveError && <div role='alert' className='rounded border border-rose-800 bg-rose-950/40 p-3 text-xs text-rose-300'>{receiveError}</div>}
            <form onSubmit={handleReceiveStock} className='space-y-3'>
              <label className='block text-xs text-neutral-300'>Product
                <select required value={receiveDraft.inventoryRecordId} onChange={(event) => setReceiveDraft({ ...receiveDraft, inventoryRecordId: event.target.value })} className='mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-white'>
                  <option value=''>Select product</option>
                  {records.map((record) => <option key={record.id} value={record.id}>{String(record.attributes?.itemName || record.primaryIdentifier)} · {String(record.attributes?.skuCode || '')}</option>)}
                </select>
              </label>
              <label className='block text-xs text-neutral-300'>Quantity received
                <input type='number' min='1' step='1' required value={receiveDraft.quantity} onChange={(event) => setReceiveDraft({ ...receiveDraft, quantity: event.target.value })} className='mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-white' />
              </label>
              <label className='block text-xs text-neutral-300'>Supplier delivery / invoice reference
                <input value={receiveDraft.reference} onChange={(event) => setReceiveDraft({ ...receiveDraft, reference: event.target.value })} placeholder='e.g. DN-00421' className='mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-white' />
              </label>
              <label className='block text-xs text-neutral-300'>Reason / notes
                <textarea required value={receiveDraft.reason} onChange={(event) => setReceiveDraft({ ...receiveDraft, reason: event.target.value })} rows={2} className='mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2.5 text-sm text-white' />
              </label>
              <div className='flex justify-end gap-2 border-t border-neutral-800 pt-3'>
                <button type='button' onClick={() => setIsReceiveModalOpen(false)} className='rounded bg-neutral-800 px-3 py-2 text-xs font-semibold text-neutral-200'>Cancel</button>
                <button type='submit' disabled={isReceiving || records.length === 0} className='inline-flex items-center gap-2 rounded bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50'>
                  {isReceiving ? <><RefreshCw className='h-3.5 w-3.5 animate-spin' /> Posting…</> : <><PackagePlus className='h-3.5 w-3.5' /> Post stock receipt</>}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal: Create Entity */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-neutral-900 border border-neutral-800 rounded-lg max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h2 className="text-base font-bold text-white">{editingRecordId ? `Edit ${singularName}` : `Add New ${singularName}`}</h2>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-neutral-400 hover:text-white text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-3">
              {createError && <div role='alert' className='rounded border border-rose-800 bg-rose-950/40 p-3 text-xs text-rose-300'>{createError}</div>}
              {fields.filter((f) => !(isStockControl && f.key === 'quantityOnHand')).map((f) => (
                <div key={f.key}>
                  <label className="block text-[11px] font-mono text-neutral-400 mb-1">
                    {f.label} {f.required && <span className="text-red-400">*</span>}
                  </label>
                  <input
                    type={f.type === 'number' || f.type === 'currency' ? 'number' : 'text'}
                    min={f.type === 'number' || f.type === 'currency' ? 0 : undefined}
                    step={f.key === 'quantityOnHand' || f.key === 'reorderLevel' ? 1 : 'any'}
                    required={f.required}
                    disabled={Boolean(editingRecordId) && isStockControl && (f.key === 'skuCode' || f.key === 'unitOfMeasure')}
                    value={formData[f.key] || ''}
                    onChange={(e) => setFormData({ ...formData, [f.key]: e.target.value })}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                    placeholder={`Enter ${f.label}...`}
                  />
                </div>
              ))}

              <div className="flex items-center justify-end space-x-2 pt-4 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => { setIsCreateModalOpen(false); setEditingRecordId(null); setFormData({}); }}
                  className="px-3 py-2 text-xs font-semibold rounded bg-neutral-800 text-neutral-300 hover:bg-neutral-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold rounded bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                >
                  {editingRecordId ? 'Save changes' : `Save ${singularName}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
