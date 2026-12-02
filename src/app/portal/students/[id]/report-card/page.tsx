import { connection } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Role } from '@prisma/client';
import { PrintReportButton } from '@/components/print-report-button';
import { CheckCircle2, AlertCircle } from 'lucide-react';

export const instant = false;

/**
 * Official Phronesis College Grading Scale:
 * 80-100: A | 70-79: B | 60-69: C | 50-59: D | 45-49: E | 0-44: U
 */
function calculatePhronesisGrade(percentage: number): string {
  const score = Math.round(percentage);
  if (score >= 80) return 'A';
  if (score >= 70) return 'B';
  if (score >= 60) return 'C';
  if (score >= 50) return 'D';
  if (score >= 45) return 'E';
  return 'U';
}

function generateOverallRemark(average: number): string {
  if (average >= 80) {
    return 'An exceptional academic performance demonstrating mastery, discipline, and diligence across all subjects.';
  }
  if (average >= 70) {
    return 'Commendable academic attainment with strong understanding across the curriculum. Keep up the high standard.';
  }
  if (average >= 60) {
    return 'A solid and steady performance. Continued focus and revision will unlock even higher distinction grades.';
  }
  if (average >= 50) {
    return 'Satisfactory progress achieved. Greater consistency in coursework and exam preparation is encouraged.';
  }
  if (average >= 45) {
    return 'Borderline attainment. Dedicated extra study and consultation with subject teachers is strongly advised.';
  }
  return 'Shows potential for growth and is encouraged to keep striving for progress with confidence and determination.';
}

export default async function StudentReportCardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const session = await getSession();
  const { id: studentId } = await params;

  if (!session) {
    redirect('/login');
  }

  // RBAC Guard: Students can only view their own report card
  if (session.role === Role.STUDENT && session.studentId !== studentId) {
    redirect('/portal/academics');
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      enrolments: {
        include: { schoolClass: true },
        orderBy: { academicYear: 'desc' },
        take: 1,
      },
      examMarks: {
        include: {
          subject: true,
          exam: {
            include: { term: true },
          },
        },
        orderBy: { subject: { name: 'asc' } },
      },
      invoices: {
        orderBy: { createdAt: 'desc' },
        take: 1,
      },
    },
  });

  if (!student) {
    redirect('/portal/students');
  }

  const currentClass = student.enrolments[0]?.schoolClass.name || 'ZJC';
  const academicYear = student.enrolments[0]?.academicYear || 2026;
  const activeExam = student.examMarks[0]?.exam;
  const latestInvoice = student.invoices[0];
  const isFeeSettled = (latestInvoice?.balance ?? 0) <= 0;

  const subjectCount = student.examMarks.length;
  const totalMarksObtained = student.examMarks.reduce((sum, m) => sum + Math.round(m.mark), 0);
  const totalMaxMarks = student.examMarks.reduce((sum, m) => sum + Math.round(m.maxMark || 100), 0);

  const averagePercentage =
    subjectCount > 0
      ? Math.round(
          student.examMarks.reduce((sum, m) => sum + m.percentage, 0) / subjectCount
        )
      : 0;

  const overallGrade = calculatePhronesisGrade(averagePercentage);
  const overallRemark = generateOverallRemark(averagePercentage);

  const gradeKey = [
    { range: '80-100', grade: 'A' },
    { range: '70-79', grade: 'B' },
    { range: '60-69', grade: 'C' },
    { range: '50-59', grade: 'D' },
    { range: '45-49', grade: 'E' },
    { range: '0-44', grade: 'U' },
  ];

  return (
    <div className="space-y-6">
      {/* Screen-Only Action Bar */}
      <div className="print:hidden bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
            Official Examination Report Card
          </span>
          <h1 className="text-base font-bold text-[#0f1e36]">
            {student.firstName} {student.lastName} ({student.studentNumber.toUpperCase()})
          </h1>
        </div>
        <div className="flex items-center space-x-3">
          <PrintReportButton />
        </div>
      </div>

      {/* Printable A4 Report Card Sheet */}
      <div className="bg-white mx-auto max-w-3xl p-8 sm:p-12 rounded-2xl border border-slate-300 shadow-md print:shadow-none print:border-none print:p-2 print:max-w-none text-[#0f1e36] font-sans">
        
        {/* Top Crest & School Header */}
        <div className="text-center border-b-2 border-[#0f1e36] pb-5 mb-6 space-y-2">
          <div className="flex justify-center">
            <div className="h-20 w-20 rounded-2xl bg-[#091322] p-2 flex items-center justify-center shadow-xs">
              <img
                src="/logo.svg"
                alt="Phronesis College Crest"
                className="h-16 w-16 object-contain"
              />
            </div>
          </div>
          <div>
            <h2 className="text-2xl font-serif font-black tracking-wide uppercase text-[#0f1e36]">
              PHRONESIS COLLEGE
            </h2>
            <p className="text-xs font-semibold italic text-slate-600 tracking-wider uppercase">
              Knowledge and Wisdom
            </p>
          </div>
          <div className="pt-2">
            <span className="inline-block bg-[#0f1e36] text-white text-xs font-bold uppercase tracking-widest px-5 py-1.5 rounded">
              {activeExam?.title ? `${activeExam.title} — Report Card` : 'Examination Report Card'}
            </span>
          </div>
        </div>

        {/* Student Identification Grid */}
        <div className="border border-slate-300 rounded-lg overflow-hidden mb-6 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-300">
            <div className="p-3 bg-slate-50/70">
              <span className="block text-[10px] font-bold uppercase text-slate-500">Student Name</span>
              <span className="font-bold text-sm text-[#0f1e36]">
                {student.firstName} {student.lastName}
              </span>
            </div>
            <div className="p-3 bg-slate-50/70">
              <span className="block text-[10px] font-bold uppercase text-slate-500">Student ID</span>
              <span className="font-mono font-bold text-sm text-[#0f1e36] uppercase">
                {student.studentNumber}
              </span>
            </div>
            <div className="p-3 bg-slate-50/70 col-span-2 sm:col-span-1">
              <span className="block text-[10px] font-bold uppercase text-slate-500">Class</span>
              <span className="font-bold text-sm text-[#0f1e36]">{currentClass}</span>
            </div>
          </div>
          <div className="grid grid-cols-2 divide-x divide-slate-300 border-t border-slate-300">
            <div className="p-3">
              <span className="block text-[10px] font-bold uppercase text-slate-500">Academic Year</span>
              <span className="font-bold text-slate-900">
                {academicYear}-{academicYear + 1}
              </span>
            </div>
            <div className="p-3">
              <span className="block text-[10px] font-bold uppercase text-slate-500">Term</span>
              <span className="font-bold text-slate-900">
                {activeExam?.term?.name || 'Third Term (End of Year)'}
              </span>
            </div>
          </div>
        </div>

        {/* Subjects, Marks Obtained & Grade Table */}
        <div className="mb-6">
          <table className="w-full text-left text-xs border border-slate-400 border-collapse">
            <thead>
              <tr className="bg-[#0f1e36] text-white font-bold uppercase tracking-wider text-[11px]">
                <th className="p-3 border-r border-slate-500">SUBJECTS</th>
                <th className="p-3 border-r border-slate-500 text-center w-36">MARKS OBTAINED</th>
                <th className="p-3 text-center w-24">GRADE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {student.examMarks.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-slate-400">
                    No examination marks recorded for this term yet.
                  </td>
                </tr>
              ) : (
                student.examMarks.map((m) => {
                  const computedGrade = calculatePhronesisGrade(m.percentage);
                  return (
                    <tr key={m.id} className="odd:bg-white even:bg-slate-50/60">
                      <td className="p-2.5 px-3 border-r border-slate-300 font-semibold text-slate-900">
                        {m.subject.name}
                      </td>
                      <td className="p-2.5 border-r border-slate-300 text-center font-mono font-bold text-slate-900">
                        {Math.round(m.mark)}
                      </td>
                      <td className="p-2.5 text-center font-mono font-black text-sm">
                        <span
                          className={
                            computedGrade === 'A'
                              ? 'text-emerald-700'
                              : computedGrade === 'B'
                              ? 'text-blue-800'
                              : computedGrade === 'C'
                              ? 'text-slate-900'
                              : computedGrade === 'U'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }
                        >
                          {computedGrade}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Summary Block */}
        <div className="mb-6">
          <table className="w-full text-xs border border-slate-400 border-collapse">
            <thead>
              <tr className="bg-slate-200 border-b border-slate-400">
                <th colSpan={2} className="p-2 px-3 text-left font-black uppercase tracking-wider text-[#0f1e36]">
                  SUMMARY
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              <tr>
                <td className="p-2.5 px-3 font-bold text-slate-700 border-r border-slate-300 w-1/2">
                  Total Marks
                </td>
                <td className="p-2.5 px-3 font-mono font-black text-slate-900">
                  {totalMarksObtained}/{totalMaxMarks > 0 ? totalMaxMarks : 700}
                </td>
              </tr>
              <tr>
                <td className="p-2.5 px-3 font-bold text-slate-700 border-r border-slate-300">
                  Average Percentage
                </td>
                <td className="p-2.5 px-3 font-mono font-black text-slate-900">
                  {averagePercentage}%
                </td>
              </tr>
              <tr>
                <td className="p-2.5 px-3 font-bold text-slate-700 border-r border-slate-300">
                  Overall Grade
                </td>
                <td className="p-2.5 px-3 font-mono font-black text-base text-[#0f1e36]">
                  {overallGrade}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Remarks Section */}
        <div className="border border-slate-400 rounded-lg p-3.5 mb-6 bg-slate-50/60">
          <span className="block text-[11px] font-black uppercase tracking-wider text-[#0f1e36] mb-1">
            REMARKS
          </span>
          <p className="text-xs text-slate-800 leading-relaxed font-medium">
            {overallRemark}
          </p>
        </div>

        {/* Grade Key Table */}
        <div className="mb-8">
          <table className="w-full text-center text-xs border border-slate-400 border-collapse font-mono">
            <tbody>
              <tr className="bg-slate-100 border-b border-slate-400 font-bold text-slate-700">
                <td rowSpan={2} className="p-2 border-r border-slate-400 font-sans font-black uppercase text-[#0f1e36] w-24">
                  GRADE<br />KEY
                </td>
                {gradeKey.map((item) => (
                  <td key={item.range} className="p-1.5 border-r border-slate-300 last:border-r-0">
                    {item.range}
                  </td>
                ))}
              </tr>
              <tr className="bg-white font-black text-[#0f1e36]">
                {gradeKey.map((item) => (
                  <td key={item.grade} className="p-1.5 border-r border-slate-300 last:border-r-0">
                    {item.grade}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        {/* Official Signatures & Bursar Status */}
        <div className="pt-6 border-t border-slate-300 grid grid-cols-3 gap-6 text-xs text-center">
          <div className="space-y-2">
            <div className="border-b border-slate-500 h-10" />
            <span className="font-bold text-slate-700 block text-[11px]">
              Class Teacher&apos;s signature
            </span>
          </div>

          <div className="space-y-2">
            <div className="border-b border-slate-500 h-10" />
            <span className="font-bold text-slate-700 block text-[11px]">
              Head of Department
            </span>
          </div>

          <div className="space-y-2">
            <div className="border-b border-slate-500 h-10" />
            <span className="font-bold text-slate-700 block text-[11px]">
              Principal
            </span>
          </div>
        </div>

        {/* Subtle Fee Clearance Footer */}
        <div className="mt-6 pt-3 border-t border-dashed border-slate-200 flex items-center justify-between text-[10px] text-slate-500 font-mono">
          <span>PHRONESIS COLLEGE • HARARE</span>
          <span className={`inline-flex items-center gap-1 font-bold ${isFeeSettled ? 'text-emerald-700' : 'text-amber-700'}`}>
            {isFeeSettled ? (
              <>
                <CheckCircle2 className="h-3 w-3" />
                <span>ACCOUNTS CLEARED</span>
              </>
            ) : (
              <>
                <AlertCircle className="h-3 w-3" />
                <span>FEE BALANCE: ${latestInvoice?.balance.toFixed(2)}</span>
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}