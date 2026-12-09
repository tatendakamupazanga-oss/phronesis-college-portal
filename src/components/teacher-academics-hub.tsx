'use client';

import { useState } from 'react';
import { ClassMarksheet } from './class-marksheet';
import { PenLine, X, BookOpen, Users } from 'lucide-react';

interface AllocationSummary {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  classId: string;
  className: string;
  assessedCount: number;
  totalStudents: number;
  averageScore: number;
  passRate: number;
}

interface FormStudentSummary {
  id: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  overallAverage: number | null;
}

export function TeacherAcademicsHub({
  isAdmin,
  activeTermLabel,
  allocations,
  formClassOverview,
  classes,
  subjects,
  exams,
  students,
}: {
  isAdmin: boolean;
  activeTermLabel: string;
  allocations: AllocationSummary[];
  formClassOverview: {
    className: string;
    students: FormStudentSummary[];
  } | null;
  classes: { id: string; name: string; formLevel: number }[];
  subjects: { id: string; name: string; code: string }[];
  exams: { id: string; termId: string; label: string }[];
  students: any[];
}) {
  const [showMarkEntry, setShowMarkEntry] = useState(false);

  return (
    <div className="space-y-6">
      {/* Action Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-widest text-blue-800 block">
            {activeTermLabel}
          </span>
          <h1 className="text-xl font-bold text-[#0f1e36]">
            {isAdmin ? 'Institutional Assessment & Marks Portal' : 'My Assigned Subjects & Class Performance'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {showMarkEntry
              ? 'Enter scores (/100) directly in the alphabetical spreadsheet or import a CSV file.'
              : 'Review your assigned subject pass rates or click "Enter Marks" to record coursework and exam scores.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowMarkEntry((prev) => !prev)}
          className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs shadow-xs transition cursor-pointer self-start sm:self-auto ${
            showMarkEntry
              ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
              : 'bg-[#0f1e36] hover:bg-[#1a335c] text-white'
          }`}
        >
          {showMarkEntry ? (
            <>
              <X className="h-4 w-4" />
              <span>Close Mark Entry</span>
            </>
          ) : (
            <>
              <PenLine className="h-4 w-4" />
              <span>Enter Marks</span>
            </>
          )}
        </button>
      </div>

      {/* HIDDEN UNTIL TEACHER/ADMIN CLICKS "ENTER MARKS" */}
   {showMarkEntry ? (
        <ClassMarksheet
          classes={classes}
          subjects={subjects}
          exams={exams}
          students={students}
          allocations={allocations}
        />
      ) : (
        <>
          {/* Assigned Subjects & Classes Summary Cards */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <BookOpen className="h-5 w-5 text-[#0f1e36]" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#0f1e36]">
                {isAdmin ? 'All Active Subject & Class Streams' : 'My Teaching Allocations (Active Term)'}
              </h2>
            </div>

            {allocations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No teaching subjects or classes have been assigned to your profile yet. Ask the Administrator to allocate your subjects and classes.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                {allocations.map((alloc) => (
                  <div
                    key={alloc.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-[#0f1e36]">{alloc.subjectName}</span>
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-900 font-bold text-[10px]">
                        {alloc.className}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 font-mono text-center">
                      <div>
                        <span className="block text-[9px] text-slate-400 uppercase font-sans">Avg</span>
                        <span className="font-black text-[#0f1e36]">{alloc.averageScore}%</span>
                      </div>
                      <div>
                        <span className="block text-[9px] text-slate-400 uppercase font-sans">Pass Rate</span>
                        <span className="font-black text-emerald-700">{alloc.passRate}%</span>
                      </div>
                      <div>
                        <span className="block text-[9px] text-slate-400 uppercase font-sans">Graded</span>
                        <span className="font-bold text-slate-700">
                          {alloc.assessedCount}/{alloc.totalStudents}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Form Teacher Overall Term Averages (Overall % Only — No Subject Breakdown from Other Teachers) */}
          {formClassOverview && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-5 w-5 text-emerald-700" />
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-wider text-[#0f1e36]">
                      Form Class Overall Term Averages — {formClassOverview.className}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Overall term average percentages for your designated form class
                    </p>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                      <th className="p-3.5 w-10">#</th>
                      <th className="p-3.5">Student ID</th>
                      <th className="p-3.5">Student Name (A–Z)</th>
                      <th className="p-3.5 text-center">Overall Term Percentage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {formClassOverview.students.map((st, idx) => (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="p-3.5 font-mono text-slate-400">{idx + 1}</td>
                        <td className="p-3.5 font-mono font-bold text-blue-800 uppercase">
                          {st.studentNumber}
                        </td>
                        <td className="p-3.5 font-bold text-slate-900">
                          {st.lastName}, {st.firstName}
                        </td>
                        <td className="p-3.5 text-center font-mono font-black text-[#0f1e36]">
                          {st.overallAverage !== null ? `${Math.round(st.overallAverage)}%` : 'Pending'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}