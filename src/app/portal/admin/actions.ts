'use server';

import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { Role } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import bcrypt from 'bcryptjs';

async function requireAdmin() {
  const session = await getSession();
  if (!session || session.role !== Role.ADMIN) {
    throw new Error('Unauthorized: Administrator access required.');
  }
  return session;
}

/**
 * 1. TERM LIFECYCLE: Close current term or increment to next Term / Academic Year
 */
export async function closeCurrentTermAction(termId: string) {
  try {
    const session = await requireAdmin();

    await prisma.term.update({
      where: { id: termId },
      data: { isClosed: true },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        action: 'TERM_CLOSED',
        details: `Closed term ${termId}.`,
      },
    });

    revalidatePath('/portal/admin');
    revalidatePath('/portal');
    revalidatePath('/portal/academics');
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || 'Failed to close term.' };
  }
}

export async function advanceToNextTermAction() {
  try {
    const session = await requireAdmin();

    const currentTerm = await prisma.term.findFirst({
      where: { isCurrent: true },
      include: { academicYear: true },
      orderBy: [{ academicYear: { year: 'desc' } }, { termNumber: 'desc' }],
    });

    let nextYear = new Date().getFullYear();
    let nextTermNumber = 1;

    if (currentTerm) {
      if (currentTerm.termNumber < 3) {
        nextYear = currentTerm.academicYear.year;
        nextTermNumber = currentTerm.termNumber + 1;
      } else {
        nextYear = currentTerm.academicYear.year + 1;
        nextTermNumber = 1;
      }
    }

    await prisma.$transaction(async (tx) => {
      // Mark all previous terms as not current and closed
      await tx.term.updateMany({
        where: { isCurrent: true },
        data: { isCurrent: false, isClosed: true },
      });

      await tx.academicYear.updateMany({
        where: { isCurrent: true },
        data: { isCurrent: false },
      });

      const yearRecord = await tx.academicYear.upsert({
        where: { year: nextYear },
        update: { isCurrent: true },
        create: { year: nextYear, isCurrent: true },
      });

      const startDate = new Date();
      const endDate = new Date(startDate.getTime() + 90 * 24 * 60 * 60 * 1000);

      const newTerm = await tx.term.upsert({
        where: {
          academicYearId_termNumber: {
            academicYearId: yearRecord.id,
            termNumber: nextTermNumber,
          },
        },
        update: {
          isCurrent: true,
          isClosed: false,
        },
        create: {
          academicYearId: yearRecord.id,
          termNumber: nextTermNumber,
          startDate,
          endDate,
          isCurrent: true,
          isClosed: false,
        },
      });

      // Automatically initialize an active Exam cycle for the new term if none exists
      const existingExam = await tx.exam.findFirst({
        where: { termId: newTerm.id },
      });

      if (!existingExam) {
        await tx.exam.create({
          data: {
            title: `Term ${nextTermNumber} Assessment ${nextYear}`,
            termId: newTerm.id,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: session.userId,
          action: 'TERM_INCREMENTED',
          details: `Started Academic Year ${nextYear} Term ${nextTermNumber}.`,
        },
      });
    });

    revalidatePath('/portal/admin');
    revalidatePath('/portal');
    revalidatePath('/portal/academics');
    revalidatePath('/portal/students');
    return { success: true, year: nextYear, termNumber: nextTermNumber };
  } catch (error: any) {
    console.error('Advance term error:', error);
    return { error: error?.message || 'Failed to increment term.' };
  }
}

/**
 * 2. STAFF ENROLLMENT & REMOVAL
 */
export async function enrolStaffAction(formData: FormData) {
  try {
    const session = await requireAdmin();

    const firstName = (formData.get('firstName') as string)?.trim();
    const lastName = (formData.get('lastName') as string)?.trim();
    const email = (formData.get('email') as string)?.trim().toLowerCase() || null;
    const phone = (formData.get('phone') as string)?.trim() || null;
    const nationalId = (formData.get('nationalId') as string)?.trim() || null;
    const role = (formData.get('role') as Role) || Role.TEACHER;
    const password = (formData.get('password') as string) || 'Phronesis@2026';

    if (!firstName || !lastName) {
      return { error: 'First name and surname are required.' };
    }

    const staffCount = await prisma.staff.count();
    const staffNumber = `STF-${new Date().getFullYear()}-${String(staffCount + 1).padStart(3, '0')}`;
    const username = staffNumber.toLowerCase();
    const passwordHash = await bcrypt.hash(password, 10);

    await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username,
          email,
          passwordHash,
          role,
          isActive: true,
        },
      });

      await tx.staff.create({
        data: {
          staffNumber,
          firstName,
          lastName,
          phone,
          nationalId,
          userId: user.id,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: session.userId,
          action: 'STAFF_ENROLLED',
          details: `Enrolled ${firstName} ${lastName} (${staffNumber}) as ${role}.`,
        },
      });
    });

    revalidatePath('/portal/admin');
    return { success: true, staffNumber };
  } catch (error: any) {
    return { error: error?.message || 'Failed to enrol staff member.' };
  }
}

export async function removeStaffAction(formData: FormData) {
  try {
    const session = await requireAdmin();
    const staffId = formData.get('staffId') as string;

    const staff = await prisma.staff.findUnique({
      where: { id: staffId },
      select: { userId: true, firstName: true, lastName: true, staffNumber: true },
    });

    if (!staff) return { error: 'Staff record not found.' };
    if (staff.userId === session.userId) {
      return { error: 'You cannot remove your own active administrator account.' };
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.delete({ where: { id: staff.userId } });
      await tx.auditLog.create({
        data: {
          userId: session.userId,
          action: 'STAFF_REMOVED',
          details: `Removed staff member ${staff.firstName} ${staff.lastName} (${staff.staffNumber}).`,
        },
      });
    });

    revalidatePath('/portal/admin');
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || 'Failed to remove staff member.' };
  }
}

/**
 * 3. ASSIGN FORM TEACHER & SUBJECT/CLASS TEACHING ALLOCATIONS
 */
export async function assignFormTeacherAction(formData: FormData) {
  try {
    const session = await requireAdmin();
    const classId = formData.get('classId') as string;
    const staffId = (formData.get('staffId') as string) || null;

    await prisma.schoolClass.update({
      where: { id: classId },
      data: { formTeacherId: staffId || null },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        action: 'FORM_TEACHER_ASSIGNED',
        details: `Updated Form Teacher for class ${classId} to staff ${staffId || 'Unassigned'}.`,
      },
    });

    revalidatePath('/portal/admin');
    revalidatePath('/portal/students');
    revalidatePath('/portal');
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || 'Failed to assign form teacher.' };
  }
}

export async function assignTeachingSubjectAction(formData: FormData) {
  try {
    const session = await requireAdmin();
    const staffId = formData.get('staffId') as string;
    const subjectId = formData.get('subjectId') as string;
    const classId = formData.get('classId') as string;

    if (!staffId || !subjectId || !classId) {
      return { error: 'Select a teacher, subject, and class.' };
    }

    const activeYear = await prisma.academicYear.findFirst({
      where: { isCurrent: true },
      select: { year: true },
    });
    const academicYear = activeYear?.year || new Date().getFullYear();

    const existing = await prisma.teachingAssignment.findFirst({
      where: {
        staffId,
        subjectId,
        schoolClassId: classId,
        academicYear,
      },
    });

    if (!existing) {
      await prisma.teachingAssignment.create({
        data: {
          staffId,
          subjectId,
          schoolClassId: classId,
          academicYear,
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        userId: session.userId,
        action: 'TEACHING_ASSIGNMENT_ADDED',
        details: `Assigned staff ${staffId} to teach subject ${subjectId} in class ${classId} (${academicYear}).`,
      },
    });

    revalidatePath('/portal/admin');
    revalidatePath('/portal/academics');
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || 'Failed to assign subject & class.' };
  }
}

export async function removeTeachingAssignmentAction(formData: FormData) {
  try {
    await requireAdmin();
    const assignmentId = formData.get('assignmentId') as string;

    await prisma.teachingAssignment.delete({
      where: { id: assignmentId },
    });

    revalidatePath('/portal/admin');
    revalidatePath('/portal/academics');
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || 'Failed to remove teaching assignment.' };
  }
}
export async function reassignTeachingSubjectAction(formData: FormData) {
  try {
    const session = await requireAdmin();
    const assignmentId = formData.get('assignmentId') as string;
    const newStaffId = formData.get('newStaffId') as string;

    if (!assignmentId || !newStaffId) {
      return { error: 'Assignment ID and target teacher are required.' };
    }

    const current = await prisma.teachingAssignment.findUnique({
      where: { id: assignmentId },
    });

    if (!current) {
      return { error: 'Teaching allocation not found.' };
    }

    if (current.staffId === newStaffId) {
      return { success: true };
    }

    await prisma.$transaction(async (tx) => {
      // Remove old allocation
      await tx.teachingAssignment.delete({
        where: { id: assignmentId },
      });

      // Avoid duplicate if new teacher already holds this exact class+subject+year
      const duplicate = await tx.teachingAssignment.findFirst({
        where: {
          staffId: newStaffId,
          subjectId: current.subjectId,
          schoolClassId: current.schoolClassId,
          academicYear: current.academicYear,
        },
      });

      if (!duplicate) {
        await tx.teachingAssignment.create({
          data: {
            staffId: newStaffId,
            subjectId: current.subjectId,
            schoolClassId: current.schoolClassId,
            academicYear: current.academicYear,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: session.userId,
          action: 'TEACHING_ASSIGNMENT_REASSIGNED',
          details: `Reassigned subject ${current.subjectId} in class ${current.schoolClassId} to teacher ${newStaffId}.`,
        },
      });
    });

    revalidatePath('/portal/admin');
    revalidatePath('/portal/academics');
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || 'Failed to reassign subject/class.' };
  }
}