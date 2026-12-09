'use server';

import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import {
  Role,
  StudentStatus,
  TransactionDirection,
  LedgerApprovalStatus,
} from '@prisma/client';
import { revalidatePath } from 'next/cache';

/**
 * 1. Generate Term Invoices (Whole Class or Single Student with Line Items)
 */
export interface GenerateInvoicesInput {
  mode: 'CLASS' | 'INDIVIDUAL';
  studentId?: string;
  schoolClassId?: string;
  termId: string;
  items: { description: string; amount: number }[];
  skipIfAlreadyBilled?: boolean;
}

export async function generateInvoicesAction(input: GenerateInvoicesInput) {
  const session = await getSession();

  if (!session || (session.role !== Role.FINANCE && session.role !== Role.ADMIN)) {
    return { error: 'Unauthorized: Only Finance or Admin can generate fee invoices.' };
  }

  try {
    const { mode, studentId, schoolClassId, termId, items, skipIfAlreadyBilled } = input;

    if (!termId || !items || items.length === 0) {
      return { error: 'Academic term and at least one fee item are required.' };
    }

    const validItems = items
      .map((i) => ({
        description: i.description.trim(),
        amount: Number(i.amount) || 0,
      }))
      .filter((i) => i.description !== '' && i.amount > 0);

    if (validItems.length === 0) {
      return { error: 'Enter at least one fee item with a positive USD amount.' };
    }

    const totalDue = Number(
      validItems.reduce((sum, item) => sum + item.amount, 0).toFixed(2)
    );

    const term = await prisma.term.findUnique({
      where: { id: termId },
      include: { academicYear: true },
    });

    if (!term) {
      return { error: 'Selected academic term was not found.' };
    }

    const targetStudents =
      mode === 'INDIVIDUAL' && studentId
        ? await prisma.student.findMany({ where: { id: studentId } })
        : schoolClassId
        ? await prisma.student.findMany({
            where: {
              status: StudentStatus.ENROLLED,
              enrolments: { some: { schoolClassId } },
            },
          })
        : [];

    if (targetStudents.length === 0) {
      return { error: 'No enrolled students found for the selected target.' };
    }

    let createdCount = 0;
    let skippedCount = 0;

    for (const student of targetStudents) {
      if (skipIfAlreadyBilled) {
        const existing = await prisma.invoice.findFirst({
          where: { studentId: student.id, termId: term.id },
        });
        if (existing) {
          skippedCount++;
          continue;
        }
      }

      const uniqueSuffix = Date.now().toString().slice(-4);
      const invoiceNumber = `INV-${term.academicYear.year}T${term.termNumber}-${student.studentNumber}-${uniqueSuffix}`;

      await prisma.invoice.create({
        data: {
          invoiceNumber,
          studentId: student.id,
          termId: term.id,
          totalDue,
          balance: totalDue,
          items: {
            create: validItems.map((it) => ({
              description: it.description,
              amount: it.amount,
            })),
          },
        },
      });

      createdCount++;
    }

    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        action: 'INVOICES_GENERATED',
        details: `Generated ${createdCount} invoice(s) ($${totalDue.toFixed(2)} each) for Term ${term.termNumber} (${term.academicYear.year}).`,
      },
    });

    revalidatePath('/portal/finance');
    revalidatePath('/portal');

    return { success: true, createdCount, skippedCount };
  } catch (error: any) {
    console.error('Generate invoices error:', error);
    return { error: error?.message || 'Failed to generate term invoices.' };
  }
}

/**
 * 2. Record Student Fee Payment & Receipt
 */
export interface RecordPaymentInput {
  invoiceId: string;
  amount: number;
  method: 'Ecocash' | 'Bank Transfer' | 'Cash' | 'Direct Deposit';
  reference?: string;
}

export async function recordPaymentAction(input: RecordPaymentInput) {
  const session = await getSession();

  if (!session || (session.role !== Role.FINANCE && session.role !== Role.ADMIN)) {
    return { error: 'Unauthorized: Only Finance or Admin can post fee payments.' };
  }

  try {
    const { invoiceId, amount, method, reference } = input;
    const numericAmount = Number(amount);

    if (!invoiceId || isNaN(numericAmount) || numericAmount <= 0) {
      return { error: 'Select an invoice and enter a valid positive payment amount.' };
    }

    const invoice = await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        student: { select: { firstName: true, lastName: true, studentNumber: true } },
      },
    });

    if (!invoice) {
      return { error: 'Invoice not found.' };
    }

    if (numericAmount > invoice.balance) {
      return {
        error: `Amount ($${numericAmount.toFixed(2)}) exceeds remaining balance ($${invoice.balance.toFixed(2)}).`,
      };
    }

    const receiptNo = `RCPT-${Date.now().toString().slice(-6)}`;
    const newBalance = Number((invoice.balance - numericAmount).toFixed(2));

    await prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          receiptNo,
          invoiceId: invoice.id,
          amountPaid: numericAmount,
          method: method || 'Cash',
          reference: reference?.trim() || null,
        },
      });

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { balance: newBalance },
      });

      await tx.auditLog.create({
        data: {
          userId: session.userId,
          action: 'FEE_PAYMENT_RECORDED',
          details: `Receipt ${receiptNo}: $${numericAmount.toFixed(2)} via ${method} for ${invoice.student.studentNumber}.`,
        },
      });
    });

    revalidatePath('/portal/finance');
    revalidatePath('/portal/students');
    revalidatePath('/portal');

    return { success: true, receiptNo };
  } catch (error: any) {
    console.error('Record payment error:', error);
    return { error: error?.message || 'Failed to record fee payment.' };
  }
}

/**
 * 3. Record Cashbook Income (Money In) or Expenditure (Money Out)
 */
export async function recordLedgerTransactionAction(formData: FormData) {
  const session = await getSession();

  if (!session || (session.role !== Role.FINANCE && session.role !== Role.ADMIN)) {
    return { error: 'Unauthorized: Only Finance or Admin can record accounting entries.' };
  }

  try {
    const direction = formData.get('direction') as TransactionDirection;
    const category = (formData.get('category') as string)?.trim();
    const description = (formData.get('description') as string)?.trim();
    const amount = Number(formData.get('amount'));
    const paymentMethod = (formData.get('paymentMethod') as string)?.trim() || 'Cash';
    const reference = (formData.get('reference') as string)?.trim() || null;
    const dateStr = (formData.get('transactionDate') as string)?.trim();

    if (!direction || !category || !description || isNaN(amount) || amount <= 0) {
      return { error: 'Direction, category, description, and a positive amount are required.' };
    }

    const isFinance = session.role === Role.FINANCE;
    const voucherNo = `${direction === 'INFLOW' ? 'INC' : 'EXP'}-${Date.now().toString().slice(-6)}`;

    const approvalStatus = isFinance
      ? LedgerApprovalStatus.APPROVED
      : LedgerApprovalStatus.PENDING_FINANCE;

    await prisma.$transaction(async (tx) => {
      await tx.financialTransaction.create({
        data: {
          voucherNo,
          direction,
          category,
          description,
          amount,
          paymentMethod,
          reference,
          transactionDate: dateStr ? new Date(dateStr) : new Date(),
          approvalStatus,
          recordedByName: session.name || session.username,
          recordedByRole: session.role,
          approvedByName: isFinance ? session.name || session.username : null,
          approvedAt: isFinance ? new Date() : null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: session.userId,
          action: `LEDGER_${direction}_RECORDED`,
          details: `${voucherNo}: $${amount.toFixed(2)} (${category}) — ${approvalStatus}`,
        },
      });
    });

    revalidatePath('/portal/finance');
    return { success: true };
  } catch (error: any) {
    console.error('Ledger transaction error:', error);
    return { error: error?.message || 'Failed to record accounting transaction.' };
  }
}

/**
 * 4. Finance-only final approval / rejection power over pending Admin entries
 */
export async function decideLedgerTransactionAction(formData: FormData) {
  const session = await getSession();

  if (!session || session.role !== Role.FINANCE) {
    return { error: 'Unauthorized: Only Finance holds final sign-off authority over ledger transactions.' };
  }

  try {
    const id = formData.get('transactionId') as string;
    const decision = formData.get('decision') as 'APPROVE' | 'REJECT';

    await prisma.financialTransaction.update({
      where: { id },
      data: {
        approvalStatus:
          decision === 'APPROVE'
            ? LedgerApprovalStatus.APPROVED
            : LedgerApprovalStatus.REJECTED,
        approvedByName: session.name || session.username,
        approvedAt: new Date(),
      },
    });

    revalidatePath('/portal/finance');
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || 'Failed to update approval status.' };
  }
}