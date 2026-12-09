import { connection } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Role, StudentStatus } from '@prisma/client';
import Link from 'next/link';
import {
  Users,
  GraduationCap,
  Coins,
  FileText,
  Award,
  ArrowRight,
  ShieldCheck,
  Clock,
  Calendar,
  BookOpen,
} from 'lucide-react';

export const instant = false;

export default async function PortalDashboardPage() {
  await connection();
  const session = await getSession();

  if (!session) {
    redirect('/login');
  }

  const isAdmin = session.role === Role.ADMIN;
  const isTeacher = session.role === Role.TEACHER;
  const isFinance = session.role === Role.FINANCE;
  const isStudent = session.role === Role.STUDENT;

  // Fetch the dynamic active term controlled by Admin
  const activeTerm = await prisma.term.findFirst({
    where: { isCurrent: true },
    include: { academicYear: true },
    orderBy: [{ academicYear: { year: 'desc' } }, { termNumber: 'desc' }],
  });

  const activeTermBanner = activeTerm
    ? `Academic Year ${activeTerm.academicYear.year} • Term ${activeTerm.termNumber} (${activeTerm.isClosed ? 'Closed' : 'Active Session'})`
    : 'Academic Session 2026 • Term 1';

  // 1. STUDENT DASHBOARD VIEW (No Quick Workflows, No Result/Slip links on dashboard)
  if (isStudent && session.studentId) {
    const student = await prisma.student.findUnique({
      where: { id: session.studentId },
      include: {
        enrolments: {
          include: { schoolClass: true },
          orderBy: { academicYear: 'desc' },
          take: 1,
        },
        invoices: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        examMarks: {
          where: activeTerm ? { exam: { termId: activeTerm.id } } : undefined,
          select: { id: true },
        },
      },
    });

    const currentClass = student?.enrolments[0]?.schoolClass.name || 'Unassigned';
    const balance = student?.invoices[0]?.balance ?? 0;

    return (
      <div className="space-y-6 font-sans">
        <div className="bg-[#0f1e36] text-white p-6 sm:p-8 rounded-2xl shadow-sm">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="inline-block px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-widest bg-white/10 text-slate-200">
              Student Dossier • {currentClass}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-500/20 text-blue-200">
              <Calendar className="h-3 w-3" />
              <span>{activeTermBanner}</span>
            </span>
          </div>
          <h1 className="text-2xl font-serif font-bold">
            Welcome back, {student?.firstName || session.name}
          </h1>
          <p className="text-xs text-slate-300 font-mono uppercase mt-1">
            ID: {student?.studentNumber || session.username}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
            <span className="text-[11px] font-bold uppercase text-slate-400">Current Class</span>
            <p className="text-xl font-black text-[#0f1e36]">{currentClass}</p>
            <p className="text-xs text-slate-500">
              Academic Year {activeTerm?.academicYear.year || student?.enrolments[0]?.academicYear || 2026}
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
            <span className="text-[11px] font-bold uppercase text-slate-400">Fee Account Status</span>
            <p
              className={`text-xl font-black font-mono ${
                balance > 0 ? 'text-amber-600' : 'text-emerald-700'
              }`}
            >
              {balance > 0 ? `$${balance.toFixed(2)} Due` : 'Settled'}
            </p>
            <Link
              href="/portal/finance"
              className="text-xs font-semibold text-blue-700 hover:underline inline-block"
            >
              View Fee Statement &rarr;
            </Link>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
            <span className="text-[11px] font-bold uppercase text-slate-400">Current Term Subjects</span>
            <p className="text-xl font-black text-[#0f1e36] font-mono">
              {student?.examMarks.length ?? 0} Subjects
            </p>
            <p className="text-xs text-slate-500">
              Open Marks &amp; Academics in the sidebar to view results
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 2. TEACHER DASHBOARD VIEW (No Quick Workflows, No Finance/Fee data)
  if (isTeacher) {
    const staff = session.staffId
      ? await prisma.staff.findUnique({
          where: { id: session.staffId },
          include: {
            formClasses: {
              include: {
                _count: {
                  select: {
                    enrolments: { where: { student: { status: StudentStatus.ENROLLED } } },
                  },
                },
              },
            },
            teachingClasses: {
              include: { subject: true, schoolClass: true },
            },
          },
        })
      : null;

    const formClass = staff?.formClasses[0];
    const assignedSubjectsCount = staff?.teachingClasses.length ?? 0;

    return (
      <div className="space-y-6 font-sans">
        <div className="bg-[#0f1e36] text-white p-6 sm:p-8 rounded-2xl shadow-sm">
          <div className="flex flex-wrap items-center gap-2 text-slate-300 text-xs font-semibold uppercase tracking-wider mb-1">
            <ShieldCheck className="h-4 w-4" />
            <span>Faculty Workspace</span>
            <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-mono">
              {activeTermBanner}
            </span>
          </div>
          <h1 className="text-2xl font-serif font-bold">
            Welcome, {staff ? `${staff.firstName} ${staff.lastName}` : session.name || session.username}
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Manage your assigned subject assessments and daily form class attendance register
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[11px] font-bold uppercase">Designated Form Class</span>
              <Users className="h-4 w-4 text-[#0f1e36]" />
            </div>
            <p className="text-xl font-black text-[#0f1e36]">
              {formClass ? formClass.name : 'Not Assigned'}
            </p>
            <p className="text-xs text-slate-500">
              {formClass
                ? `${formClass._count.enrolments} Enrolled Students in Register`
                : 'Awaiting Form Teacher allocation by Admin'}
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[11px] font-bold uppercase">Teaching Allocations</span>
              <BookOpen className="h-4 w-4 text-blue-700" />
            </div>
            <p className="text-xl font-black text-[#0f1e36] font-mono">
              {assignedSubjectsCount} Allocations
            </p>
            <p className="text-xs text-slate-500">
              Subject &amp; class streams assigned for mark entry
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[11px] font-bold uppercase">Active Term</span>
              <Calendar className="h-4 w-4 text-emerald-700" />
            </div>
            <p className="text-xl font-black text-[#0f1e36]">
              {activeTerm ? `Term ${activeTerm.termNumber} (${activeTerm.academicYear.year})` : 'Term 1'}
            </p>
            <p className="text-xs text-slate-500">
              {activeTerm?.isClosed ? 'Term Closed (Read-Only)' : 'Open for Daily Register & Marks'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // 3. ADMIN, FINANCE & LIBRARIAN DASHBOARD VIEW
  const [totalStudents, pendingApps, totalExams, unpaidInvoices] = await prisma.$transaction([
    prisma.student.count({ where: { status: StudentStatus.ENROLLED } }),
    prisma.application.count({ where: { status: 'PENDING' } }),
    prisma.exam.count({ where: activeTerm ? { termId: activeTerm.id } : undefined }),
    prisma.invoice.aggregate({ _sum: { balance: true } }),
  ]);

  return (
    <div className="space-y-6 font-sans">
      <div className="bg-[#0f1e36] text-white p-6 sm:p-8 rounded-2xl shadow-sm">
        <div className="flex flex-wrap items-center gap-2 text-slate-300 text-xs font-semibold uppercase tracking-wider mb-1">
          <ShieldCheck className="h-4 w-4" />
          <span>{session.role} Workspace</span>
          <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-mono">
            {activeTermBanner}
          </span>
        </div>
        <h1 className="text-2xl font-serif font-bold">
          Welcome, {session.name || session.username}
        </h1>
        <p className="text-xs text-slate-300 mt-1">
          Phronesis College Centralized Academic & Institutional Management
        </p>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase">Enrolled Students</span>
            <Users className="h-4 w-4 text-[#0f1e36]" />
          </div>
          <p className="text-2xl font-black text-[#0f1e36] font-mono">{totalStudents}</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase">Pending Admissions</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="text-2xl font-black text-[#0f1e36] font-mono">{pendingApps}</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[11px] font-bold uppercase">Term Exam Cycles</span>
            <GraduationCap className="h-4 w-4 text-blue-700" />
          </div>
          <p className="text-2xl font-black text-[#0f1e36] font-mono">{totalExams}</p>
        </div>

        {(isAdmin || isFinance) && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-slate-400">
              <span className="text-[11px] font-bold uppercase">Outstanding Fees</span>
              <Coins className="h-4 w-4 text-emerald-700" />
            </div>
            <p className="text-2xl font-black text-[#0f1e36] font-mono">
              ${(unpaidInvoices._sum.balance ?? 0).toFixed(2)}
            </p>
          </div>
        )}
      </div>

      {/* QUICK WORKFLOWS — VISIBLE TO ADMIN ONLY */}
      {isAdmin && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#0f1e36]">
              Administrator Quick Workflows
            </h2>
            <p className="text-xs text-slate-500">
              Direct executive shortcuts across term control, staff/student enrollment, admissions, and finance
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <Link
              href="/portal/admin"
              className="p-4 rounded-xl border border-slate-200 hover:border-[#0f1e36] hover:bg-slate-50 transition flex items-center justify-between font-bold text-[#0f1e36]"
            >
              <span className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-indigo-700" />
                <span>Term &amp; Staff Control</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>

            <Link
              href="/portal/admissions"
              className="p-4 rounded-xl border border-slate-200 hover:border-[#0f1e36] hover:bg-slate-50 transition flex items-center justify-between font-bold text-[#0f1e36]"
            >
              <span className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-blue-700" />
                <span>Review Admissions</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>

            <Link
              href="/portal/students"
              className="p-4 rounded-xl border border-slate-200 hover:border-[#0f1e36] hover:bg-slate-50 transition flex items-center justify-between font-bold text-[#0f1e36]"
            >
              <span className="flex items-center gap-2">
                <Users className="h-4 w-4 text-emerald-700" />
                <span>Student Directory</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>

            <Link
              href="/portal/finance"
              className="p-4 rounded-xl border border-slate-200 hover:border-[#0f1e36] hover:bg-slate-50 transition flex items-center justify-between font-bold text-[#0f1e36]"
            >
              <span className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-amber-600" />
                <span>Fee Ledger</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}