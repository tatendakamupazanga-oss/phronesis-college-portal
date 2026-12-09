'use server';

import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { Role } from '@prisma/client';
import { revalidatePath } from 'next/cache';

export async function addLibraryResourceAction(formData: FormData) {
  const session = await getSession();

  if (!session || (session.role !== Role.TEACHER && session.role !== Role.ADMIN)) {
    return { error: 'Unauthorized: Only teaching staff or administrators can add library resources.' };
  }

  try {
    const title = (formData.get('title') as string)?.trim();
    const resourceType = (formData.get('resourceType') as string)?.trim() || 'Exam Paper';
    const formLevel = Number(formData.get('formLevel'));
    const subjectId = (formData.get('subjectId') as string)?.trim();
    const rawUrl = (formData.get('fileUrl') as string)?.trim();

    if (!title || !subjectId || !rawUrl || !formLevel) {
      return { error: 'Title, Form level, Subject, and Link/URL are all required.' };
    }

    const fileUrl =
      rawUrl.startsWith('http://') || rawUrl.startsWith('https://') || rawUrl.startsWith('/')
        ? rawUrl
        : `https://${rawUrl}`;

    await prisma.learningResource.create({
      data: {
        title,
        resourceType,
        formLevel,
        subjectId,
        fileUrl,
        uploadedBy: session.name || session.username,
      },
    });

    revalidatePath('/portal/library');
    return { success: true };
  } catch (error: any) {
    console.error('Add library resource error:', error);
    return { error: error?.message || 'Failed to add library resource.' };
  }
}

export async function deleteLibraryResourceAction(formData: FormData) {
  const session = await getSession();

  if (!session || (session.role !== Role.TEACHER && session.role !== Role.ADMIN)) {
    return { error: 'Unauthorized action.' };
  }

  try {
    const resourceId = formData.get('resourceId') as string;
    if (!resourceId) return { error: 'Resource ID missing.' };

    await prisma.learningResource.delete({
      where: { id: resourceId },
    });

    revalidatePath('/portal/library');
    return { success: true };
  } catch (error: any) {
    return { error: error?.message || 'Failed to delete resource.' };
  }
}