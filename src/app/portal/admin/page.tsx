import { connection } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Role } from '@prisma/client';
import Link from 'next/link';
import {
  advanceToNextTermAction,
  closeCurrentTermAction,
  enrolStaffAction,
  removeStaffAction,
  assignFormTeacherAction,
  assignTeachingSubjectAction,
  reassignTeachingSubjectAction,
  removeTeachingAssignmentAction,
} from './actions';
import {
  ShieldCheck,
  Calendar,
  UserPlus,
  Trash2,
  BookOpen,
  Users,
  ArrowUpRight,
  Lock,
  ArrowRightLeft,
  ChevronRight,
} from 'lucide-react';

export const instant = false;

type AdminSegment = 'terms' | 'form-teachers' | 'subjects' | 'staff';

export default async function AdminControlPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await connection();
  const session = await getSession();
  const { tab } = await searchParams;

  if (!session || session.role !== Role.ADMIN) {
    redirect('/portal');
  }

  const activeTab: AdminSegment | null =
    tab === 'terms' || tab === 'form-teachers' || tab === 'subjects' || tab === 'staff'
      ? tab
      : null;

  const [terms, staffList, classes, subjects, allAssignments] = await prisma.$transaction([
    prisma.term.findMany({
      include: { academicYear: true },
      orderBy: [{ academicYear: { year: 'desc' } }, { termNumber: 'desc' }],
    }),
    prisma.staff.findMany({
      include: {
        user: { select: { username: true, email: true, role: true, isActive: true } },
        formClasses: { select: { id: true, name: true } },
        teachingClasses: {
          include: {
            subject: { select: { id: true, name: true, code: true } },
            schoolClass: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
    prisma.schoolClass.findMany({
      include: {
        formTeacher: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: [{ formLevel: 'asc' }, { name: 'asc' }],
    }),
    prisma.subject.findMany({
      orderBy: { name: 'asc' },
    }),
    prisma.teachingAssignment.findMany({
      include: {
        staff: { select: { id: true, firstName: true, lastName: true, staffNumber: true } },
        subject: { select: { id: true, name: true, code: true } },
        schoolClass: { select: { id: true, name: true } },
      },
      orderBy: [
        { schoolClass: { formLevel: 'asc' } },
        { schoolClass: { name: 'asc' } },
        { subject: { name: 'asc' } },
      ],
    }),
  ]);

  const currentTerm = terms.find((t) => t.isCurrent) || terms[0];
  const teachers = staffList.filter(
    (s) => s.user.role === Role.TEACHER || s.user.role === Role.ADMIN
  );
  const assignedFormCount = classes.filter((c) => Boolean(c.formTeacherId)).length;

  async function handleAdvanceTerm() {
    'use server';
    await advanceToNextTermAction();
  }

  async function handleCloseTerm(formData: FormData) {
    'use server';
    const termId = formData.get('termId') as string;
    await closeCurrentTermAction(termId);
  }

  async function handleEnrolStaff(formData: FormData) {
    'use server';
    await enrolStaffAction(formData);
  }

  async function handleRemoveStaff(formData: FormData) {
    'use server';
    await removeStaffAction(formData);
  }

  async function handleAssignFormTeacher(formData: FormData) {
    'use server';
    await assignFormTeacherAction(formData);
  }

  async function handleAssignSubject(formData: FormData) {
    'use server';
    await assignTeachingSubjectAction(formData);
  }

  async function handleReassignSubject(formData: FormData) {
    'use server';
    await reassignTeachingSubjectAction(formData);
  }

  async function handleRemoveAssignment(formData: FormData) {
    'use server';
    await removeTeachingAssignmentAction(formData);
  }

  const segments = [
    {
      key: 'terms' as AdminSegment,
      title: '1. Academic Term Lifecycle',
      subtitle: currentTerm
        ? `Active: Term ${currentTerm.termNumber} (${currentTerm.academicYear.year})`
        : 'Initialize academic term',
      badge: currentTerm?.isClosed ? 'CLOSED' : 'ACTIVE',
      icon: Calendar,
      accent: 'text-indigo-700 bg-indigo-50 border-indigo-200',
    },
    {
      key: 'form-teachers' as AdminSegment,
      title: '2. Form Teacher Allocations',
      subtitle: 'Assign class register & attendance liability',
      badge: `${assignedFormCount}/${classes.length} Classes`,
      icon: Users,
      accent: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    },
    {
      key: 'subjects' as AdminSegment,
      title: '3. Subject & Class Allocations',
      subtitle: 'Assign, reassign, or remove teacher subjects',
      badge: `${allAssignments.length} Allocations`,
      icon: BookOpen,
      accent: 'text-blue-700 bg-blue-50 border-blue-200',
    },
    {
      key: 'staff' as AdminSegment,
      title: '4. Staff Enrollment & Directory',
      subtitle: 'Enrol new faculty/staff or remove accounts',
      badge: `${staffList.length} Staff`,
      icon: UserPlus,
      accent: 'text-purple-700 bg-purple-50 border-purple-200',
    },
  ];

  return (
    <div className="space-y-6 font-sans">
      {/* Executive Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-6 w-6 text-[#0f1e36]" />
          <h1 className="text-xl font-bold text-[#0f1e36]">
            Administrator Control Center
          </h1>
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Select an administrative module below to manage academic terms, form teachers, subject allocations, or staff accounts.
        </p>
      </div>

      {/* 4 Clean Interactive Module Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {segments.map((seg) => {
          const Icon = seg.icon;
          const isSelected = activeTab === seg.key;

          return (
            <Link
              key={seg.key}
              href={`/portal/admin?tab=${seg.key}`}
              className={`p-5 rounded-2xl border transition flex flex-col justify-between gap-4 shadow-xs ${
                isSelected
                  ? 'bg-[#0f1e36] text-white border-[#0f1e36] ring-2 ring-blue-500/30'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-[#0f1e36] hover:bg-slate-50/70'
              }`}
            >
              <div className="flex items-center justify-between">
                <div
                  className={`p-2.5 rounded-xl border ${
                    isSelected ? 'bg-white/10 border-white/20 text-white' : seg.accent
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <span
                  className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded-full ${
                    isSelected ? 'bg-blue-500 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {seg.badge}
                </span>
              </div>

              <div>
                <h2 className="font-bold text-sm">{seg.title}</h2>
                <p
                  className={`text-xs mt-0.5 ${
                    isSelected ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {seg.subtitle}
                </p>
              </div>

              <div
                className={`flex items-center justify-between pt-2 border-t text-[11px] font-bold ${
                  isSelected
                    ? 'border-white/15 text-blue-300'
                    : 'border-slate-100 text-[#0f1e36]'
                }`}
              >
                <span>{isSelected ? 'Currently Open' : 'Open Module'}</span>
                <ChevronRight className="h-4 w-4" />
              </div>
            </Link>
          );
        })}
      </div>

      {/* Prompt when no module is expanded yet */}
      {!activeTab && (
        <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center space-y-1">
          <p className="text-sm font-bold text-[#0f1e36]">Select a Control Module Above</p>
          <p className="text-xs text-slate-500">
            Click any of the four cards above to open its management workspace.
          </p>
        </div>
      )}

      {/* MODULE 1: ACADEMIC TERM LIFECYCLE */}
      {activeTab === 'terms' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-[#0f1e36]">
                Academic Term Lifecycle &amp; Session Incrementer
              </h2>
              <p className="text-xs text-slate-500">
                Active Portal Term:{' '}
                <strong className="text-[#0f1e36]">
                  {currentTerm
                    ? `Academic Year ${currentTerm.academicYear.year} • Term ${currentTerm.termNumber} (${
                        currentTerm.isClosed ? 'Ended / Closed' : 'Open'
                      })`
                    : 'Not Initialized'}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {currentTerm && !currentTerm.isClosed && (
                <form action={handleCloseTerm}>
                  <input type="hidden" name="termId" value={currentTerm.id} />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold text-xs transition cursor-pointer"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    <span>End Current Term</span>
                  </button>
                </form>
              )}

              <form action={handleAdvanceTerm}>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0f1e36] hover:bg-[#1a335c] text-white font-bold text-xs shadow-xs transition cursor-pointer"
                >
                  <ArrowUpRight className="h-4 w-4" />
                  <span>Start &amp; Increment Next Term</span>
                </button>
              </form>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {terms.slice(0, 6).map((t) => (
              <div
                key={t.id}
                className={`p-3.5 rounded-xl border flex items-center justify-between ${
                  t.isCurrent
                    ? 'border-blue-600 bg-blue-50/50'
                    : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div>
                  <span className="font-bold text-[#0f1e36] block">
                    Term {t.termNumber} • {t.academicYear.year}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {t.isCurrent ? 'Current Active Session' : 'Archived Session'}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    t.isClosed
                      ? 'bg-slate-200 text-slate-700'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {t.isClosed ? 'CLOSED' : 'OPEN'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODULE 2: FORM TEACHER ALLOCATION */}
      {activeTab === 'form-teachers' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-[#0f1e36]">
              Form Teacher Allocations (Class Register Responsibility)
            </h2>
            <p className="text-xs text-slate-500">
              Assign or change the Form Teacher responsible for each class&apos;s daily attendance register.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {classes.map((cls) => (
              <form
                key={cls.id}
                action={handleAssignFormTeacher}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex items-center justify-between gap-2"
              >
                <input type="hidden" name="classId" value={cls.id} />
                <div>
                  <span className="font-bold text-[#0f1e36] block">{cls.name}</span>
                  <span className="text-[10px] text-slate-500">
                    {cls.formTeacher
                      ? `${cls.formTeacher.firstName} ${cls.formTeacher.lastName}`
                      : 'Unassigned'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    name="staffId"
                    defaultValue={cls.formTeacherId || ''}
                    className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-[11px] font-medium max-w-[135px]"
                  >
                    <option value="">-- Unassigned --</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.lastName}, {t.firstName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 rounded-lg bg-[#0f1e36] text-white font-bold text-[10px] hover:bg-[#1a335c] cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </form>
            ))}
          </div>
        </div>
      )}

      {/* MODULE 3: DYNAMIC SUBJECT & CLASS ALLOCATIONS (ASSIGN, REASSIGN & REMOVE) */}
      {activeTab === 'subjects' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-[#0f1e36]">
              Teaching Subject &amp; Class Allocations
            </h2>
            <p className="text-xs text-slate-500">
              Teachers can hold multiple subjects and classes. Assign new pairs below, reassign any subject/class from one teacher to another, or remove allocations.
            </p>
          </div>

          {/* Add New Subject + Class Allocation */}
          <form
            action={handleAssignSubject}
            className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs items-end"
          >
            <div>
              <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
                Teacher *
              </label>
              <select
                name="staffId"
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.lastName}, {t.firstName} ({t.staffNumber})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
                Subject *
              </label>
              <select
                name="subjectId"
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({sub.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
                Class Stream *
              </label>
              <select
                name="classId"
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#0f1e36] hover:bg-[#1a335c] text-white font-bold cursor-pointer"
            >
              + Assign Subject &amp; Class
            </button>
          </form>

          {/* Active Allocations Ledger with Reassign & Remove */}
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                  <th className="p-3">Class Stream</th>
                  <th className="p-3">Subject</th>
                  <th className="p-3">Current Teacher</th>
                  <th className="p-3">Reassign To Another Teacher</th>
                  <th className="p-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {allAssignments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-400">
                      No teaching subjects or classes allocated yet.
                    </td>
                  </tr>
                ) : (
                  allAssignments.map((alloc) => (
                    <tr key={alloc.id} className="hover:bg-slate-50/70">
                      <td className="p-3 font-bold text-[#0f1e36]">{alloc.schoolClass.name}</td>
                      <td className="p-3 font-semibold text-slate-800">
                        {alloc.subject.name}{' '}
                        <span className="font-mono text-[10px] text-slate-500">
                          ({alloc.subject.code})
                        </span>
                      </td>
                      <td className="p-3 font-semibold text-blue-900">
                        {alloc.staff.lastName}, {alloc.staff.firstName}
                      </td>
                      <td className="p-3">
                        <form action={handleReassignSubject} className="flex items-center gap-1.5">
                          <input type="hidden" name="assignmentId" value={alloc.id} />
                          <select
                            name="newStaffId"
                            defaultValue={alloc.staffId}
                            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-[11px] font-medium"
                          >
                            {teachers.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.lastName}, {t.firstName}
                              </option>
                            ))}
                          </select>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 font-bold text-[10px] cursor-pointer"
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            <span>Reassign</span>
                          </button>
                        </form>
                      </td>
                      <td className="p-3 text-right">
                        <form action={handleRemoveAssignment}>
                          <input type="hidden" name="assignmentId" value={alloc.id} />
                          <button
                            type="submit"
                            title="Remove subject/class allocation"
                            className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 transition cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODULE 4: STAFF ENROLLMENT & DIRECTORY */}
      {activeTab === 'staff' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-[#0f1e36]">
              Staff Enrollment &amp; Directory Management
            </h2>
            <p className="text-xs text-slate-500">
              Enrol new staff members, review active login credentials, or remove staff accounts.
            </p>
          </div>

          <form
            action={handleEnrolStaff}
            className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs items-end"
          >
            <div>
              <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
                First Name *
              </label>
              <input
                type="text"
                name="firstName"
                required
                placeholder="e.g. Farai"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
                Surname *
              </label>
              <input
                type="text"
                name="lastName"
                required
                placeholder="e.g. Mupfumi"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
                Role *
              </label>
              <select
                name="role"
                defaultValue={Role.TEACHER}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value={Role.TEACHER}>Teacher</option>
                <option value={Role.FINANCE}>Finance / Bursar</option>
                <option value={Role.LIBRARIAN}>Librarian</option>
                <option value={Role.ADMIN}>Administrator</option>
              </select>
            </div>

            <div>
              <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
                Phone
              </label>
              <input
                type="text"
                name="phone"
                placeholder="+263 77..."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block font-bold uppercase text-[10px] text-slate-600 mb-1">
                Initial Password
              </label>
              <input
                type="text"
                name="password"
                defaultValue="Phronesis@2026"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
              />
            </div>

            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold cursor-pointer"
            >
              Enrol Staff
            </button>
          </form>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                  <th className="p-3">Staff ID / Login</th>
                  <th className="p-3">Full Name</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Form Class</th>
                  <th className="p-3">Teaching Allocations</th>
                  <th className="p-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {staffList.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70 align-top">
                    <td className="p-3 font-mono font-bold text-blue-900">
                      {st.staffNumber}
                      <span className="block text-[10px] text-slate-400 font-normal">
                        login: {st.user.username}
                      </span>
                    </td>
                    <td className="p-3 font-bold text-slate-900">
                      {st.lastName}, {st.firstName}
                      {st.phone && (
                        <span className="block text-[10px] text-slate-500 font-normal">
                          {st.phone}
                        </span>
                      )}
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800">
                        {st.user.role}
                      </span>
                    </td>
                    <td className="p-3 font-semibold text-emerald-800">
                      {st.formClasses.length > 0
                        ? st.formClasses.map((fc) => fc.name).join(', ')
                        : '—'}
                    </td>
                    <td className="p-3">
                      {st.teachingClasses.length === 0 ? (
                        <span className="text-slate-400 italic text-[11px]">None</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {st.teachingClasses.map((tc) => (
                            <span
                              key={tc.id}
                              className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-semibold text-blue-900"
                            >
                              {tc.subject.code} • {tc.schoolClass.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <form action={handleRemoveStaff}>
                        <input type="hidden" name="staffId" value={st.id} />
                        <button
                          type="submit"
                          title="Remove staff account"
                          className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 transition cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}