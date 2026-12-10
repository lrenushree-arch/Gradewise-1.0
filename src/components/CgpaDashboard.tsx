import React from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Edit3,
  Lock,
  Trash2,
} from 'lucide-react';
import type {
  CgpaSummary,
  SavedSemesterRecord,
  SchemeId,
  StudentUser,
  VtuScheme,
} from '../shared/types.ts';
import { VTU_SCHEMES } from '../shared/vtuSchemes.ts';

interface CgpaDashboardProps {
  user: StudentUser | null;
  onOpenAuth: () => void;
  records: SavedSemesterRecord[];
  cgpaSummary: CgpaSummary;
  schemesMap?: Record<SchemeId, VtuScheme>;
  loading: boolean;
  onLoadRecordIntoCalculator: (record: SavedSemesterRecord) => void;
  onDeleteRecord: (recordId: string) => Promise<void>;
  onGoToCalculator: () => void;
}

export const CgpaDashboard: React.FC<CgpaDashboardProps> = ({
  user,
  onOpenAuth,
  records,
  cgpaSummary,
  schemesMap = VTU_SCHEMES,
  loading,
  onLoadRecordIntoCalculator,
  onDeleteRecord,
  onGoToCalculator,
}) => {
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  if (!user) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-10 text-center max-w-xl mx-auto">
        <Lock className="w-10 h-10 text-blue-700 mx-auto mb-3" />
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Student CGPA & Saved Academic Records
        </h1>
        <p className="text-sm text-slate-600 mt-2 leading-relaxed">
          Sign in or register a GradeWise student account to save semester marks, edit saved
          results across devices, and calculate your official credit-weighted VTU CGPA.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
          >
            Sign In / Register
          </button>
          <button
            type="button"
            onClick={onGoToCalculator}
            className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            Use Calculator Without Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Student Identity & Cumulative KPI Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-5 border-b border-slate-200">
          <div>
            <div className="text-xs font-mono text-slate-500">
              {user.usn} · {user.email}
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
              {user.name} — Cumulative Academic Dashboard
            </h1>
          </div>
          <button
            type="button"
            onClick={onGoToCalculator}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Add / Update Semester Marks
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <div className="text-xs text-slate-500">Cumulative CGPA</div>
            <div className="font-mono text-3xl font-bold text-blue-700 tabular-nums mt-1">
              {cgpaSummary.cgpa.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">VTU Equivalent %</div>
            <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {cgpaSummary.percentage.toFixed(2)}%
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Total Credits</div>
            <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {cgpaSummary.totalCredits}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Total Weighted Points</div>
            <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {cgpaSummary.totalWeightedPoints}
            </div>
          </div>
          <div className="col-span-2 lg:col-span-1">
            <div className="text-xs text-slate-500">VTU Class Division</div>
            <div className="text-sm font-bold text-slate-900 mt-2">
              {cgpaSummary.classification}
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
          <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
          <div className="h-12 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      ) : records.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <BookOpen className="w-9 h-9 text-slate-400 mx-auto mb-3" />
          <h2 className="font-display text-lg font-bold text-slate-900">
            No Saved Semesters Yet
          </h2>
          <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
            Enter your marks in the Calculator and click &ldquo;Save Semester&rdquo; to build
            your multi-semester CGPA transcript.
          </p>
          <button
            type="button"
            onClick={onGoToCalculator}
            className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            Open Calculator
          </button>
        </div>
      ) : (
        <>
          {/* Semester-by-Semester SGPA Visual Progression */}
          <section className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="font-display text-base font-bold text-slate-900">
              Semester-Wise SGPA Progression
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cumulative CGPA uses credit-weighted totals (Σ Credits × GP / Σ Credits), never a
              simple unweighted average of SGPAs.
            </p>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 items-end">
              {cgpaSummary.semesters.map((rec) => {
                const heightPct = Math.max(12, Math.min(100, (rec.sgpa / 10) * 100));
                return (
                  <div key={rec.id} className="flex flex-col items-center">
                    <div className="font-mono text-xs font-bold text-slate-900 tabular-nums mb-1.5">
                      {rec.sgpa.toFixed(2)}
                    </div>
                    <div className="w-full h-32 bg-slate-100 rounded-lg flex items-end p-1">
                      <div
                        className="w-full bg-blue-700 rounded-md transition-all"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <div className="mt-2 text-xs font-semibold text-slate-700">
                      Sem {rec.semester}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {rec.totalCredits} cr
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Saved Records Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-bold text-slate-900">
                Saved Semester Records
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 pl-5 pr-3">Term & Scheme</th>
                    <th className="py-3 px-3">Branch</th>
                    <th className="py-3 px-3 text-right">Semester</th>
                    <th className="py-3 px-3 text-right">Credits</th>
                    <th className="py-3 px-3 text-right">Weighted Pts</th>
                    <th className="py-3 px-3 text-right">SGPA</th>
                    <th className="py-3 px-3">Result</th>
                    <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {records.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pl-5 pr-3">
                        <div className="font-medium text-slate-900">
                          {rec.academicTermLabel}
                        </div>
                        <div className="text-xs text-slate-500">
                          {(schemesMap[rec.schemeId] ?? VTU_SCHEMES[rec.schemeId]).shortName} · Updated{' '}
                          {new Date(rec.updatedAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs font-semibold text-slate-700">
                        {rec.branchCode}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {rec.semester}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {rec.totalCredits}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {rec.totalWeightedPoints}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-blue-700 tabular-nums">
                        {rec.sgpa.toFixed(2)}
                      </td>
                      <td className="py-3 px-3">
                        {rec.passedAll ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Passed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                            <AlertCircle className="w-3.5 h-3.5" />
                            Backlog
                          </span>
                        )}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onLoadRecordIntoCalculator(rec)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === rec.id}
                            onClick={async () => {
                              setDeletingId(rec.id);
                              try {
                                await onDeleteRecord(rec.id);
                              } finally {
                                setDeletingId(null);
                              }
                            }}
                            aria-label={`Delete Semester ${rec.semester} record`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-md disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
