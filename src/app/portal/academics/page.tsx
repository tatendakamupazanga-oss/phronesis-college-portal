import { connection } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Role, StudentStatus } from '@prisma/client';
import { TeacherAcademicsHub } from '@/components/teacher-academics-hub';
import { Award, FileText, BookOpen } from 'lucide-react';
import Link from 'next/link';

export const instant = false;

function calculatePhronesisGrade(percentage: number): string {
  const score = Math.round(percentage);
  if (score >= 80) return 'A';
  if (score >= 70) return 'B';
  if (score >= 60) return 'C';
  if (score >= 50) return 'D';
  if (score >= 45) return 'E';
  return 'U';
}

export default async function AcademicsPage() {
  await connection();
  const session = await getSession();

  if (!session) {
    redirect('/login');
  }

  const isAdmin = session.role === Role.ADMIN;
  const isTeacher = session.role === Role.TEACHER;
  const isStudent = session.role === Role.STUDENT;

  // 1. STUDENT VIEW: Strictly own results grouped by Term + Download Report Card link
  if (isStudent) {
    if (!session.studentId) {
      redirect('/portal');
    }

    const student = await prisma.student.findUnique({
      where: { id: session.studentId },
      include: {
        examMarks: {
          include: {
            subject: true,
            exam: {
              include: {
                term: {
                  include: { academicYear: true },
                },
              },
            },
          },
          orderBy: [{ exam: { term: { termNumber: 'asc' } } }, { subject: { name: 'asc' } }],
        },
      },
    });

    if (!student) {
      redirect('/portal');
    }

    const marksByTerm = student.examMarks.reduce<
      Record<
        string,
        {
          termId: string;
          termLabel: string;
          examTitle: string;
          marks: typeof student.examMarks;
        }
      >
    >((acc, m) => {
      const term = m.exam.term;
      const key = term.id;
      if (!acc[key]) {
        acc[key] = {
          termId: term.id,
          termLabel: `Academic Year ${term.academicYear.year} • Term ${term.termNumber}`,
          examTitle: m.exam.title,
          marks: [],
        };
      }
      acc[key].marks.push(m);
      return acc;
    }, {});

    const termGroups = Object.values(marksByTerm);

    return (
      <div className="space-y-6 font-sans">
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center gap-2">
            <Award className="h-6 w-6 text-[#0f1e36]" />
            <h1 className="text-xl font-bold text-[#0f1e36]">My Academic Results &amp; Term Reports</h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Official coursework, examination, and overall term results grouped by academic term
          </p>
        </div>

        {termGroups.length === 0 ? (
          <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center space-y-2">
            <BookOpen className="h-8 w-8 text-slate-400 mx-auto" />
            <p className="text-sm font-bold text-[#0f1e36]">No Examination Results Recorded Yet</p>
            <p className="text-xs text-slate-500">
              Your coursework and examination marks will appear here once entered by your teachers.
            </p>
          </div>
        ) : (
          termGroups.map((group) => {
            const avg = Math.round(
              group.marks.reduce((sum, m) => sum + m.percentage, 0) / group.marks.length
            );
            const overallGrade = calculatePhronesisGrade(avg);

            return (
              <div
                key={group.termId}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                <div className="bg-[#0f1e36] text-white p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-300 block">
                      {group.termLabel}
                    </span>
                    <h2 className="text-base font-serif font-bold">{group.examTitle}</h2>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right font-mono text-xs">
                      <span className="text-slate-300 block text-[10px]">TERM AVERAGE</span>
                      <span className="font-black text-sm">
                        {avg}% (Grade {overallGrade})
                      </span>
                    </div>

                    <Link
                      href={`/portal/students/${student.id}/report-card?termId=${group.termId}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#0f1e36] hover:bg-slate-100 font-bold text-xs transition shadow-xs"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Download Report Card</span>
                    </Link>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                        <th className="p-3.5">Subject</th>
                        <th className="p-3.5 text-center">Coursework (20%)</th>
                        <th className="p-3.5 text-center">Exam (80%)</th>
                        <th className="p-3.5 text-center">Overall Mark</th>
                        <th className="p-3.5 text-center">Grade</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {group.marks.map((m) => {
                        const grade = calculatePhronesisGrade(m.percentage);
                        return (
                          <tr key={m.id} className="hover:bg-slate-50/70">
                            <td className="p-3.5 font-bold text-slate-900">{m.subject.name}</td>
                            <td className="p-3.5 text-center font-mono text-slate-700">
                              {m.courseworkMark.toFixed(1)}%
                            </td>
                            <td className="p-3.5 text-center font-mono text-slate-700">
                              {m.examMark.toFixed(1)}%
                            </td>
                            <td className="p-3.5 text-center font-mono font-black text-[#0f1e36]">
                              {Math.round(m.mark)}%
                            </td>
                            <td className="p-3.5 text-center font-mono font-black text-sm">
                              {grade}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}
      </div>
    );
  }

  // 2. TEACHER & ADMIN VIEW: Scoped strictly to Admin-assigned subjects/classes for Teachers
  const activeTerm = await prisma.term.findFirst({
    where: { isCurrent: true },
    include: { academicYear: true },
    orderBy: [{ academicYear: { year: 'desc' } }, { termNumber: 'desc' }],
  });

  const staffProfile =
    isTeacher && session.staffId
      ? await prisma.staff.findUnique({
          where: { id: session.staffId },
          include: {
            formClasses: { orderBy: { name: 'asc' } },
            teachingClasses: {
              include: { subject: true, schoolClass: true },
            },
          },
        })
      : null;

  const allowedClassIds = isAdmin
    ? undefined
    : Array.from(new Set(staffProfile?.teachingClasses.map((tc) => tc.schoolClassId) || []));

  const allowedSubjectIds = isAdmin
    ? undefined
    : Array.from(new Set(staffProfile?.teachingClasses.map((tc) => tc.subjectId) || []));

  const formClass = staffProfile?.formClasses[0] || null;
  const studentFetchClassIds = isAdmin
    ? undefined
    : Array.from(
        new Set([...(allowedClassIds || []), ...(formClass ? [formClass.id] : [])])
      );

  const [exams, classes, subjects, students] = await prisma.$transaction([
    prisma.exam.findMany({
      select: {
        id: true,
        title: true,
        termId: true,
        term: {
          select: {
            isCurrent: true,
            termNumber: true,
            academicYear: { select: { year: true } },
          },
        },
      },
      orderBy: [{ term: { isCurrent: 'desc' } }, { term: { academicYear: { year: 'desc' } } }, { term: { termNumber: 'desc' } }],
    }),
    prisma.schoolClass.findMany({
      where: isAdmin ? undefined : { id: { in: allowedClassIds || [] } },
      select: { id: true, name: true, formLevel: true },
      orderBy: [{ formLevel: 'asc' }, { name: 'asc' }],
    }),
    prisma.subject.findMany({
      where: isAdmin ? undefined : { id: { in: allowedSubjectIds || [] } },
      select: { id: true, name: true, code: true },
      orderBy: { name: 'asc' },
    }),
    prisma.student.findMany({
      where: {
        status: StudentStatus.ENROLLED,
        ...(isAdmin ? {} : { enrolments: { some: { schoolClassId: { in: studentFetchClassIds || [] } } } }),
      },
      select: {
        id: true,
        studentNumber: true,
        firstName: true,
        lastName: true,
        enrolments: {
          select: { schoolClassId: true },
          orderBy: { academicYear: 'desc' },
          take: 1,
        },
        examMarks: {
          select: {
            examId: true,
            subjectId: true,
            courseworkMark: true,
            examMark: true,
            mark: true,
            percentage: true,
            gradeLetter: true,
            exam: { select: { termId: true } },
            entries: {
              select: {
                id: true,
                category: true,
                title: true,
                score: true,
              },
              orderBy: { createdAt: 'asc' },
            },
          },
        },
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    }),
  ]);

  const activeExam = exams.find((e) => e.term.isCurrent) || exams[0];

  // Build allocation pass-rate summaries
  const allocationPairs = isAdmin
    ? classes.flatMap((c) =>
        subjects.map((s) => ({
          id: `${c.id}_${s.id}`,
          classId: c.id,
          className: c.name,
          subjectId: s.id,
          subjectName: s.name,
          subjectCode: s.code,
        }))
      )
    : (staffProfile?.teachingClasses || []).map((tc) => ({
        id: tc.id,
        classId: tc.schoolClassId,
        className: tc.schoolClass.name,
        subjectId: tc.subjectId,
        subjectName: tc.subject.name,
        subjectCode: tc.subject.code,
      }));

  const allocations = allocationPairs.map((pair) => {
    const classStudents = students.filter((st) => st.enrolments[0]?.schoolClassId === pair.classId);
    const gradedMarks = activeExam
      ? classStudents
          .map((st) =>
            st.examMarks.find(
              (m) => m.examId === activeExam.id && m.subjectId === pair.subjectId && m.entries.length > 0
            )
          )
          .filter((m): m is NonNullable<typeof m> => Boolean(m))
      : [];

    const assessedCount = gradedMarks.length;
    const averageScore =
      assessedCount > 0
        ? Number((gradedMarks.reduce((sum, m) => sum + m.mark, 0) / assessedCount).toFixed(1))
        : 0;
    const passCount = gradedMarks.filter((m) => Math.round(m.mark) >= 50).length;
    const passRate = assessedCount > 0 ? Number(((passCount / assessedCount) * 100).toFixed(1)) : 0;

    return {
      ...pair,
      assessedCount,
      totalStudents: classStudents.length,
      averageScore,
      passRate,
    };
  });

  // Form Teacher overall percentage overview (no subject-level leakage from other teachers)
  const formClassOverview = formClass
    ? {
        className: formClass.name,
        students: students
          .filter((st) => st.enrolments[0]?.schoolClassId === formClass.id)
          .map((st) => {
            const termMarks = activeTerm
              ? st.examMarks.filter((m) => m.exam.termId === activeTerm.id && m.entries.length > 0)
              : st.examMarks.filter((m) => m.entries.length > 0);
            const overallAverage =
              termMarks.length > 0
                ? termMarks.reduce((sum, m) => sum + m.percentage, 0) / termMarks.length
                : null;
            return {
              id: st.id,
              studentNumber: st.studentNumber,
              firstName: st.firstName,
              lastName: st.lastName,
              overallAverage,
            };
          }),
      }
    : null;

  // Format students for ClassMarksheet (strictly filtering examMarks to allowedSubjectIds for teachers)
  const formattedStudents = students.map((st) => {
    const marksByExamAndSubject: Record<string, any> = {};

    for (const m of st.examMarks) {
      if (!isAdmin && allowedSubjectIds && !allowedSubjectIds.includes(m.subjectId)) {
        continue;
      }
      marksByExamAndSubject[`${m.examId}_${m.subjectId}`] = {
        courseworkMark: m.courseworkMark,
        examMark: m.examMark,
        mark: m.mark,
        gradeLetter: m.gradeLetter,
        entries: m.entries,
      };
    }

    return {
      id: st.id,
      studentNumber: st.studentNumber,
      firstName: st.firstName,
      lastName: st.lastName,
      classId: st.enrolments[0]?.schoolClassId || '',
      marksByExamAndSubject,
    };
  });

  const activeTermLabel = activeTerm
    ? `Academic Year ${activeTerm.academicYear.year} • Term ${activeTerm.termNumber}`
    : 'Academic Session 2026 • Term 1';

  return (
    <TeacherAcademicsHub
      isAdmin={isAdmin}
      activeTermLabel={activeTermLabel}
      allocations={allocations}
      formClassOverview={formClassOverview}
      classes={classes}
      subjects={subjects}
      exams={exams.map((e) => ({
        id: e.id,
        termId: e.termId,
        label: `Term ${e.term.termNumber} (${e.term.academicYear.year}) — ${e.title}`,
      }))}
      students={formattedStudents}
    />
  );
}