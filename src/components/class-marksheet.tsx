'use client';

import { useState, useMemo, useRef } from 'react';
import { saveBatchAssessmentAction, deleteAssessmentEntryAction } from '@/app/portal/academics/actions';
import { AssessmentCategory } from '@prisma/client';
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  Trash2,
  Upload,
  Download,
  BarChart3,
  ClipboardPaste,
  Sparkles,
} from 'lucide-react';

interface ClassOption {
  id: string;
  name: string;
  formLevel: number;
}

interface SubjectOption {
  id: string;
  name: string;
  code: string;
}

interface ExamOption {
  id: string;
  termId: string;
  label: string;
}

interface EntryItem {
  id: string;
  category: AssessmentCategory;
  title: string;
  score: number;
}

interface StudentRow {
  id: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  classId: string;
  marksByExamAndSubject: Record<
    string,
    {
      courseworkMark: number;
      examMark: number;
      mark: number;
      gradeLetter: string | null;
      entries: EntryItem[];
    }
  >;
}

export interface AllocationOption {
  id: string;
  classId: string;
  className: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
}

function getGradeBadge(pct: number) {
  const s = Math.round(pct);
  if (s >= 80) return { letter: 'A', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' };
  if (s >= 70) return { letter: 'B', cls: 'bg-blue-100 text-blue-800 border-blue-300' };
  if (s >= 60) return { letter: 'C', cls: 'bg-slate-100 text-slate-800 border-slate-300' };
  if (s >= 50) return { letter: 'D', cls: 'bg-amber-100 text-amber-800 border-amber-300' };
  if (s >= 45) return { letter: 'E', cls: 'bg-orange-100 text-orange-800 border-orange-300' };
  return { letter: 'U', cls: 'bg-rose-100 text-rose-800 border-rose-300' };
}

export function ClassMarksheet({
  classes,
  subjects,
  exams,
  students,
  allocations,
}: {
  classes: ClassOption[];
  subjects: SubjectOption[];
  exams: ExamOption[];
  students: StudentRow[];
  allocations?: AllocationOption[];
}) {
  // Build unified Class + Subject pairs so Class and Subject stay strictly coupled
  const pairedAllocations = useMemo<AllocationOption[]>(() => {
    if (allocations && allocations.length > 0) return allocations;
    return classes.flatMap((c) =>
      subjects.map((s) => ({
        id: `${c.id}_${s.id}`,
        classId: c.id,
        className: c.name,
        subjectId: s.id,
        subjectName: s.name,
        subjectCode: s.code,
      }))
    );
  }, [allocations, classes, subjects]);

  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id || '');
  const [selectedAllocationId, setSelectedAllocationId] = useState(pairedAllocations[0]?.id || '');

  const activeAllocation =
    pairedAllocations.find((a) => a.id === selectedAllocationId) || pairedAllocations[0];

  const selectedClassId = activeAllocation?.classId || '';
  const selectedSubjectId = activeAllocation?.subjectId || '';

  const [category, setCategory] = useState<AssessmentCategory>(AssessmentCategory.ASSIGNMENT);
  const [assessmentTitle, setAssessmentTitle] = useState('Assignment 1');

  // Keep raw string state so Backspace clears freely without snapping back to 100
  const [maxScoreStr, setMaxScoreStr] = useState<string>('100');
  const maxScore = Math.max(1, Number(maxScoreStr) || 100);

  const [inputScores, setInputScores] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rowInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Strictly alphabetical by Surname, then First Name
  const alphabeticalStudents = useMemo(() => {
    return students
      .filter((s) => s.classId === selectedClassId)
      .sort((a, b) => {
        const lastCmp = a.lastName.localeCompare(b.lastName, undefined, { sensitivity: 'base' });
        if (lastCmp !== 0) return lastCmp;
        return a.firstName.localeCompare(b.firstName, undefined, { sensitivity: 'base' });
      });
  }, [students, selectedClassId]);

  const recordKey = `${selectedExamId}_${selectedSubjectId}`;

  function computeProjectedStudent(st: StudentRow) {
    const existing = st.marksByExamAndSubject[recordKey];
    const entries = existing?.entries || [];
    const draftRaw = inputScores[st.id];
    const hasDraft = draftRaw !== undefined && draftRaw !== '' && !isNaN(Number(draftRaw));
    const draftPct = hasDraft ? (Number(draftRaw) / maxScore) * 100 : null;

    const avgWithDraft = (cat: AssessmentCategory) => {
      const catScores = entries.filter((e) => e.category === cat).map((e) => e.score);
      if (category === cat && draftPct !== null) {
        catScores.push(draftPct);
      }
      if (catScores.length === 0) return 0;
      return catScores.reduce((sum, v) => sum + v, 0) / catScores.length;
    };

    const cw =
      avgWithDraft(AssessmentCategory.ASSIGNMENT) * 0.05 +
      avgWithDraft(AssessmentCategory.IN_CLASS) * 0.05 +
      avgWithDraft(AssessmentCategory.PROGRESS_CHECK) * 0.1;
    const ex = avgWithDraft(AssessmentCategory.END_OF_TERM) * 0.8;
    const total = Number((cw + ex).toFixed(1));
    const hasAnyData = entries.length > 0 || hasDraft;

    return {
      existing,
      hasAnyData,
      draftPct: draftPct !== null ? Number(draftPct.toFixed(1)) : null,
      courseworkMark: Number(cw.toFixed(1)),
      examMark: Number(ex.toFixed(1)),
      overallMark: total,
    };
  }

  const liveAnalytics = useMemo(() => {
    const projected = alphabeticalStudents.map((st) => computeProjectedStudent(st));
    const active = projected.filter((p) => p.hasAnyData);

    const dist = { A: 0, B: 0, C: 0, D: 0, E: 0, U: 0 };
    for (const p of active) {
      const letter = getGradeBadge(p.overallMark).letter as keyof typeof dist;
      dist[letter]++;
    }

    if (active.length === 0) {
      return {
        gradedCount: 0,
        totalStudents: alphabeticalStudents.length,
        average: 0,
        passCount: 0,
        passRate: 0,
        dist,
      };
    }

    const avg = Number(
      (active.reduce((sum, p) => sum + p.overallMark, 0) / active.length).toFixed(1)
    );
    const passCount = active.filter((p) => Math.round(p.overallMark) >= 50).length;
    const passRate = Number(((passCount / active.length) * 100).toFixed(1));

    return {
      gradedCount: active.length,
      totalStudents: alphabeticalStudents.length,
      average: avg,
      passCount,
      passRate,
      dist,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alphabeticalStudents, recordKey, inputScores, category, maxScore]);

  function handleCategorySelect(newCat: AssessmentCategory) {
    setCategory(newCat);
    const defaults: Record<AssessmentCategory, string> = {
      ASSIGNMENT: 'Assignment 1',
      IN_CLASS: 'In-Class Exercise 1',
      PROGRESS_CHECK: 'Progress Check 1',
      END_OF_TERM: 'End of Term Exam',
    };
    setAssessmentTitle(defaults[newCat]);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>, rowIndex: number) {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      rowInputRefs.current[rowIndex + 1]?.focus();
      rowInputRefs.current[rowIndex + 1]?.select();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      rowInputRefs.current[rowIndex - 1]?.focus();
      rowInputRefs.current[rowIndex - 1]?.select();
    }
  }

  function handlePasteColumn(e: React.ClipboardEvent<HTMLInputElement>, startRowIndex: number) {
    const rawClipboard = e.clipboardData.getData('text');
    const lines = rawClipboard
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l !== '');

    if (lines.length <= 1) return;

    e.preventDefault();
    const updated = { ...inputScores };
    let filled = 0;

    lines.forEach((val, offset) => {
      const targetStudent = alphabeticalStudents[startRowIndex + offset];
      if (!targetStudent) return;
      const cols = val.split('\t');
      const candidate = cols[cols.length - 1].replace('%', '').trim();
      if (!isNaN(Number(candidate))) {
        updated[targetStudent.id] = candidate;
        filled++;
      }
    });

    setInputScores(updated);
    setFeedback({
      type: 'success',
      message: `Pasted ${filled} score(s) from clipboard starting at row ${startRowIndex + 1}.`,
    });
  }

  function handleDownloadCsvTemplate() {
    const header = `studentNumber,studentName,rawScore_out_of_${maxScore}`;
    const rows = alphabeticalStudents.map(
      (st) => `${st.studentNumber},"${st.lastName}, ${st.firstName}",`
    );
    const csvContent = [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeAllocation?.className || 'Class'}_${activeAllocation?.subjectCode || 'SUB'}_out_of_${maxScore}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setFeedback(null);
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const newScores: Record<string, string> = { ...inputScores };
    let matchedCount = 0;

    for (const line of lines) {
      if (line.toLowerCase().startsWith('studentnumber')) continue;
      const parts = line.split(',').map((p) => p.replace(/^"|"$/g, '').trim());
      const rawStudentNo = parts[0]?.toLowerCase();
      const rawVal = parts.length >= 3 ? parts[parts.length - 1] : parts[1];

      if (!rawStudentNo || rawVal === undefined || rawVal === '') continue;
      const numeric = Number(rawVal);
      if (isNaN(numeric) || numeric < 0 || numeric > maxScore) continue;

      const matched = alphabeticalStudents.find(
        (st) => st.studentNumber.toLowerCase() === rawStudentNo
      );
      if (matched) {
        newScores[matched.id] = String(numeric);
        matchedCount++;
      }
    }

    setInputScores(newScores);
    if (fileInputRef.current) fileInputRef.current.value = '';

    setFeedback(
      matchedCount > 0
        ? {
            type: 'success',
            message: `Imported ${matchedCount} score(s) (out of ${maxScore}). Review and click Save.`,
          }
        : {
            type: 'error',
            message: `No matching student IDs with valid scores (0–${maxScore}) found in CSV.`,
          }
    );
  }

  async function handleSaveBatch(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    const payload = alphabeticalStudents.map((st) => ({
      studentId: st.id,
      rawScore: inputScores[st.id] ?? '',
    }));

    const res = await saveBatchAssessmentAction({
      examId: selectedExamId,
      subjectId: selectedSubjectId,
      category,
      title: assessmentTitle,
      maxScore,
      scores: payload,
    });

    setSaving(false);

    if (res.error) {
      setFeedback({ type: 'error', message: res.error });
    } else {
      setInputScores({});
      setFeedback({
        type: 'success',
        message: `Saved "${assessmentTitle}" (/${maxScore}) for ${res.count} student(s) and updated weighted averages.`,
      });
    }
  }

  async function handleDeleteEntry(entryId: string) {
    setDeletingId(entryId);
    await deleteAssessmentEntryAction(entryId);
    setDeletingId(null);
  }

  const categoryPills = [
    { value: AssessmentCategory.ASSIGNMENT, label: 'Assignments', weight: '5%' },
    { value: AssessmentCategory.IN_CLASS, label: 'In-Class', weight: '5%' },
    { value: AssessmentCategory.PROGRESS_CHECK, label: 'Progress Check', weight: '10%' },
    { value: AssessmentCategory.END_OF_TERM, label: 'End of Term Exam', weight: '80%' },
  ];

  const enteredCount = Object.values(inputScores).filter((v) => v !== '').length;

  return (
    <div className="space-y-5">
      {/* 1. Live Subject Performance & Grade Distribution Strip */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <span className="block text-[10px] font-bold uppercase text-slate-400">
              Live Subject Average
            </span>
            <span className="text-2xl font-black font-mono text-[#0f1e36]">
              {liveAnalytics.average}%
            </span>
          </div>

          <div className="h-8 w-px bg-slate-200 hidden sm:block" />

          <div>
            <span className="block text-[10px] font-bold uppercase text-slate-400">
              Pass Rate (≥ 50%)
            </span>
            <div className="flex items-baseline gap-2">
              <span
                className={`text-2xl font-black font-mono ${
                  liveAnalytics.gradedCount === 0
                    ? 'text-slate-400'
                    : liveAnalytics.passRate >= 50
                    ? 'text-emerald-700'
                    : 'text-rose-700'
                }`}
              >
                {liveAnalytics.passRate}%
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                ({liveAnalytics.passCount}/{liveAnalytics.gradedCount} passed)
              </span>
            </div>
          </div>

          <div className="h-8 w-px bg-slate-200 hidden sm:block" />

          <div>
            <span className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Grade Spread
            </span>
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold">
              {(['A', 'B', 'C', 'D', 'E', 'U'] as const).map((g) => (
                <span
                  key={g}
                  className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700"
                >
                  {g}:{liveAnalytics.dist[g]}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
          <BarChart3 className="h-4 w-4 text-blue-700" />
          <span>
            Graded: <strong className="text-[#0f1e36]">{liveAnalytics.gradedCount}</strong> /{' '}
            {liveAnalytics.totalStudents} students
          </span>
        </div>
      </div>

      {/* 2. Unified Class + Subject Allocation Pills & Term Selector */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3 text-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">
              Class &amp; Subject:
            </span>
            {pairedAllocations.length === 0 ? (
              <span className="text-slate-500 italic">
                No teaching allocations assigned yet. Ask Admin to assign your classes &amp; subjects.
              </span>
            ) : (
              pairedAllocations.map((alloc) => {
                const isSelected = alloc.id === activeAllocation?.id;
                return (
                  <button
                    key={alloc.id}
                    type="button"
                    onClick={() => {
                      setSelectedAllocationId(alloc.id);
                      setInputScores({});
                      setFeedback(null);
                    }}
                    className={`px-3.5 py-2 rounded-xl font-bold transition cursor-pointer flex items-center gap-2 border ${
                      isSelected
                        ? 'bg-[#0f1e36] text-white border-[#0f1e36] shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{alloc.className}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                        isSelected
                          ? 'bg-blue-500 text-white'
                          : 'bg-blue-100 text-blue-900'
                      }`}
                    >
                      {alloc.subjectName} ({alloc.subjectCode})
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10px] font-bold uppercase text-slate-400">Term:</span>
            <select
              value={selectedExamId}
              onChange={(e) => {
                setSelectedExamId(e.target.value);
                setInputScores({});
              }}
              className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white font-bold text-[#0f1e36]"
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 3. Active Assessment Configuration + Fast Interactive Spreadsheet */}
      <form
        onSubmit={handleSaveBatch}
        className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden text-xs"
      >
        <div className="p-5 bg-slate-50 border-b border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {categoryPills.map((pill) => (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => handleCategorySelect(pill.value)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                    category === pill.value
                      ? 'bg-[#0f1e36] text-white shadow-xs'
                      : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                      category === pill.value ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {pill.weight}
                  </span>
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 bg-white px-3 py-1.5 rounded-lg border border-slate-200">
              <ClipboardPaste className="h-3.5 w-3.5 text-blue-700" />
              <span>Tip: Paste an Excel column (Ctrl+V) or press Enter to advance rows</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Active Assessment Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Assignment 2, Progress Check 1"
                value={assessmentTitle}
                onChange={(e) => setAssessmentTitle(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-bold text-[#0f1e36]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-600 mb-1">
                Out Of (Max)
              </label>
              <div className="relative">
                <span className="absolute left-2.5 top-2 font-mono font-bold text-slate-400">/</span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  step="any"
                  required
                  value={maxScoreStr}
                  onChange={(e) => setMaxScoreStr(e.target.value)}
                  onBlur={() => {
                    if (!maxScoreStr || Number(maxScoreStr) <= 0) setMaxScoreStr('100');
                  }}
                  className="w-full pl-6 pr-2.5 py-2 border border-slate-300 rounded-lg bg-white font-mono font-black text-[#0f1e36] focus:ring-2 focus:ring-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="sm:col-span-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleDownloadCsvTemplate}
                disabled={alphabeticalStudents.length === 0}
                title="Download CSV template for this class"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-[11px] cursor-pointer disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>CSV Template</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={alphabeticalStudents.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-900 font-bold text-[11px] cursor-pointer disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload CSV</span>
              </button>

              <button
                type="submit"
                disabled={saving || alphabeticalStudents.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold shadow-xs transition cursor-pointer disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                <span>Save {enteredCount > 0 ? `(${enteredCount})` : 'Scores'}</span>
              </button>
            </div>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-xl border flex items-center gap-2 ${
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
        </div>

        {/* Interactive Alphabetical Spreadsheet Grid */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#0f1e36] text-white font-bold uppercase text-[10px] tracking-wider">
                <th className="p-3 w-10">#</th>
                <th className="p-3">Student (A–Z)</th>
                <th className="p-3 text-center w-44 bg-blue-900/70">
                  {assessmentTitle || 'Score'} (/{maxScore})
                </th>
                <th className="p-3">Recorded Entries (Auto-Averaged)</th>
                <th className="p-3 text-center">CW (20%)</th>
                <th className="p-3 text-center">Exam (80%)</th>
                <th className="p-3 text-center">Projected Final</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {alphabeticalStudents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    No active students enrolled in {activeAllocation?.className || 'this class'} yet.
                  </td>
                </tr>
              ) : (
                alphabeticalStudents.map((st, idx) => {
                  const proj = computeProjectedStudent(st);
                  const entries = proj.existing?.entries || [];
                  const badge = getGradeBadge(proj.overallMark);

                  return (
                    <tr
                      key={st.id}
                      className={`transition align-middle ${
                        proj.draftPct !== null ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="p-3 font-mono text-slate-400">{idx + 1}</td>
                      <td className="p-3">
                        <span className="font-bold text-slate-900 block">
                          {st.lastName}, {st.firstName}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 uppercase">
                          {st.studentNumber}
                        </span>
                      </td>

                      <td className="p-3 text-center bg-blue-50/30">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            ref={(el) => {
                              rowInputRefs.current[idx] = el;
                            }}
                            type="number"
                            step="0.5"
                            min={0}
                            max={maxScore}
                            placeholder={`0–${maxScore}`}
                            value={inputScores[st.id] ?? ''}
                            onKeyDown={(e) => handleKeyDown(e, idx)}
                            onPaste={(e) => handlePasteColumn(e, idx)}
                            onChange={(e) =>
                              setInputScores((prev) => ({ ...prev, [st.id]: e.target.value }))
                            }
                            className="w-20 px-2 py-1.5 text-center font-mono font-bold border border-slate-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-600 focus:outline-none"
                          />
                          {proj.draftPct !== null && maxScore !== 100 && (
                            <span className="text-[10px] font-mono font-bold text-blue-800 bg-blue-100 px-1.5 py-0.5 rounded">
                              {proj.draftPct}%
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="p-3">
                        {entries.length === 0 ? (
                          <span className="text-[11px] text-slate-400 italic">No entries yet</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {entries.map((entry) => (
                              <span
                                key={entry.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-700"
                              >
                                <span className="font-bold text-[#0f1e36]">
                                  {entry.category === 'ASSIGNMENT'
                                    ? 'ASN'
                                    : entry.category === 'IN_CLASS'
                                    ? 'CLS'
                                    : entry.category === 'PROGRESS_CHECK'
                                    ? 'PRG'
                                    : 'EXM'}
                                  :
                                </span>
                                <span>
                                  {entry.title} ({entry.score}%)
                                </span>
                                <button
                                  type="button"
                                  disabled={deletingId === entry.id}
                                  onClick={() => handleDeleteEntry(entry.id)}
                                  title="Delete entry"
                                  className="text-slate-400 hover:text-rose-600 ml-0.5 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="p-3 text-center font-mono text-slate-700">
                        {proj.hasAnyData ? `${proj.courseworkMark}%` : '—'}
                      </td>

                      <td className="p-3 text-center font-mono text-slate-700">
                        {proj.hasAnyData ? `${proj.examMark}%` : '—'}
                      </td>

                      <td className="p-3 text-center font-mono">
                        {proj.hasAnyData ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-black text-[#0f1e36]">
                              {Math.round(proj.overallMark)}%
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-black ${badge.cls}`}
                            >
                              {badge.letter}
                            </span>
                            {proj.draftPct !== null && (
                              <span title="Live preview">
                                <Sparkles className="h-3 w-3 text-blue-600" />
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </form>
    </div>
  );
}