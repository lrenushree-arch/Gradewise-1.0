import React from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Lock,
  TrendingUp,
} from 'lucide-react';
import type {
  BranchCode,
  FirstYearCycle,
  SchemeId,
  TargetSgpaPredictionResult,
  TargetSubjectPlan,
  VtuScheme,
  VtuSubject,
} from '../shared/types.ts';
import { VTU_SCHEMES } from '../shared/vtuSchemes.ts';

interface TargetPredictorProps {
  schemeId: SchemeId;
  branchCode: BranchCode;
  semester: number;
  firstYearCycle?: FirstYearCycle;
  schemesMap?: Record<SchemeId, VtuScheme>;
  subjects: VtuSubject[];
  targetSgpa: number;
  onChangeTargetSgpa: (val: number) => void;
  lockEnteredSee: boolean;
  onToggleLockEnteredSee: (locked: boolean) => void;
  prediction: TargetSgpaPredictionResult;
  onGoToCalculator: () => void;
}

const PRESET_TARGETS = [7.0, 7.75, 8.0, 8.5, 9.0, 9.5];

export const TargetPredictor: React.FC<TargetPredictorProps> = ({
  schemeId,
  branchCode,
  semester,
  firstYearCycle = 'PHYSICS',
  schemesMap = VTU_SCHEMES,
  subjects,
  targetSgpa,
  onChangeTargetSgpa,
  lockEnteredSee,
  onToggleLockEnteredSee,
  prediction,
  onGoToCalculator,
}) => {
  const [targetInputError, setTargetInputError] = React.useState<string | null>(null);

  const prioritizedPlans = React.useMemo(() => {
    return [...prediction.subjectPlans].sort((a, b) => b.priorityScore - a.priorityScore);
  }, [prediction.subjectPlans]);

  const tierLabel = (tier: TargetSubjectPlan['priorityTier']) => {
    switch (tier) {
      case 'CRITICAL':
        return <span className="text-xs font-bold text-red-700">Critical (CIE Low)</span>;
      case 'HIGH':
        return <span className="text-xs font-bold text-blue-700">High Priority</span>;
      case 'MEDIUM':
        return <span className="text-xs font-semibold text-amber-700">Medium Priority</span>;
      case 'LOCKED':
        return (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
            <Lock className="w-3 h-3" />
            SEE Locked
          </span>
        );
      default:
        return <span className="text-xs font-medium text-slate-500">Low Effort</span>;
    }
  };

  if (subjects.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-2xl mx-auto">
        <AlertTriangle className="w-9 h-9 text-amber-600 mx-auto mb-3" />
        <h2 className="font-display text-lg font-bold text-slate-900">
          No Verified Subjects Loaded
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Select a verified Scheme, Branch, and Semester in the Calculator to run Target SGPA
          prediction.
        </p>
        <button
          type="button"
          onClick={onGoToCalculator}
          className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
        >
          Go to Calculator
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Target Control Header */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500">
              {(schemesMap[schemeId] ?? VTU_SCHEMES[schemeId]).shortName} · {branchCode} · Semester {semester}
              {semester <= 2
                ? ` · ${firstYearCycle === 'CHEMISTRY' ? 'Chemistry Cycle' : 'Physics Cycle'}`
                : ''}
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Target SGPA Predictor & Subject Prioritization
            </h1>
            <p className="text-sm text-slate-600">
              Uses exact discrete grade-boundary optimization over your current CIE and Assignment
              marks.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-4">
            <div>
              <label
                htmlFor="target-sgpa-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Desired Target SGPA (0.00 – 10.00)
              </label>
              <input
                id="target-sgpa-input"
                type="number"
                step="0.05"
                min={0}
                max={10}
                value={targetSgpa}
                onChange={(e) => {
                  const raw = e.target.value;
                  if (raw.trim() === '') return;
                  const v = Number(raw);
                  if (!Number.isFinite(v) || v < 0 || v > 10) {
                    setTargetInputError('Target SGPA cannot exceed 10.00 or be below 0.00.');
                    return;
                  }
                  setTargetInputError(null);
                  onChangeTargetSgpa(v);
                }}
                className="w-full sm:w-36 h-11 px-3 text-lg font-mono font-bold tabular-nums bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {targetInputError && (
                <p className="text-xs text-red-700 font-medium mt-1">{targetInputError}</p>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PRESET_TARGETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChangeTargetSgpa(preset)}
                  className={`px-3 py-2 text-xs font-mono font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                    Math.abs(targetSgpa - preset) < 0.01
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {preset.toFixed(2)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={lockEnteredSee}
              onChange={(e) => onToggleLockEnteredSee(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            Keep already-entered SEE marks fixed (optimize only remaining subjects)
          </label>
          <button
            type="button"
            onClick={onGoToCalculator}
            className="text-xs font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
          >
            Adjust CIE / Assignment Marks
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Feasibility Banner & Metrics */}
      <section
        className={`border rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          prediction.isAchievable
            ? 'bg-emerald-50/70 border-emerald-200'
            : 'bg-red-50/70 border-red-200'
        }`}
      >
        <div className="flex items-start gap-3">
          {prediction.isAchievable ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
          )}
          <div>
            <h2
              className={`font-display text-base font-bold ${
                prediction.isAchievable ? 'text-emerald-900' : 'text-red-900'
              }`}
            >
              {prediction.isAchievable
                ? `Target SGPA ${prediction.targetSgpa.toFixed(2)} is Achievable`
                : `Target SGPA ${prediction.targetSgpa.toFixed(2)} is Mathematically Impossible`}
            </h2>
            <p
              className={`text-sm mt-0.5 ${
                prediction.isAchievable ? 'text-emerald-800' : 'text-red-800'
              }`}
            >
              {prediction.summaryMessage}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 shrink-0 bg-white/80 border border-slate-200 rounded-lg px-4 py-3">
          <div>
            <div className="text-[11px] text-slate-500">Min Pass SGPA</div>
            <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
              {prediction.minAchievableSgpa.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Projected Plan</div>
            <div className="font-mono text-base font-bold text-blue-700 tabular-nums">
              {prediction.predictedSgpa.toFixed(2)}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Max Possible</div>
            <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
              {prediction.maxAchievableSgpa.toFixed(2)}
            </div>
          </div>
        </div>
      </section>

      {/* Required SEE Marks Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">
            Required SEE Marks Breakdown
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Values are capped strictly within official SEE maximums and account for discrete grade
            boundaries.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-3 pl-5 pr-3">Subject</th>
                <th className="py-3 px-2 text-right">Credits</th>
                <th className="py-3 px-2 text-right">Current CIE</th>
                <th className="py-3 px-2 text-right">Min SEE to Pass</th>
                <th className="py-3 px-2 text-right">Required Raw SEE</th>
                <th className="py-3 px-2 text-center">Projected Grade</th>
                <th className="py-3 px-2 text-right">Next Grade Threshold</th>
                <th className="py-3 pl-2 pr-5 text-right">Max Possible</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {prediction.subjectPlans.map((p) => {
                const s = p.subject;
                return (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pl-5 pr-3">
                      <div className="font-medium text-slate-900">{s.subjectName}</div>
                      <div className="text-xs font-mono text-slate-500">{s.subjectCode}</div>
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                      {s.credits}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      <span
                        className={
                          p.currentFinalCie >= s.minCiePass
                            ? 'text-slate-900 font-semibold'
                            : 'text-red-700 font-bold'
                        }
                      >
                        {p.currentFinalCie}
                      </span>
                      <span className="text-xs text-slate-400">/{s.cieMax}</span>
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                      {s.seeRawMax === 0
                        ? '—'
                        : p.minSeeToPass !== null
                          ? `${p.minSeeToPass}/${s.seeRawMax}`
                          : 'CIE Fail'}
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {s.seeRawMax === 0 ? (
                        <span className="text-xs text-slate-400">CIE Only</span>
                      ) : p.isSeeLocked ? (
                        <span className="text-slate-600">
                          {p.currentSeeRaw}/{s.seeRawMax} (Locked)
                        </span>
                      ) : p.currentFinalCie < s.minCiePass ? (
                        <span className="text-xs font-semibold text-red-700">Ineligible</span>
                      ) : (
                        <span className="font-bold text-blue-700">
                          {p.requiredSeeRaw}/{s.seeRawMax}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-center font-mono font-bold tabular-nums">
                      <span
                        className={
                          p.projectedGrade === 'F' ? 'text-red-700' : 'text-emerald-700'
                        }
                      >
                        {p.projectedGrade} ({p.projectedGradePoint})
                      </span>
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-xs tabular-nums text-slate-700">
                      {p.nextGradeLabel && p.nextGradeSeeRaw !== null
                        ? `${p.nextGradeLabel} at ${p.nextGradeSeeRaw}/${s.seeRawMax}`
                        : 'Ceiling Reached'}
                    </td>
                    <td className="py-3 pl-2 pr-5 text-right font-mono text-xs tabular-nums text-slate-700">
                      {p.achievableMaxGrade} ({p.achievableMaxGp} GP)
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Subject Prioritization Ranked List */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-700" />
              Subject Prioritization (Highest SGPA Impact First)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ranked by credit weight, CIE cushion, SEE effort needed, and SGPA lift per extra mark.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {prioritizedPlans.map((p, index) => (
            <div
              key={p.subject.id}
              className="p-4 border border-slate-200 rounded-lg bg-slate-50/50 flex flex-col justify-between gap-2"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 font-mono">
                    #{index + 1} · {p.subject.subjectCode} · {p.subject.credits} Credits
                  </div>
                  <h3 className="font-display text-sm font-bold text-slate-900 mt-0.5">
                    {p.subject.subjectName}
                  </h3>
                </div>
                <div className="shrink-0">{tierLabel(p.priorityTier)}</div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{p.explanation}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
