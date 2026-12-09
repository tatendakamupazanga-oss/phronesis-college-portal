'use client';

import { useState, useMemo } from 'react';
import { saveDailyRegisterAction } from '@/app/portal/students/actions';
import { AttendanceStatus } from '@prisma/client';
import {
  CalendarCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  Users,
} from 'lucide-react';

export interface RegisterStudentItem {
  id: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  gender: string;
  dateOfBirth: string;
  guardianName: string | null;
  guardianPhone: string | null;
  address: string | null;
  overallTermPercentage: number | null;
  termPresentDays: number;
  termTotalDays: number;
  attendanceByDate: Record<string, AttendanceStatus>;
}

export function DailyRegisterSheet({
  schoolClassId,
  className,
  termId,
  termLabel,
  isTermClosed,
  todayStr,
  students,
}: {
  schoolClassId: string;
  className: string;
  termId: string;
  termLabel: string;
  isTermClosed: boolean;
  todayStr: string;
  students: RegisterStudentItem[];
}) {
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Strictly alphabetical by Surname, then First Name
  const sortedStudents = useMemo(() => {
    return [...students].sort((a, b) => {
      const lastCmp = a.lastName.localeCompare(b.lastName, undefined, { sensitivity: 'base' });
      if (lastCmp !== 0) return lastCmp;
      return a.firstName.localeCompare(b.firstName, undefined, { sensitivity: 'base' });
    });
  }, [students]);

  // Track edits per date; default to existing record for selectedDate or PRESENT
  const [draftStatuses, setDraftStatuses] = useState<Record<string, Record<string, AttendanceStatus>>>({});

  function getStudentStatus(st: RegisterStudentItem): AttendanceStatus {
    return (
      draftStatuses[selectedDate]?.[st.id] ||
      st.attendanceByDate[selectedDate] ||
      AttendanceStatus.PRESENT
    );
  }

  function setStudentStatus(studentId: string, status: AttendanceStatus) {
    setDraftStatuses((prev) => ({
      ...prev,
      [selectedDate]: {
        ...(prev[selectedDate] || {}),
        [studentId]: status,
      },
    }));
  }

  function markAllPresent() {
    const next: Record<string, AttendanceStatus> = {};
    for (const st of sortedStudents) {
      next[st.id] = AttendanceStatus.PRESENT;
    }
    setDraftStatuses((prev) => ({ ...prev, [selectedDate]: next }));
  }

  const boysCount = sortedStudents.filter((s) => s.gender?.toUpperCase() === 'MALE').length;
  const girlsCount = sortedStudents.filter((s) => s.gender?.toUpperCase() === 'FEMALE').length;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const entries = sortedStudents.map((st) => ({
      studentId: st.id,
      status: getStudentStatus(st),
    }));

    const res = await saveDailyRegisterAction({
      schoolClassId,
      termId,
      dateStr: selectedDate,
      entries,
    });

    setSaving(false);

    if (res.error) {
      setFeedback({ type: 'error', message: res.error });
    } else {
      setFeedback({
        type: 'success',
        message: `Daily register saved for ${res.count} students on ${selectedDate}.`,
      });
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-5 p-6 text-xs"
    >
      {/* Register Header & Sex Headcount */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <CalendarCheck className="h-5 w-5 text-[#0f1e36]" />
            <h2 className="text-base font-bold text-[#0f1e36]">
              Form Class Register &amp; Daily Attendance — {className}
            </h2>
          </div>
          <p className="text-slate-500">
            {termLabel} • Alphabetical roll-call, personal details, and overall form term averages
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-900 font-bold border border-blue-200">
            <Users className="h-3.5 w-3.5" />
            <span>
              Boys: {boysCount} • Girls: {girlsCount} • Total: {sortedStudents.length}
            </span>
          </span>
        </div>
      </div>

      {/* Date Picker & Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
              Register Date
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setFeedback(null);
              }}
              className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-mono font-bold text-[#0f1e36]"
            />
          </div>

          {!isTermClosed && sortedStudents.length > 0 && (
            <button
              type="button"
              onClick={markAllPresent}
              className="mt-4 px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] cursor-pointer"
            >
              Mark All Present
            </button>
          )}
        </div>

        {!isTermClosed && sortedStudents.length > 0 && (
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0f1e36] hover:bg-[#1a335c] text-white font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>Save Daily Register</span>
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="font-semibold">{feedback.message}</span>
        </div>
      )}

      {/* Alphabetical Register Table */}
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-[#0f1e36] text-white font-bold uppercase text-[10px] tracking-wider">
              <th className="p-3 w-8">#</th>
              <th className="p-3">Student Name (A–Z) &amp; ID</th>
              <th className="p-3 text-center">Sex</th>
              <th className="p-3">Date of Birth</th>
              <th className="p-3">Guardian &amp; Address</th>
              <th className="p-3 text-center bg-blue-900/60">Daily Roll-Call ({selectedDate})</th>
              <th className="p-3 text-center">Term Attendance</th>
              <th className="p-3 text-center">Form Overall %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {sortedStudents.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-slate-400">
                  No students enrolled in {className} yet.
                </td>
              </tr>
            ) : (
              sortedStudents.map((st, idx) => {
                const currentStatus = getStudentStatus(st);
                const attPct =
                  st.termTotalDays > 0
                    ? Math.round((st.termPresentDays / st.termTotalDays) * 100)
                    : 100;

                return (
                  <tr key={st.id} className="hover:bg-slate-50/70 align-top">
                    <td className="p-3 font-mono text-slate-400">{idx + 1}</td>
                    <td className="p-3">
                      <span className="font-bold text-slate-900 block">
                        {st.lastName}, {st.firstName}
                      </span>
                      <span className="font-mono text-[10px] text-blue-800 uppercase">
                        {st.studentNumber}
                      </span>
                    </td>
                    <td className="p-3 text-center font-bold text-slate-700">
                      {st.gender?.toUpperCase() === 'FEMALE' ? 'F' : 'M'}
                    </td>
                    <td className="p-3 font-mono text-[11px] text-slate-600">{st.dateOfBirth}</td>
                    <td className="p-3 text-[11px]">
                      <span className="font-semibold text-slate-800 block">
                        {st.guardianName || '—'} {st.guardianPhone ? `(${st.guardianPhone})` : ''}
                      </span>
                      <span className="text-slate-500 block max-w-[200px] truncate">
                        {st.address || 'No address recorded'}
                      </span>
                    </td>
                    <td className="p-3 text-center bg-blue-50/30">
                      <select
                        disabled={isTermClosed}
                        value={currentStatus}
                        onChange={(e) =>
                          setStudentStatus(st.id, e.target.value as AttendanceStatus)
                        }
                        className={`px-2.5 py-1.5 rounded-lg border font-bold text-[11px] ${
                          currentStatus === 'PRESENT'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                            : currentStatus === 'ABSENT'
                            ? 'bg-rose-50 border-rose-300 text-rose-800'
                            : currentStatus === 'LATE'
                            ? 'bg-amber-50 border-amber-300 text-amber-800'
                            : 'bg-slate-100 border-slate-300 text-slate-700'
                        }`}
                      >
                        <option value={AttendanceStatus.PRESENT}>Present</option>
                        <option value={AttendanceStatus.ABSENT}>Absent</option>
                        <option value={AttendanceStatus.LATE}>Late</option>
                        <option value={AttendanceStatus.EXCUSED}>Excused</option>
                      </select>
                    </td>
                    <td className="p-3 text-center font-mono font-bold text-slate-800">
                      {st.termPresentDays}/{st.termTotalDays} days
                      <span className="block text-[10px] text-slate-500">({attPct}%)</span>
                    </td>
                    <td className="p-3 text-center font-mono font-black text-[#0f1e36]">
                      {st.overallTermPercentage !== null
                        ? `${Math.round(st.overallTermPercentage)}%`
                        : '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </form>
  );
}