import { randomUUID } from 'crypto';
import type { SecurityContext } from '../../kernel/types';
import type { ExperienceEntityRecord } from '../../experience/types';
import { KernelError } from '../../kernel/errors/kernelErrors';
import { rbacEngine } from '../../kernel/authorization/rbacEngine';
import { firestoreClient } from '../../persistence/firestore/firestoreClient';

export const RETAIL_EXPENSE_CATEGORIES = [
  'UTILITIES', 'TRANSPORT', 'CLEANING', 'REPAIRS', 'STAFF_WELFARE', 'PACKAGING', 'SUPPLIES', 'OTHER',
] as const;
export type RetailExpenseCategory = typeof RETAIL_EXPENSE_CATEGORIES[number];
export type RetailExpensePaymentMethod = 'CASH' | 'MPESA' | 'CARD' | 'BANK_TRANSFER';

function fail(message: string, requestId: string): never {
  throw new KernelError('VALIDATION_ERROR', message, 400, requestId);
}

function amountKes(value: unknown, requestId: string): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
    fail('Expense amount must be greater than KES 0 and no more than KES 100,000,000.', requestId);
  }
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export class RetailExpenseService {
  private async authorize(context: SecurityContext, dbkId: string) {
    const tenantId = context.tenantContext?.tenantId ?? context.principal.tenantId;
    const branchId = context.branchContext?.branchId;
    if (context.tenantContext?.blueprintId !== 'retail_v1' || tenantId !== dbkId) {
      throw new KernelError('AUTHORIZATION_ERROR', 'Retail expenses are available only inside the active retail business.', 403, context.requestId);
    }
    if (!branchId) fail('An active branch is required to record expenses.', context.requestId);
    const authorization = await rbacEngine.authorizeAsync(context.principal, 'write', 'finance:expenses', {
      tenantId,
      branchId,
      requiredPermission: 'manage:finance',
      requestId: context.requestId,
    });
    if (!authorization.allowed) {
      throw new KernelError('AUTHORIZATION_ERROR', authorization.reason, 403, context.requestId);
    }
    return { tenantId, branchId };
  }

  async list(context: SecurityContext, dbkId: string) {
    const { tenantId, branchId } = await this.authorize(context, dbkId);
    const records = await firestoreClient.listCollection<ExperienceEntityRecord>(
      `/tenants/${tenantId}/entities/retail_expenses/records`,
    );
    return records
      .filter((record) => record.branchId === branchId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async create(context: SecurityContext, dbkId: string, input: Record<string, unknown>) {
    const { tenantId, branchId } = await this.authorize(context, dbkId);
    const amount = amountKes(input.amountKes, context.requestId);
    const category = String(input.category || '').toUpperCase() as RetailExpenseCategory;
    if (!RETAIL_EXPENSE_CATEGORIES.includes(category)) fail('Select a valid expense category.', context.requestId);
    const paymentMethod = String(input.paymentMethod || '').toUpperCase() as RetailExpensePaymentMethod;
    if (!['CASH', 'MPESA', 'CARD', 'BANK_TRANSFER'].includes(paymentMethod)) {
      fail('Select a valid expense payment method.', context.requestId);
    }
    const description = typeof input.description === 'string' ? input.description.trim() : '';
    if (description.length < 3 || description.length > 240) {
      fail('Expense description must contain 3-240 characters.', context.requestId);
    }
    const receiptReference = typeof input.receiptReference === 'string' ? input.receiptReference.trim().slice(0, 120) : '';
    const expenseId = String(input.expenseId || '');
    if (!/^expense_[A-Za-z0-9_-]{12,120}$/.test(expenseId)) {
      fail('A valid expense idempotency key is required.', context.requestId);
    }
    const requestFingerprint = JSON.stringify({ amount, category, paymentMethod, description, receiptReference });
    const now = new Date().toISOString();
    const expensePath = `/tenants/${tenantId}/entities/retail_expenses/records/${expenseId}`;
    const activeShiftPath = `/tenants/${tenantId}/cashier_shift_sessions/${branchId}_${context.principal.id}`;

    return firestoreClient.runTransaction(async (transaction) => {
      const existing = await transaction.get<ExperienceEntityRecord>(expensePath);
      if (existing) {
        if (existing.attributes?.requestFingerprint !== requestFingerprint) {
          throw new KernelError('CONFLICT', 'This expense ID has already been used with different details.', 409, context.requestId);
        }
        return { ...existing, idempotent: true };
      }
      let activeShift: Record<string, unknown> | null = null;
      if (paymentMethod === 'CASH') {
        const active = await transaction.get<Record<string, unknown>>(activeShiftPath);
        if (!active || active.status !== 'OPEN') {
          fail('Open a cashier till shift before recording a cash expense.', context.requestId);
        }
        activeShift = active;
      }
      const record: ExperienceEntityRecord = {
        id: expenseId,
        entityType: 'retail_expenses',
        primaryIdentifier: expenseId,
        secondaryIdentifier: description,
        status: 'RECORDED',
        branchId,
        attributes: {
          amountKes: amount,
          currency: 'KES',
          category,
          paymentMethod,
          description,
          receiptReference: receiptReference || null,
          recordedBy: context.principal.id,
          recordedAt: now,
          requestFingerprint,
        },
        createdAt: now,
        updatedAt: now,
      };
      await transaction.set(expensePath, record);
      if (activeShift) {
        await transaction.set(activeShiftPath, {
          ...activeShift,
          cashExpensesKes: Math.round((Number(activeShift.cashExpensesKes || 0) + amount + Number.EPSILON) * 100) / 100,
          cashExpenseTransactions: Number(activeShift.cashExpenseTransactions || 0) + 1,
          updatedAt: now,
        });
      }
      return { ...record, idempotent: false };
    });
  }
}

export const retailExpenseService = new RetailExpenseService();
