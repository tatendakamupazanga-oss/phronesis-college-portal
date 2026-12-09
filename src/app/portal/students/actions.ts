'use server';

import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { Role, StudentStatus, AttendanceStatus } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';
import { generateStudentNumber } from '@/lib/id-generator';

export interface CreateStudentInput {
  firstName: string;
  lastName: string;
  gender?: string;
  dateOfBirth: string;
  admissionYear: number;
  schoolClassId: string;
  guardianName?: string;
  guardianPhone?: string;
  address?: string;
}

async function getUniqueStudentNumber(year: number): Promise<string> {
  let isUnique = false;
  let candidate = '';

  while (!isUnique) {
    candidate = generateStudentNumber(year);
    const existing = await prisma.student.findUnique({
      where: { studentNumber: candidate },
    });
    if (!existing) isUnique = true;
  }

  return candidate;
}

/**
 * Admin-only: Enrol a new student and generate their portal login account
 */
export async function createStudentAction(input: CreateStudentInput) {
  const session = await getSession();

  if (!session || session.role !== Role.ADMIN) {
    return { error: 'Unauthorized: Only Administrators can enrol new students.' };
  }

  try {
    const {
      firstName,
      lastName,
      gender,
      dateOfBirth,
      admissionYear,
      schoolClassId,
      guardianName,
      guardianPhone,
      address,
    } = input;

    if (!firstName?.trim() || !lastName?.trim() || !dateOfBirth || !schoolClassId) {
      return { error: 'All fields are required.' };
    }

    const year = Number(admissionYear) || new Date().getFullYear();
    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();

    const studentNumber = await getUniqueStudentNumber(year);
    const username = studentNumber.toLowerCase();
    const defaultPasswordHash = await bcrypt.hash('Password123!', 10);
    const email = `${cleanFirst.toLowerCase()}.${cleanLast.toLowerCase()}.${studentNumber.toLowerCase()}@student.phronesis.ac.zw`;

    const newStudent = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username,
          email,
          passwordHash: defaultPasswordHash,
          role: Role.STUDENT,
        },
      });

      const student = await tx.student.create({
        data: {
          studentNumber,
          firstName: cleanFirst,
          lastName: cleanLast,
          gender: gender || 'MALE',
          dateOfBirth: new Date(dateOfBirth),
          guardianName: guardianName?.trim() || null,
          guardianPhone: guardianPhone?.trim() || null,
          address: address?.trim() || null,
          admissionYear: year,
          status: StudentStatus.ENROLLED,
          userId: user.id,
          enrolments: {
            create: {
              academicYear: year,
              schoolClassId,
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          userId: session.userId,
          action: 'STUDENT_ENROLLED',
          details: `Enrolled student ${cleanFirst} ${cleanLast} with ID ${studentNumber}.`,
        },
      });

      return student;
    });

    revalidatePath('/portal/students');
    revalidatePath('/portal');

    return {
      success: true,
      student: {
        id: newStudent.id,
        studentNumber: newStudent.studentNumber,
        fullName: `${newStudent.firstName} ${newStudent.lastName}`,
      },
    };
  } catch (error: any) {
    console.error('Student registration error:', error);
    return { error: error?.message || 'Failed to create student record.' };
  }
}

/**
 * Admin-only: Remove / delete a student record and login account
 */
export async function removeStudentAction(formData: FormData) {
  const session = await getSession();
  if (!session || session.role !== Role.ADMIN) {
    return { error: 'Unauthorized: Only Administrators can remove student records.' };
  }

  try {
    const studentId = formData.get('studentId') as string;
    if (!studentId) return { error: 'Student ID is required.' };

    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, userId: true, firstName: true, lastName: true, studentNumber: true },
    });

    if (!student) return { error: 'Student record not found.' };

    await prisma.$transaction(async (tx) => {
      if (student.userId) {
        await tx.user.delete({ where: { id: student.userId } });
      } else {
        await tx.student.delete({ where: { id: student.id } });
      }

      await tx.auditLog.create({
        data: {
          userId: session.userId,
          action: 'STUDENT_REMOVED',
          details: `Removed student ${student.firstName} ${student.lastName} (${student.studentNumber}).`,
        },
      });
    });

    revalidatePath('/portal/students');
    revalidatePath('/portal');
    return { success: true };
  } catch (error: any) {
    console.error('Remove student error:', error);
    return { error: error?.message || 'Failed to remove student.' };
  }
}

/**
 * Form Teacher & Admin: Save daily class attendance register for a given date
 */
export interface SaveRegisterInput {
  schoolClassId: string;
  termId: string;
  dateStr: string; // YYYY-MM-DD
  entries: {
    studentId: string;
    status: AttendanceStatus;
    remarks?: string;
  }[];
}

export async function saveDailyRegisterAction(input: SaveRegisterInput) {
  const session = await getSession();
  if (!session || (session.role !== Role.ADMIN && session.role !== Role.TEACHER)) {
    return { error: 'Unauthorized: Only Form Teachers or Administrators can mark the class register.' };
  }

  try {
    const { schoolClassId, termId, dateStr, entries } = input;
    if (!schoolClassId || !termId || !dateStr) {
      return { error: 'Class, active term, and date are required.' };
    }

    if (session.role === Role.TEACHER) {
      if (!session.staffId) {
        return { error: 'Staff profile not linked.' };
      }
      const assignedClass = await prisma.schoolClass.findFirst({
        where: { id: schoolClassId, formTeacherId: session.staffId },
        select: { id: true },
      });
      if (!assignedClass) {
        return { error: 'Access Denied: You are not the designated Form Teacher for this class.' };
      }
    }

    const parsedDate = new Date(`${dateStr}T00:00:00.000Z`);

    await prisma.$transaction(async (tx) => {
      for (const item of entries) {
        await tx.attendanceRecord.upsert({
          where: {
            studentId_date: {
              studentId: item.studentId,
              date: parsedDate,
            },
          },
          update: {
            status: item.status,
            remarks: item.remarks?.trim() || null,
            schoolClassId,
            termId,
            markedById: session.staffId || null,
          },
          create: {
            studentId: item.studentId,
            schoolClassId,
            termId,
            date: parsedDate,
            status: item.status,
            remarks: item.remarks?.trim() || null,
            markedById: session.staffId || null,
          },
        });
      }
    });

    revalidatePath('/portal/students');
    return { success: true, count: entries.length };
  } catch (error: any) {
    console.error('Save daily register error:', error);
    return { error: error?.message || 'Failed to save daily register.' };
  }
}