import { connection } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Role, ApplicationStatus } from '@prisma/client';
import { UserPlus, CheckCircle, XCircle } from 'lucide-react';
import { revalidatePath } from 'next/cache';

export const instant = false;

export default async function AdmissionsPortalPage() {
  await connection();
  const session = await getSession();

  if (!session || (session.role !== Role.ADMIN && session.role !== Role.TEACHER)) {
    redirect('/portal');
  }

  const applications = await prisma.application.findMany({
    where: {
      status: ApplicationStatus.PENDING,
    },
    orderBy: [{ targetForm: 'asc' }, { createdAt: 'desc' }],
  });

  async function updateStatusAction(formData: FormData) {
    'use server';
    const id = formData.get('id') as string;
    const status = formData.get('status') as ApplicationStatus;

    await prisma.application.update({
      where: { id },
      data: { status },
    });

    revalidatePath('/portal/admissions');
  }

  return (
    <div className="space-y-6 font-sans">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <UserPlus className="h-6 w-6 text-[#0f1e36]" />
            <h1 className="text-xl font-bold text-[#0f1e36]">
              Pending Admissions Queue
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Review new applications awaiting decision. Accepted and enrolled dossiers are automatically cleared from this queue.
          </p>
        </div>
        <div className="text-right">
          <span className="block text-xs font-bold text-slate-400 uppercase">Awaiting Review</span>
          <span className="text-2xl font-black text-[#0f1e36]">{applications.length} Pending</span>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider">
                <th className="p-4">App Ref</th>
                <th className="p-4">Candidate Name</th>
                <th className="p-4">Target Form</th>
                <th className="p-4">Previous School</th>
                <th className="p-4">Academic Results & Combination</th>
                <th className="p-4">Guardian Contact</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              {applications.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    No pending applications awaiting review.
                  </td>
                </tr>
              ) : (
                applications.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50/70 transition">
                    <td className="p-4 font-mono font-bold text-blue-900">
                      {app.applicationNo}
                    </td>
                    <td className="p-4 font-semibold text-slate-900">
                      {app.firstName} {app.lastName}
                      <span className="block text-[11px] text-slate-400 font-normal">
                        {app.gender} • Born {new Date(app.dateOfBirth).toLocaleDateString('en-GB', { timeZone: 'UTC' })}
                      </span>
                    </td>
                    <td className="p-4 font-bold text-slate-800">
                      Form {app.targetForm} ({app.entryYear})
                    </td>
                    <td className="p-4 text-slate-600">
                      {app.previousSchool}
                    </td>

                    <td className="p-4">
                      {app.targetForm === 1 ? (
                        <div>
                          <span className="inline-block px-2.5 py-0.5 rounded-full font-bold font-mono text-xs bg-blue-50 text-blue-900 border border-blue-200">
                            {app.totalUnits} Grade 7 Units
                          </span>
                          <span className="block text-[10px] text-slate-400 font-mono mt-0.5">
                            Eng:{app.englishUnits} Math:{app.mathUnits} Sho:{app.ShonaUnits} Sci:{app.scienceandTechnologyUnits} Soc:{app.socialScienceUnits} PE:{app.PhysicalEducationandArtsUnits ?? app.peArtsUnits}
                          </span>
                        </div>
                      ) : app.targetForm >= 5 ? (
                        <div>
                          <span className="inline-block px-2.5 py-0.5 rounded-full font-bold text-xs bg-purple-50 text-purple-900 border border-purple-200">
                            {app.oLevelPassesCount} O-Level Passes
                          </span>
                          <span className="block text-[10px] text-slate-600 mt-0.5 max-w-[200px] truncate" title={app.oLevelSummaryGrades || ''}>
                            {app.oLevelSummaryGrades}
                          </span>
                        </div>
                      ) : (
                        <div>
                          <span className="inline-block px-2.5 py-0.5 rounded-full font-bold text-xs bg-emerald-50 text-emerald-900 border border-emerald-200">
                            {app.previousAverage}% Average
                          </span>
                          <span className="block text-[10px] text-slate-500 mt-0.5">
                            {app.previousClass} • {app.previousPosition}
                          </span>
                        </div>
                      )}

                      {app.chosenCombination && (
                        <span className="inline-block mt-1 text-[10px] font-bold text-[#1e3a5f] bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                          {app.chosenCombination.split('(')[0]}
                        </span>
                      )}
                    </td>

                    <td className="p-4">
                      <span className="font-semibold text-slate-900 block">{app.guardianName}</span>
                      <span className="font-mono text-slate-500 text-[11px]">{app.guardianPhone}</span>
                    </td>
                    <td className="p-4">
                      <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                        {app.status}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <form action={updateStatusAction}>
                          <input type="hidden" name="id" value={app.id} />
                          <input type="hidden" name="status" value="ACCEPTED" />
                          <button
                            type="submit"
                            title="Accept candidate"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] transition cursor-pointer"
                          >
                            <CheckCircle className="h-3.5 w-3.5" />
                            <span>Accept</span>
                          </button>
                        </form>
                        <form action={updateStatusAction}>
                          <input type="hidden" name="id" value={app.id} />
                          <input type="hidden" name="status" value="REJECTED" />
                          <button
                            type="submit"
                            title="Reject candidate"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-800 font-bold text-[11px] transition cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Reject</span>
                          </button>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}