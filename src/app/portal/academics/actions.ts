'use server';

import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { Role, ResultStatus, AssessmentCategory } from '@prisma/client';
import { revalidatePath } from 'next/cache';

function computeGrade(percentage: number): string {
  const score = Math.round(percentage);
  if (score >= 80) return 'A';
  if (score >= 70) return 'B';
  if (score >= 60) return 'C';
  if (score >= 50) return 'D';
  if (score >= 45) return 'E';
  return 'U';
}

async function recalculateExamMark(examMarkId: string) {
  const entries = await prisma.assessmentEntry.findMany({
    where: { examMarkId },
  });

  const avgFor = (cat: AssessmentCategory) => {
    const items = entries.filter((e) => e.category === cat);
    if (items.length === 0) return 0;
    return items.reduce((sum, item) => sum + item.score, 0) / items.length;
  };

  const assignmentAvg = avgFor(AssessmentCategory.ASSIGNMENT);
  const inClassAvg = avgFor(AssessmentCategory.IN_CLASS);
  const progressCheckAvg = avgFor(AssessmentCategory.PROGRESS_CHECK);
  const endOfTermAvg = avgFor(AssessmentCategory.END_OF_TERM);

  // Coursework = 5% Assignments + 5% In-Class + 10% Progress Check (Total 20%)
  const courseworkWeighted = Number(
    (assignmentAvg * 0.05 + inClassAvg * 0.05 + progressCheckAvg * 0.1).toFixed(2)
  );

  // End of Term Exam = 80%
  const examWeighted = Number((endOfTermAvg * 0.8).toFixed(2));

  // Overall Percentage out of 100
  const totalPercentage = Number((courseworkWeighted + examWeighted).toFixed(1));
  const gradeLetter = computeGrade(totalPercentage);

  return prisma.examMark.update({
    where: { id: examMarkId },
    data: {
      courseworkMark: courseworkWeighted,
      examMark: examWeighted,
      mark: totalPercentage,
      maxMark: 100,
      percentage: totalPercentage,
      gradeLetter,
      status: ResultStatus.SUBMITTED,
    },
  });
}

export interface BatchAssessmentInput {
  examId: string;
  subjectId: string;
  category: AssessmentCategory;
  title: string;
  maxScore: number;
  scores: { studentId: string; rawScore: string }[];
}

export async function saveBatchAssessmentAction(input: BatchAssessmentInput) {
  const session = await getSession();

  if (!session || (session.role !== Role.TEACHER && session.role !== Role.ADMIN)) {
    return { error: 'Unauthorized: Only teaching staff or administrators can record marks.' };
  }

  try {
    const { examId, subjectId, category, title, maxScore, scores } = input;
    const outOf = Number(maxScore) || 100;

    if (outOf <= 0 || outOf > 1000) {
      return { error: 'Maximum score ("Out of") must be greater than 0.' };
    }

    const baseTitle = title.trim() || category.replace('_', ' ');
    const cleanTitle = outOf !== 100 ? `${baseTitle} [/${outOf}]` : baseTitle;

    const validEntries = scores.filter((s) => s.rawScore !== '' && !isNaN(Number(s.rawScore)));

    if (validEntries.length === 0) {
      return { error: `Enter at least one student score (0–${outOf}) before saving.` };
    }

    for (const item of validEntries) {
      const numericRaw = Number(item.rawScore);
      if (numericRaw < 0 || numericRaw > outOf) {
        return { error: `All scores must be between 0 and ${outOf}.` };
      }

      const percentageScore = Number(((numericRaw / outOf) * 100).toFixed(1));

      const examMark = await prisma.examMark.upsert({
        where: {
          examId_studentId_subjectId: {
            examId,
            studentId: item.studentId,
            subjectId,
          },
        },
        update: {},
        create: {
          examId,
          studentId: item.studentId,
          subjectId,
          status: ResultStatus.SUBMITTED,
        },
      });

      await prisma.assessmentEntry.create({
        data: {
          examMarkId: examMark.id,
          category,
          title: cleanTitle,
          score: percentageScore,
        },
      });

      await recalculateExamMark(examMark.id);
    }

    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        action: 'BATCH_ASSESSMENT_RECORDED',
        details: `Recorded "${cleanTitle}" (${category}) for ${validEntries.length} students.`,
      },
    });

    revalidatePath('/portal/academics');
    revalidatePath('/portal');

    return { success: true, count: validEntries.length };
  } catch (error: any) {
    console.error('Batch assessment save error:', error);
    return { error: error?.message || 'Failed to save assessment scores.' };
  }
}

export async function deleteAssessmentEntryAction(entryId: string) {
  const session = await getSession();

  if (!session || (session.role !== Role.TEACHER && session.role !== Role.ADMIN)) {
    return { error: 'Unauthorized action.' };
  }

  try {
    const entry = await prisma.assessmentEntry.findUnique({
      where: { id: entryId },
      select: { examMarkId: true },
    });

    if (!entry) {
      return { error: 'Entry not found.' };
    }

    await prisma.assessmentEntry.delete({
      where: { id: entryId },
    });

    await recalculateExamMark(entry.examMarkId);

    revalidatePath('/portal/academics');
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || 'Failed to remove entry.' };
  }
}