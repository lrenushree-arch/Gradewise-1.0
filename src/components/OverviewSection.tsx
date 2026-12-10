import React from 'react';
import { ArrowRight, BookOpen, Calculator, CheckCircle2, Target } from 'lucide-react';
import type {
  BranchCode,
  FirstYearCycle,
  SchemeId,
  VtuBranch,
  VtuScheme,
} from '../shared/types.ts';
import { SCHEME_ORDER, VTU_BRANCHES, VTU_SCHEMES } from '../shared/vtuSchemes.ts';

interface OverviewSectionProps {
  selectedScheme: SchemeId;
  selectedBranch: BranchCode;
  selectedSemester: number;
  firstYearCycle: FirstYearCycle;
  schemesMap?: Record<SchemeId, VtuScheme>;
  branches?: VtuBranch[];
  onChangeSelection: (scheme: SchemeId, branch: BranchCode, semester: number) => void;
  onChangeCycle: (cycle: FirstYearCycle) => void;
  onLaunchCalculator: () => void;
  onOpenPredictor: () => void;
  onOpenCoverage: () => void;
  coverageStats: {
    totalSubjects: number;
    verifiedCombinations: number;
  } | null;
}

export const OverviewSection: React.FC<OverviewSectionProps> = ({
  selectedScheme,
  selectedBranch,
  selectedSemester,
  firstYearCycle,
  schemesMap = VTU_SCHEMES,
  branches = VTU_BRANCHES,
  onChangeSelection,
  onChangeCycle,
  onLaunchCalculator,
  onOpenPredictor,
  onOpenCoverage,
  coverageStats,
}) => {
  const [imgFailed, setImgFailed] = React.useState(false);

  const availableBranches = branches.filter((b) =>
    b.schemesSupported.includes(selectedScheme)
  );

  return (
    <div className="space-y-12">
      {/* Hero Split Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 mb-3">
              Visvesvaraya Technological University · Official Regulations Engine
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
              Enter your raw CIE and SEE marks. GradeWise computes everything else.
            </h1>
            <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-2xl">
              Select your VTU scheme, engineering branch, and semester to automatically load
              verified subjects and credits. GradeWise applies scheme-accurate scaling,
              evaluates passing rules, computes SGPA and cumulative CGPA, and calculates the
              exact SEE marks needed for your target SGPA.
            </p>
          </div>

          {/* Quick-Start Selector inside Hero */}
          <div className="mt-8 pt-6 border-t border-slate-200">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  1. VTU Scheme
                </label>
                <select
                  value={selectedScheme}
                  onChange={(e) => {
                    const nextScheme = e.target.value as SchemeId;
                    const supported = branches.filter((b) =>
                      b.schemesSupported.includes(nextScheme)
                    );
                    const nextBranch = supported.some((b) => b.code === selectedBranch)
                      ? selectedBranch
                      : supported[0]?.code ?? selectedBranch;
                    onChangeSelection(nextScheme, nextBranch, selectedSemester);
                  }}
                  className="w-full h-11 px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {SCHEME_ORDER.map((id) => (
                    <option key={id} value={id}>
                      {schemesMap[id]?.shortName ?? VTU_SCHEMES[id].shortName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  2. Branch
                </label>
                <select
                  value={selectedBranch}
                  onChange={(e) =>
                    onChangeSelection(
                      selectedScheme,
                      e.target.value as BranchCode,
                      selectedSemester
                    )
                  }
                  className="w-full h-11 px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {availableBranches.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  3. Semester
                </label>
                <select
                  value={selectedSemester}
                  onChange={(e) =>
                    onChangeSelection(
                      selectedScheme,
                      selectedBranch,
                      Number(e.target.value)
                    )
                  }
                  className="w-full h-11 px-3 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                    <option key={sem} value={sem}>
                      Semester {sem}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedSemester <= 2 && (
              <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <div className="text-xs font-semibold text-slate-800">
                    Semester {selectedSemester} Cycle — Physics or Chemistry?
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Choose your allotted 1st-year cycle to load the exact P-Cycle or C-Cycle subjects.
                  </div>
                </div>
                <div
                  role="group"
                  aria-label="First Year Cycle"
                  className="inline-flex bg-white border border-slate-300 rounded-lg p-0.5 shrink-0 self-start sm:self-auto"
                >
                  <button
                    type="button"
                    onClick={() => onChangeCycle('PHYSICS')}
                    aria-pressed={firstYearCycle === 'PHYSICS'}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      firstYearCycle === 'PHYSICS'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Physics Cycle (P-Cycle)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeCycle('CHEMISTRY')}
                    aria-pressed={firstYearCycle === 'CHEMISTRY'}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      firstYearCycle === 'CHEMISTRY'
                        ? 'bg-blue-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Chemistry Cycle (C-Cycle)
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onLaunchCalculator}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Calculator className="w-4 h-4" />
                Open Marks Calculator
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onOpenPredictor}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Target className="w-4 h-4" />
                Predict Target SGPA
              </button>
            </div>
          </div>
        </div>

        {/* Visual Slot */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="relative flex-1 min-h-[240px] bg-slate-100">
            {!imgFailed ? (
              <img
                src="/src/assets/images/gradewise_hero_desk_1796565178402.jpg"
                alt="GradeWise academic grade sheet and engineering blueprint workspace"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-slate-100">
                <BookOpen className="w-10 h-10 text-blue-700 mb-3" />
                <p className="font-display font-semibold text-slate-900">
                  VTU Academic Calculation Engine
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Scheme-verified credits, CIE/SEE scaling, and SGPA optimization
                </p>
              </div>
            )}
          </div>
          <div className="p-5 border-t border-slate-200 bg-white">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Verified Database Coverage</span>
              <button
                type="button"
                onClick={onOpenCoverage}
                className="font-semibold text-blue-700 hover:underline whitespace-nowrap"
              >
                Inspect Coverage Matrix
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-4">
              <div>
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {coverageStats?.totalSubjects ?? '—'}
                </div>
                <div className="text-xs text-slate-500">Verified VTU subjects</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {coverageStats?.verifiedCombinations ?? '—'}
                </div>
                <div className="text-xs text-slate-500">Branch-semester sets</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Supported VTU Schemes & Grading Rules */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Supported VTU Schemes & Regulations
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Each scheme maintains separate grading scales, credit rules, and passing thresholds.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SCHEME_ORDER.map((id) => {
            const s = schemesMap[id] ?? VTU_SCHEMES[id];
            return (
              <div
                key={id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">{s.academicYears}</span>
                    <a
                      href={s.officialPortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Official VTU Portal
                    </a>
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900 mt-1.5">
                    {s.name}
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    {s.description}
                  </p>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{s.passingRulesSummary}</span>
                  </div>
                  <div className="font-mono text-slate-500 pl-5">{s.cgpaFormulaNote}</div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Transparent Calculation Proof */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <h2 className="font-display text-xl font-bold text-slate-900">
          How GradeWise Automates VTU Marks Calculation
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Standard 50:50 theory/IPCC subject example (2025, 2022, and 2021 schemes). Labs,
          1-credit MCQ courses, 0-credit NCMC, and 2018 40:60 subjects automatically use their
          respective verified rules.
        </p>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs font-semibold text-slate-500">Step 1 · CIE & Assignment</div>
            <div className="mt-2 font-mono text-sm text-slate-900 space-y-1 tabular-nums">
              <div>CIE 1 = 40 / 50 · CIE 2 = 44 / 50</div>
              <div>CIE Average = (40 + 44) / 2 = 42</div>
              <div>Scaled CIE = (42 / 50) × 25 = 21</div>
              <div className="font-semibold text-blue-700 pt-1">
                Final CIE = 21 + 23 (Assign) = 44 / 50
              </div>
            </div>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs font-semibold text-slate-500">Step 2 · SEE Scaling & Total</div>
            <div className="mt-2 font-mono text-sm text-slate-900 space-y-1 tabular-nums">
              <div>Raw SEE = 80 / 100</div>
              <div>Scaled SEE = (80 / 100) × 50 = 40 / 50</div>
              <div>Total = 44 (CIE) + 40 (SEE) = 84 / 100</div>
              <div className="font-semibold text-emerald-700 pt-1">
                Grade = A+ (9 Grade Points)
              </div>
            </div>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs font-semibold text-slate-500">Step 3 · SGPA & CGPA</div>
            <div className="mt-2 font-mono text-sm text-slate-900 space-y-1 tabular-nums">
              <div>SGPA = Σ(Credits × GP) / Σ(Credits)</div>
              <div>CGPA = Σ(Total Credit Pts) / Σ(Credits)</div>
              <div>VTU % = (CGPA − 0.75) × 10</div>
              <div className="font-semibold text-slate-800 pt-1">
                Exact DP Target SEE Optimization
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
