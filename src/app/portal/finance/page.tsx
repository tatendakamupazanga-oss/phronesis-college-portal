import { connection } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import {
  Role,
  StudentStatus,
  TransactionDirection,
  LedgerApprovalStatus,
} from '@prisma/client';
import {
  recordLedgerTransactionAction,
  decideLedgerTransactionAction,
} from './actions';
import { GenerateInvoiceDialog } from '@/components/generate-invoice-dialog';
import { RecordPaymentDialog } from '@/components/record-payment-dialog';
import {
  Coins,
  TrendingUp,
  TrendingDown,
  Wallet,
  CheckCircle2,
  XCircle,
  Clock,
  FileSpreadsheet,
} from 'lucide-react';

export const instant = false;

export default async function FinanceBookkeepingPage() {
  await connection();
  const session = await getSession();

  if (
    !session ||
    (session.role !== Role.ADMIN &&
      session.role !== Role.FINANCE &&
      session.role !== Role.STUDENT)
  ) {
    redirect('/portal');
  }

  const isFinance = session.role === Role.FINANCE;
  const isAdmin = session.role === Role.ADMIN;
  const isStudent = session.role === Role.STUDENT;

  // 1. STUDENT VIEW: Strictly own Fee Statement & Receipts
  if (isStudent) {
    if (!session.studentId) redirect('/portal');

    const invoices = await prisma.invoice.findMany({
      where: { studentId: session.studentId },
      include: {
        term: { include: { academicYear: true } },
        payments: { orderBy: { paymentDate: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return (
      <div className="space-y-6 font-sans">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center gap-2">
            <Coins className="h-6 w-6 text-[#0f1e36]" />
            <h1 className="text-xl font-bold text-[#0f1e36]">My Tuition &amp; Fee Statement</h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Official term invoices, balances, and payment receipts
          </p>
        </div>

        {invoices.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
            No fee invoices have been issued on your account yet.
          </div>
        ) : (
          invoices.map((inv) => (
            <div
              key={inv.id}
              className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <span className="font-mono font-bold text-blue-900">{inv.invoiceNumber}</span>
                  <h2 className="font-bold text-sm text-[#0f1e36]">
                    Academic Year {inv.term.academicYear.year} • Term {inv.term.termNumber}
                  </h2>
                </div>
                <div className="text-right font-mono">
                  <span className="block text-[10px] text-slate-400">BALANCE DUE</span>
                  <span
                    className={`text-lg font-black ${
                      inv.balance > 0 ? 'text-amber-600' : 'text-emerald-700'
                    }`}
                  >
                    ${inv.balance.toFixed(2)}
                  </span>
                </div>
              </div>

              {inv.payments.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400">
                    Recorded Receipts
                  </span>
                  {inv.payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200 font-mono"
                    >
                      <span>
                        {p.receiptNo} • {p.method}
                      </span>
                      <span className="font-bold text-emerald-700">
                        +${p.amountPaid.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    );
  }

  // 2. FINANCE & ADMIN VIEW: Full Bookkeeping & Accounting Ledger + Billing Dialog Data
  const [invoices, feePayments, ledgerTransactions, terms, classes, enrolledStudents] =
    await prisma.$transaction([
      prisma.invoice.findMany({
        include: {
          student: { select: { firstName: true, lastName: true, studentNumber: true } },
          term: { include: { academicYear: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.payment.findMany({
        select: { amountPaid: true },
      }),
      prisma.financialTransaction.findMany({
        orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
      }),
      prisma.term.findMany({
        include: { academicYear: true },
        orderBy: [{ isCurrent: 'desc' }, { academicYear: { year: 'desc' } }, { termNumber: 'asc' }],
      }),
      prisma.schoolClass.findMany({
        select: { id: true, name: true, formLevel: true },
        orderBy: [{ formLevel: 'asc' }, { name: 'asc' }],
      }),
      prisma.student.findMany({
        where: { status: StudentStatus.ENROLLED },
        select: {
          id: true,
          studentNumber: true,
          firstName: true,
          lastName: true,
          enrolments: {
            select: { schoolClass: { select: { name: true } } },
            orderBy: { academicYear: 'desc' },
            take: 1,
          },
        },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      }),
    ]);

  const approvedLedgerInflows = ledgerTransactions
    .filter(
      (t) =>
        t.direction === TransactionDirection.INFLOW &&
        t.approvalStatus === LedgerApprovalStatus.APPROVED
    )
    .reduce((sum, t) => sum + t.amount, 0);

  const feeCollectionsTotal = feePayments.reduce((sum, p) => sum + p.amountPaid, 0);
  const totalMoneyIn = feeCollectionsTotal + approvedLedgerInflows;

  const totalMoneyOut = ledgerTransactions
    .filter(
      (t) =>
        t.direction === TransactionDirection.OUTFLOW &&
        t.approvalStatus === LedgerApprovalStatus.APPROVED
    )
    .reduce((sum, t) => sum + t.amount, 0);

  const netCashBalance = totalMoneyIn - totalMoneyOut;
  const outstandingReceivables = invoices.reduce((sum, i) => sum + i.balance, 0);
  const pendingApprovalCount = ledgerTransactions.filter(
    (t) => t.approvalStatus === LedgerApprovalStatus.PENDING_FINANCE
  ).length;

  const dialogTerms = terms.map((t) => ({
    id: t.id,
    termNumber: t.termNumber,
    year: t.academicYear.year,
  }));

  const dialogStudents = enrolledStudents.map((s) => ({
    id: s.id,
    studentNumber: s.studentNumber,
    fullName: `${s.lastName}, ${s.firstName}`,
    className: s.enrolments[0]?.schoolClass.name || 'Unassigned',
  }));

  const unpaidInvoices = invoices
    .filter((i) => i.balance > 0)
    .map((i) => ({
      id: i.id,
      invoiceNumber: i.invoiceNumber,
      studentName: `${i.student.lastName}, ${i.student.firstName}`,
      studentNumber: i.student.studentNumber,
      balance: i.balance,
    }));

  async function handleRecordTransaction(formData: FormData) {
    'use server';
    await recordLedgerTransactionAction(formData);
  }

  async function handleDecideTransaction(formData: FormData) {
    'use server';
    await decideLedgerTransactionAction(formData);
  }

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-6 w-6 text-[#0f1e36]" />
            <h1 className="text-xl font-bold text-[#0f1e36]">
              Institutional Bookkeeping &amp; Accounting Ledger
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Cashbook tracking of all institutional inflows, student tuition receipts, and approved expenditures.{' '}
            <strong className="text-[#0f1e36]">
              {isFinance
                ? 'You hold final Finance sign-off authority.'
                : 'Entries logged by Admin require final Finance approval.'}
            </strong>
          </p>
        </div>
      </div>

      {/* 4 Bookkeeping Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase">Total Money In (Inflows)</span>
            <TrendingUp className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="text-2xl font-black font-mono text-emerald-700">
            ${totalMoneyIn.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500">
            Fees: ${feeCollectionsTotal.toFixed(2)} + Other: ${approvedLedgerInflows.toFixed(2)}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase">Total Money Out (Expenses)</span>
            <TrendingDown className="h-4 w-4 text-rose-700" />
          </div>
          <p className="text-2xl font-black font-mono text-rose-700">
            ${totalMoneyOut.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500">
            {pendingApprovalCount > 0
              ? `${pendingApprovalCount} entry awaiting Finance sign-off`
              : 'All disbursements reconciled'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase">Net Cash Position</span>
            <Wallet className="h-4 w-4 text-[#0f1e36]" />
          </div>
          <p
            className={`text-2xl font-black font-mono ${
              netCashBalance >= 0 ? 'text-[#0f1e36]' : 'text-rose-700'
            }`}
          >
            ${netCashBalance.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500">Approved Inflows minus Outflows</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase">Unpaid Student Fees</span>
            <Coins className="h-4 w-4 text-amber-600" />
          </div>
          <p className="text-2xl font-black font-mono text-amber-600">
            ${outstandingReceivables.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500">Accounts Receivable</p>
        </div>
      </div>

      {/* Record Income (Money In) or Expenditure (Money Out) */}
      <form
        action={handleRecordTransaction}
        className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 text-xs"
      >
        <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
          <h2 className="font-bold uppercase tracking-wider text-[#0f1e36]">
            Record Cashbook Entry (Money In / Money Out)
          </h2>
          {isAdmin && (
            <span className="px-2.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-semibold text-[11px]">
              Admin entries route to Finance for final sign-off
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
              Type *
            </label>
            <select
              name="direction"
              required
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-bold"
            >
              <option value={TransactionDirection.OUTFLOW}>Money Out (Expense)</option>
              <option value={TransactionDirection.INFLOW}>Money In (Other Income)</option>
            </select>
          </div>

          <div>
            <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
              Account Category *
            </label>
            <select
              name="category"
              required
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
            >
              <option value="Salaries & Allowances">Salaries &amp; Allowances</option>
              <option value="Utilities & Internet">Utilities &amp; Internet</option>
              <option value="Stationery & Lab Supplies">Stationery &amp; Lab Supplies</option>
              <option value="Maintenance & Repairs">Maintenance &amp; Repairs</option>
              <option value="Books & Teaching Aids">Books &amp; Teaching Aids</option>
              <option value="Uniforms & Tuckshop Income">Uniforms &amp; Tuckshop Income</option>
              <option value="Exam & Registration Fees">Exam &amp; Registration Fees</option>
              <option value="Grants & Donations">Grants &amp; Donations</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
              Narration / Description *
            </label>
            <input
              type="text"
              name="description"
              required
              placeholder="e.g. ZESA prepaid electricity & internet bundle"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            />
          </div>

          <div>
            <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
              Amount (USD) *
            </label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              name="amount"
              required
              placeholder="0.00"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono font-bold"
            />
          </div>

          <div>
            <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
              Payment Method
            </label>
            <select
              name="paymentMethod"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
            >
              <option value="Cash">Cash</option>
              <option value="EcoCash">EcoCash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="Direct Deposit">Direct Deposit</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-3">
            <input
              type="text"
              name="reference"
              placeholder="Receipt / Voucher Ref (Optional)"
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono text-xs"
            />
            <input
              type="date"
              name="transactionDate"
              defaultValue={new Date().toISOString().slice(0, 10)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono text-xs"
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#0f1e36] hover:bg-[#1a335c] text-white font-bold shadow-xs transition cursor-pointer"
          >
            Post to Cashbook
          </button>
        </div>
      </form>

      {/* Cashbook Ledger Table (With Finance Final Sign-Off Controls) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#0f1e36]">
            General Cashbook &amp; Expenditure Ledger
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                <th className="p-3.5">Date &amp; Voucher</th>
                <th className="p-3.5">Category &amp; Narration</th>
                <th className="p-3.5">Recorded By</th>
                <th className="p-3.5 text-right">Money In (+)</th>
                <th className="p-3.5 text-right">Money Out (-)</th>
                <th className="p-3.5 text-center">Finance Sign-Off</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ledgerTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    No cashbook entries recorded yet.
                  </td>
                </tr>
              ) : (
                ledgerTransactions.map((tx) => {
                  const isInflow = tx.direction === TransactionDirection.INFLOW;
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="p-3.5 font-mono">
                        <span className="font-bold text-[#0f1e36] block">{tx.voucherNo}</span>
                        <span className="text-[10px] text-slate-500">
                          {new Date(tx.transactionDate).toISOString().slice(0, 10)} •{' '}
                          {tx.paymentMethod}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <span className="font-bold text-slate-900 block">{tx.category}</span>
                        <span className="text-slate-600">{tx.description}</span>
                      </td>
                      <td className="p-3.5 text-slate-600">
                        {tx.recordedByName}{' '}
                        <span className="text-[10px] font-mono uppercase text-slate-400">
                          ({tx.recordedByRole})
                        </span>
                      </td>
                      <td className="p-3.5 text-right font-mono font-bold text-emerald-700">
                        {isInflow ? `+$${tx.amount.toFixed(2)}` : '—'}
                      </td>
                      <td className="p-3.5 text-right font-mono font-bold text-rose-700">
                        {!isInflow ? `-$${tx.amount.toFixed(2)}` : '—'}
                      </td>
                      <td className="p-3.5 text-center">
                        {tx.approvalStatus === LedgerApprovalStatus.APPROVED ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>Signed Off</span>
                          </span>
                        ) : tx.approvalStatus === LedgerApprovalStatus.REJECTED ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                            <XCircle className="h-3 w-3" />
                            <span>Rejected</span>
                          </span>
                        ) : isFinance ? (
                          <div className="inline-flex items-center gap-1.5">
                            <form action={handleDecideTransaction}>
                              <input type="hidden" name="transactionId" value={tx.id} />
                              <input type="hidden" name="decision" value="APPROVE" />
                              <button
                                type="submit"
                                className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[10px] cursor-pointer"
                              >
                                Approve
                              </button>
                            </form>
                            <form action={handleDecideTransaction}>
                              <input type="hidden" name="transactionId" value={tx.id} />
                              <input type="hidden" name="decision" value="REJECT" />
                              <button
                                type="submit"
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] cursor-pointer"
                              >
                                Reject
                              </button>
                            </form>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            <Clock className="h-3 w-3" />
                            <span>Awaiting Finance</span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Student Fee Invoices Overview + Billing Dialogs */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#0f1e36]">
            Student Fee Invoices &amp; Balances
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <GenerateInvoiceDialog
              terms={dialogTerms}
              classes={classes}
              students={dialogStudents}
            />
            {unpaidInvoices.length > 0 && (
              <RecordPaymentDialog invoices={unpaidInvoices} />
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                <th className="p-3.5">Invoice #</th>
                <th className="p-3.5">Student</th>
                <th className="p-3.5">Term</th>
                <th className="p-3.5 text-right">Total Due</th>
                <th className="p-3.5 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400">
                    No student invoices generated for this term yet. Click &ldquo;Generate Invoices&rdquo; above.
                  </td>
                </tr>
              ) : (
                invoices.slice(0, 20).map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="p-3.5 font-mono font-bold text-blue-900">{inv.invoiceNumber}</td>
                    <td className="p-3.5 font-semibold text-slate-900">
                      {inv.student.lastName}, {inv.student.firstName}{' '}
                      <span className="font-mono text-[10px] text-slate-500">
                        ({inv.student.studentNumber})
                      </span>
                    </td>
                    <td className="p-3.5">
                      Term {inv.term.termNumber} ({inv.term.academicYear.year})
                    </td>
                    <td className="p-3.5 text-right font-mono">${inv.totalDue.toFixed(2)}</td>
                    <td className="p-3.5 text-right font-mono font-bold">
                      {inv.balance > 0 ? (
                        <span className="text-amber-600">${inv.balance.toFixed(2)}</span>
                      ) : (
                        <span className="text-emerald-700">Settled</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}