'use server';

import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';

async function generateApplicationNumber(year: number): Promise<string> {
  const prefix = `APP-${year}-`;
  const count = await prisma.application.count({
    where: { entryYear: year },
  });
  const seq = String(count + 1).padStart(4, '0');
  return `${prefix}${seq}`;
}

export interface SubmitApplicationInput {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
  targetForm: number;
  entryYear: number;
  previousSchool: string;
  chosenCombination?: string;

  // Form 1 (Grade 7 - 6 Subjects)
  grade7IndexNo?: string;
  englishUnits: number;
  mathUnits: number;
  indigenousUnits: number;
  scienceTechUnits: number;
  socialScienceUnits: number;
  peArtsUnits: number;

  // Forms 2-4
  previousClass?: string;
  previousAverage?: number;
  previousPosition?: string;

  // Forms 5-6
  oLevelCandidateNo?: string;
  oLevelPassesCount?: number;
  oLevelSummaryGrades?: string;

  // Guardian
  guardianName: string;
  guardianPhone: string;
  guardianEmail?: string;
  guardianAddress: string;
}

export async function submitApplicationAction(input: SubmitApplicationInput) {
  try {
    const {
      firstName,
      lastName,
      dateOfBirth,
      gender,
      targetForm,
      entryYear,
      previousSchool,
      chosenCombination,
      grade7IndexNo,
      englishUnits,
      mathUnits,
      indigenousUnits,
      scienceTechUnits,
      socialScienceUnits,
      peArtsUnits,
      previousClass,
      previousAverage,
      previousPosition,
      oLevelCandidateNo,
      oLevelPassesCount,
      oLevelSummaryGrades,
      guardianName,
      guardianPhone,
      guardianEmail,
      guardianAddress,
    } = input;

    if (!firstName || !lastName || !dateOfBirth || !guardianName || !guardianPhone || !guardianAddress) {
      return { error: 'Please fill in all required student and guardian information.' };
    }

    const level = Number(targetForm);
    let totalUnits: number | null = null;

    const eng = Number(englishUnits);
    const math = Number(mathUnits);
    const shona = Number(indigenousUnits);
    const sciTech = Number(scienceTechUnits);
    const socSci = Number(socialScienceUnits);
    const peArts = Number(peArtsUnits);

    if (level === 1) {
      if ([eng, math, shona, sciTech, socSci, peArts].some((u) => u < 1 || u > 9)) {
        return { error: 'Grade 7 units must be between 1 and 9 for all 6 subjects.' };
      }
      totalUnits = eng + math + shona + sciTech + socSci + peArts;
    }

    const applicationNo = await generateApplicationNumber(entryYear || 2027);

    const application = await prisma.application.create({
      data: {
        applicationNo,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        dateOfBirth: new Date(dateOfBirth),
        gender,
        targetForm: level,
        entryYear: Number(entryYear || 2027),
        previousSchool: previousSchool.trim(),
        chosenCombination: chosenCombination || null,

        // Form 1 fields mapped to exact schema columns
        grade7IndexNo: level === 1 ? grade7IndexNo?.trim() || null : null,
        englishUnits: level === 1 ? eng : null,
        mathUnits: level === 1 ? math : null,
        ShonaUnits: level === 1 ? shona : null,
        scienceandTechnologyUnits: level === 1 ? sciTech : null,
        socialScienceUnits: level === 1 ? socSci : null,
        PhysicalEducationandArtsUnits: level === 1 ? peArts : null,
        peArtsUnits: level === 1 ? peArts : null,
        totalUnits,

        // Forms 2-4 fields
        previousClass: level >= 2 && level <= 4 ? previousClass?.trim() || null : null,
        previousAverage: level >= 2 && level <= 4 ? Number(previousAverage) || null : null,
        previousPosition: level >= 2 && level <= 4 ? previousPosition?.trim() || null : null,

        // Forms 5-6 fields
        oLevelCandidateNo: level >= 5 ? oLevelCandidateNo?.trim() || null : null,
        oLevelPassesCount: level >= 5 ? Number(oLevelPassesCount) || null : null,
        oLevelSummaryGrades: level >= 5 ? oLevelSummaryGrades?.trim() || null : null,

        // Guardian
        guardianName: guardianName.trim(),
        guardianPhone: guardianPhone.trim(),
        guardianEmail: guardianEmail?.trim() || null,
        guardianAddress: guardianAddress.trim(),
      },
    });

    revalidatePath('/portal/admissions');

    return {
      success: true,
      applicationNo: application.applicationNo,
      targetForm: application.targetForm,
      chosenCombination: application.chosenCombination,
      totalUnits: application.totalUnits,
    };
  } catch (error: any) {
    console.error('Application submission error:', error);
    return { error: error?.message || 'Failed to submit admission application.' };
  }
}