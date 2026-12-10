import React from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Minus,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import type {
  BranchCode,
  FirstYearCycle,
  SchemeId,
  SemesterCalculationSummary,
  StudentUser,
  SubjectCalculationResult,
  SubjectMarkInput,
  VerificationStatus,
  VtuBranch,
  VtuScheme,
  VtuSubject,
} from '../shared/types.ts';
import {
  SCHEME_ORDER,
  VTU_BRANCHES,
  VTU_SCHEMES,
  VTU_SKILL_LAB_OFFICIAL_URL,
} from '../shared/vtuSchemes.ts';

interface MarksCalculatorProps {
  schemeId: SchemeId;
  branchCode: BranchCode;
  semester: number;
  firstYearCycle: FirstYearCycle;
  schemesMap?: Record<SchemeId, VtuScheme>;
  branches?: VtuBranch[];
  onChangeSelection: (scheme: SchemeId, branch: BranchCode, semester: number) => void;
  onChangeCycle: (cycle: FirstYearCycle) => void;
  subjects: VtuSubject[];
  loadingSubjects: boolean;
  subjectLoadStatus: VerificationStatus;
  missingReason: string | null;
  verificationInfo: {
    schemeYear: string;
    officialPdfUrl: string | null;
    officialSourcePageUrl: string;
    officialNoticeUrl: string | null;
    lastCheckedAt: string | null;
    verificationReason: string | null;
    checksPassed: string[];
    checksFailed: string[];
  };
  marksMap: Record<string, SubjectMarkInput>;
  onUpdateMark: (subjectId: string, patch: Partial<SubjectMarkInput>) => void;
  onFillSampleMarks: () => void;
  onClearMarks: () => void;
  supportsAdditionalSkillLabs: boolean;
  activeSkillLabCount: number;
  onAddSkillLab: () => void;
  onRemoveSkillLab: () => void;
  summary: SemesterCalculationSummary;
  user: StudentUser | null;
  onOpenAuth: () => void;
  onSaveSemester: (termLabel: string) => Promise<void>;
  savingRecord: boolean;
  saveFeedback: { type: 'success' | 'error'; text: string } | null;
  onGoToPredictor: () => void;
  onGoToCoverage: () => void;
}

export const MarksCalculator: React.FC<MarksCalculatorProps> = ({
  schemeId,
  branchCode,
  semester,
  firstYearCycle,
  schemesMap = VTU_SCHEMES,
  branches = VTU_BRANCHES,
  onChangeSelection,
  onChangeCycle,
  subjects,
  loadingSubjects,
  subjectLoadStatus,
  missingReason,
  verificationInfo,
  marksMap,
  onUpdateMark,
  onFillSampleMarks,
  onClearMarks,
  supportsAdditionalSkillLabs,
  activeSkillLabCount,
  onAddSkillLab,
  onRemoveSkillLab,
  summary,
  user,
  onOpenAuth,
  onSaveSemester,
  savingRecord,
  saveFeedback,
  onGoToPredictor,
  onGoToCoverage,
}) => {
  const formatCheckedDate = (iso: string | null) => {
    if (!iso) return 'Live verified';
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? iso
      : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const activeScheme = schemesMap[schemeId] ?? VTU_SCHEMES[schemeId];
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const [markInputError, setMarkInputError] = React.useState<string | null>(null);
  const defaultTermLabel =
    semester <= 2
      ? `${activeScheme.shortName} · Sem ${semester} (${
          firstYearCycle === 'CHEMISTRY' ? 'Chemistry Cycle' : 'Physics Cycle'
        })`
      : `${activeScheme.shortName} · Sem ${semester}`;
  const [termLabel, setTermLabel] = React.useState(defaultTermLabel);

  React.useEffect(() => {
    setTermLabel(
      semester <= 2
        ? `${activeScheme.shortName} · Sem ${semester} (${
            firstYearCycle === 'CHEMISTRY' ? 'Chemistry Cycle' : 'Physics Cycle'
          })`
        : `${activeScheme.shortName} · Sem ${semester}`
    );
    setMarkInputError(null);
  }, [activeScheme.shortName, schemeId, semester, firstYearCycle]);

  const handleBoundedMarkChange = (
    subject: VtuSubject,
    fieldLabel: string,
    maxMarks: number,
    event: React.ChangeEvent<HTMLInputElement>,
    applyPatch: (val: number | null) => void
  ) => {
    const raw = event.target.value;
    if (event.target.validity?.badInput) {
      setMarkInputError(
        `${subject.subjectCode} ${fieldLabel}: please enter a valid number between 0 and ${maxMarks}.`
      );
      return;
    }
    if (raw.trim() === '') {
      setMarkInputError(null);
      applyPatch(null);
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > maxMarks) {
      setMarkInputError(
        `${subject.subjectCode} ${fieldLabel} cannot exceed maximum marks (${maxMarks}) or be below 0. Entered value (${raw}) was rejected.`
      );
      return;
    }
    setMarkInputError(null);
    applyPatch(parsed);
  };

  const availableBranches = branches.filter((b) =>
    b.schemesSupported.includes(schemeId)
  );

  const renderStatusLabel = (res: SubjectCalculationResult) => {
    if (res.status === 'PENDING') {
      if (res.subject.isOptionalAdditional) {
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-[11px] font-medium text-slate-600">
            Optional
          </span>
        );
      }
      return <span className="font-mono text-sm font-medium text-slate-400">—</span>;
    }
    if (res.status === 'PP') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          PP
        </span>
      );
    }
    if (res.status === 'NP') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          NP
        </span>
      );
    }
    if (res.passedOverall) {
      return (
        <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-emerald-700">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          {res.letterGrade}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-red-700">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        {res.letterGrade}
      </span>
    );
  };

  const renderInputsForRow = (res: SubjectCalculationResult, compact = false) => {
    const s = res.subject;
    const m = marksMap[s.id] ?? { subjectId: s.id };
    const usesSplitCie =
      s.ciePattern === 'THEORY_50_50_STANDARD' ||
      s.ciePattern === 'THEORY_50_50_MCQ' ||
      s.ciePattern === 'THEORY_40_60_2018';

    const inputClass = compact
      ? 'w-full h-11 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600'
      : 'w-16 h-9 px-2 text-right text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600';

    return {
      cie1Cell: usesSplitCie ? (
        <div className="inline-flex items-center gap-1">
          <input
            type="number"
            min={0}
            max={s.cie1Max}
            aria-label={`${s.subjectCode} CIE 1`}
            value={m.cie1 ?? ''}
            onChange={(e) =>
              handleBoundedMarkChange(s, 'CIE 1', s.cie1Max, e, (val) =>
                onUpdateMark(s.id, { cie1: val })
              )
            }
            placeholder=""
            className={inputClass}
          />
          <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
            /{s.cie1Max}
          </span>
        </div>
      ) : (
        <span className="text-xs text-slate-400">Direct CIE</span>
      ),
      cie2Cell: usesSplitCie ? (
        <div className="inline-flex items-center gap-1">
          <input
            type="number"
            min={0}
            max={s.cie2Max}
            aria-label={`${s.subjectCode} CIE 2`}
            value={m.cie2 ?? ''}
            onChange={(e) =>
              handleBoundedMarkChange(s, 'CIE 2', s.cie2Max, e, (val) =>
                onUpdateMark(s.id, { cie2: val })
              )
            }
            placeholder=""
            className={inputClass}
          />
          <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
            /{s.cie2Max}
          </span>
        </div>
      ) : (
        <span className="text-xs text-slate-400">—</span>
      ),
      assignCell: usesSplitCie ? (
        <div className="inline-flex items-center gap-1">
          <input
            type="number"
            min={0}
            max={s.assignmentMax}
            aria-label={`${s.subjectCode} Assignment`}
            value={m.assignment ?? ''}
            onChange={(e) =>
              handleBoundedMarkChange(s, 'Assignment', s.assignmentMax, e, (val) =>
                onUpdateMark(s.id, { assignment: val })
              )
            }
            placeholder=""
            className={inputClass}
          />
          <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
            /{s.assignmentMax}
          </span>
        </div>
      ) : (
        <div className="inline-flex items-center gap-1">
          <input
            type="number"
            min={0}
            max={s.cieMax}
            aria-label={`${s.subjectCode} Direct CIE`}
            value={m.directCie ?? ''}
            onChange={(e) =>
              handleBoundedMarkChange(s, 'Direct CIE', s.cieMax, e, (val) =>
                onUpdateMark(s.id, { directCie: val })
              )
            }
            placeholder=""
            className={inputClass}
          />
          <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
            /{s.cieMax}
          </span>
        </div>
      ),
      seeCell:
        s.seeRawMax > 0 ? (
          <div className="inline-flex items-center gap-1">
            <input
              type="number"
              min={0}
              max={s.seeRawMax}
              aria-label={`${s.subjectCode} Raw SEE`}
              value={m.seeRaw ?? ''}
              onChange={(e) =>
                handleBoundedMarkChange(s, 'External SEE', s.seeRawMax, e, (val) =>
                  onUpdateMark(s.id, {
                    seeRaw: val,
                    absentSee: false,
                  })
                )
              }
              placeholder=""
              className={inputClass}
            />
            <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
              /{s.seeRawMax}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400 whitespace-nowrap">No SEE</span>
        ),
    };
  };

  return (
    <div className="space-y-6">
      {/* 3-Step Selector Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
            <div>
              <label
                htmlFor="calc-scheme"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Scheme
              </label>
              <select
                id="calc-scheme"
                value={schemeId}
                onChange={(e) => {
                  const nextScheme = e.target.value as SchemeId;
                  const supported = branches.filter((b) =>
                    b.schemesSupported.includes(nextScheme)
                  );
                  const nextBranch = supported.some((b) => b.code === branchCode)
                    ? branchCode
                    : supported[0]?.code ?? branchCode;
                  onChangeSelection(nextScheme, nextBranch, semester);
                }}
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {SCHEME_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {schemesMap[id]?.name ?? VTU_SCHEMES[id].name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="calc-branch"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Engineering Branch
              </label>
              <select
                id="calc-branch"
                value={branchCode}
                onChange={(e) =>
                  onChangeSelection(schemeId, e.target.value as BranchCode, semester)
                }
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {availableBranches.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="calc-semester"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Semester
              </label>
              <select
                id="calc-semester"
                value={semester}
                onChange={(e) =>
                  onChangeSelection(schemeId, branchCode, Number(e.target.value))
                }
                className="w-full h-11 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                  <option key={sem} value={sem}>
                    Semester {sem}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMarkInputError(null);
                onFillSampleMarks();
              }}
              disabled={subjects.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Fill Sample Marks
            </button>
            <button
              type="button"
              onClick={() => {
                setMarkInputError(null);
                onClearMarks();
              }}
              disabled={subjects.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {semester <= 2 && (
          <div className="mt-4 p-3.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-900">
                Which cycle are you studying in Semester {semester}?
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                VTU 1st and 2nd semesters split branches into Physics Cycle (P-Cycle) and Chemistry
                Cycle (C-Cycle). Select yours to load the official cycle subjects.
              </p>
            </div>
            <div
              role="group"
              aria-label="Semester Cycle Selection"
              className="inline-flex bg-white border border-slate-300 rounded-lg p-0.5 shrink-0 self-start sm:self-auto"
            >
              <button
                type="button"
                onClick={() => onChangeCycle('PHYSICS')}
                aria-pressed={firstYearCycle === 'PHYSICS'}
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
                className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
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

        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>{activeScheme.passingRulesSummary}</span>
            {verificationInfo.lastCheckedAt && (
              <span className="text-slate-500">
                Checked: {formatCheckedDate(verificationInfo.lastCheckedAt)}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href={verificationInfo.officialSourcePageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-blue-700 hover:underline whitespace-nowrap"
            >
              VTU Source Page
              <ExternalLink className="w-3 h-3" />
            </a>
            {subjectLoadStatus === 'VERIFIED' && verificationInfo.officialPdfUrl && (
              <a
                href={verificationInfo.officialPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline whitespace-nowrap"
              >
                Verified Official Syllabus PDF
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Loading State */}
      {loadingSubjects && (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
          <div className="h-5 w-64 bg-slate-200 rounded animate-pulse" />
          <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      )}

      {/* Missing / Unverified Semester State (Never fabricated or marked VERIFIED) */}
      {!loadingSubjects && subjects.length === 0 && (
        <div
          className={`bg-white border rounded-xl p-6 sm:p-8 max-w-2xl mx-auto ${
            subjectLoadStatus === 'VERIFICATION_FAILED'
              ? 'border-red-300'
              : subjectLoadStatus === 'OFFICIAL_NOTICE_ONLY'
                ? 'border-amber-300'
                : 'border-slate-300'
          }`}
        >
          <div className="flex items-start gap-3">
            {subjectLoadStatus === 'VERIFICATION_FAILED' ? (
              <ShieldAlert className="w-7 h-7 text-red-700 shrink-0 mt-0.5" />
            ) : subjectLoadStatus === 'OFFICIAL_NOTICE_ONLY' ? (
              <Clock className="w-7 h-7 text-amber-700 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-7 h-7 text-slate-600 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="text-xs font-mono font-semibold uppercase tracking-wide text-slate-500">
                {verificationInfo.schemeYear} · {branchCode} · Semester {semester}
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                {subjectLoadStatus === 'OFFICIAL_NOTICE_ONLY'
                  ? 'Official Notice Only — Detailed Syllabus Not Yet Published'
                  : subjectLoadStatus === 'VERIFICATION_FAILED'
                    ? 'Verification Failed — Syllabus Blocked'
                    : 'Not Yet Published by VTU'}
              </h3>
              <p className="text-sm text-slate-700 mt-2 leading-relaxed">
                {verificationInfo.verificationReason ??
                  missingReason ??
                  'No verified official VTU detailed syllabus PDF is available for this semester.'}
              </p>
            </div>
          </div>

          <dl className="mt-5 pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-slate-500 font-medium">Verification Status</dt>
              <dd className="font-mono font-bold text-slate-900 mt-0.5">
                {subjectLoadStatus.replace(/_/g, ' ')}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 font-medium">Date Last Checked</dt>
              <dd className="font-mono text-slate-900 mt-0.5">
                {formatCheckedDate(verificationInfo.lastCheckedAt)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 font-medium">Official Syllabus PDF Link</dt>
              <dd className="text-slate-600 mt-0.5">
                Not available (omitted until verified)
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 font-medium">Official VTU Source Page</dt>
              <dd className="mt-0.5">
                <a
                  href={verificationInfo.officialSourcePageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                >
                  vtu.ac.in Scheme &amp; Syllabus
                  <ExternalLink className="w-3 h-3" />
                </a>
              </dd>
            </div>
            {verificationInfo.officialNoticeUrl && (
              <div className="sm:col-span-2">
                <dt className="text-slate-500 font-medium">
                  Published VTU Notice / Draft Scheme (Not Detailed Syllabus)
                </dt>
                <dd className="mt-0.5">
                  <a
                    href={verificationInfo.officialNoticeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-amber-800 hover:underline break-all"
                  >
                    {verificationInfo.officialNoticeUrl}
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onGoToCoverage}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              Inspect Full Verification Audit
            </button>
          </div>
        </div>
      )}

      {/* Populated Marks Entry & SGPA Workspace */}
      {!loadingSubjects && subjects.length > 0 && (
        <>
          {/* Live SGPA & Action Summary Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 sm:col-span-1">
              <div className="text-xs font-medium text-slate-500">Calculated SGPA</div>
              <div
                className={`font-mono text-3xl font-bold tabular-nums mt-1 ${
                  summary.hasAnyMarks ? 'text-blue-700' : 'text-slate-400'
                }`}
              >
                {summary.hasAnyMarks ? summary.sgpa.toFixed(2) : '—'}
              </div>
              <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {summary.hasAnyMarks
                  ? `${summary.percentageEquivalent.toFixed(1)}% VTU eq.`
                  : 'Enter marks below'}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Applicable Credits</div>
              <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {summary.totalEarnedCredits} / {summary.totalApplicableCredits}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Earned / Registered</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Weighted Points</div>
              <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {summary.hasAnyMarks ? summary.totalWeightedPoints : '—'}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Σ(Credits × GP)</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Semester Status</div>
              <div className="mt-2 flex items-center gap-1.5">
                {!summary.hasAnyMarks ? (
                  <>
                    <Clock className="w-5 h-5 text-slate-500 shrink-0" />
                    <span className="text-sm font-bold text-slate-700">Pending Marks</span>
                  </>
                ) : summary.failedCount > 0 ? (
                  <>
                    <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
                    <span className="text-sm font-bold text-red-700">
                      {summary.failedCount} Subject{summary.failedCount > 1 ? 's' : ''} Failed
                    </span>
                  </>
                ) : summary.pendingCount > 0 ? (
                  <>
                    <Clock className="w-5 h-5 text-amber-600 shrink-0" />
                    <span className="text-sm font-bold text-amber-800">
                      In Progress ({summary.pendingCount} left)
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    <span className="text-sm font-bold text-emerald-700">All Passed</span>
                  </>
                )}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                {summary.hasAnyMarks
                  ? `${summary.totalMarksObtained} / ${summary.totalMaxMarks} Marks`
                  : `0 / ${summary.pendingCount} mandatory entered`}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 lg:col-span-1 flex flex-col justify-between gap-2">
              <button
                type="button"
                onClick={onGoToPredictor}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <Target className="w-3.5 h-3.5" />
                Target SEE Predictor
              </button>
              {user ? (
                <button
                  type="button"
                  disabled={savingRecord}
                  onClick={() => onSaveSemester(termLabel)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                >
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  {savingRecord ? 'Saving...' : 'Save Semester'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  Sign In to Save
                </button>
              )}
            </div>
          </section>

          {markInputError && (
            <div
              role="alert"
              className="px-4 py-3 rounded-lg border bg-red-50 border-red-300 text-sm font-medium text-red-800 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
                <span>{markInputError}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss validation error"
                onClick={() => setMarkInputError(null)}
                className="p-1 rounded hover:bg-red-100 text-red-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {supportsAdditionalSkillLabs && (
            <section className="bg-blue-50/60 border border-blue-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-700">
                <span className="font-semibold text-slate-900">
                  VTU 2025 1-Credit Skill Labs (External Exam · CIE 50 + SEE 50):
                </span>{' '}
                Students complete 5 offline 1-credit Skill Labs (30 hrs each) before 7th semester. Enter marks for any completed Skill Lab slot to include its 1 credit in SGPA (leave blank if not taken this semester).{' '}
                <a
                  href={VTU_SKILL_LAB_OFFICIAL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-blue-700 hover:underline"
                >
                  Official VTU Skill Lab Circular
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onAddSkillLab}
                  disabled={activeSkillLabCount >= 5}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-white border border-blue-300 hover:bg-blue-100 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Skill Lab ({activeSkillLabCount}/5)
                </button>
                {activeSkillLabCount > 0 && (
                  <button
                    type="button"
                    onClick={onRemoveSkillLab}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    Remove
                  </button>
                )}
              </div>
            </section>
          )}

          {saveFeedback && (
            <div
              className={`px-4 py-3 rounded-lg border text-sm font-medium flex items-center gap-2 ${
                saveFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {saveFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{saveFeedback.text}</span>
            </div>
          )}

          {/* Desktop Marks Entry Table */}
          <section className="hidden lg:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Subject-Wise Marks Entry · {activeScheme.shortName} · {branchCode} Sem {semester}
                  {semester <= 2
                    ? ` · ${firstYearCycle === 'CHEMISTRY' ? 'Chemistry Cycle' : 'Physics Cycle'}`
                    : ''}
                </h2>
                <p className="text-xs text-slate-500">
                  Enter only raw CIE, Assignment, and SEE marks. Click any row&apos;s formula toggle to inspect step-by-step math.
                </p>
              </div>
              {user && (
                <div className="flex items-center gap-2">
                  <label htmlFor="term-label" className="text-xs text-slate-500 whitespace-nowrap">
                    Record Label:
                  </label>
                  <input
                    id="term-label"
                    type="text"
                    value={termLabel}
                    onChange={(e) => setTermLabel(e.target.value)}
                    className="h-8 px-2.5 text-xs border border-slate-300 rounded-md w-48 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 pl-5 pr-3">Subject</th>
                    <th className="py-3 px-2">Code</th>
                    <th className="py-3 px-2 text-right">Credits</th>
                    <th className="py-3 px-2 text-right">CIE 1</th>
                    <th className="py-3 px-2 text-right">CIE 2</th>
                    <th className="py-3 px-2 text-right">Assign / CIE</th>
                    <th className="py-3 px-2 text-right">Final CIE</th>
                    <th className="py-3 px-2 text-right">SEE Raw</th>
                    <th className="py-3 px-2 text-right">Scaled SEE</th>
                    <th className="py-3 px-2 text-right">Total</th>
                    <th className="py-3 px-2 text-center">Grade</th>
                    <th className="py-3 pl-2 pr-5 text-right">GP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {summary.subjects.map((res) => {
                    const s = res.subject;
                    const m = marksMap[s.id] ?? { subjectId: s.id };
                    const hasCieVal =
                      m.cie1 !== undefined && m.cie1 !== null ||
                      m.cie2 !== undefined && m.cie2 !== null ||
                      m.assignment !== undefined && m.assignment !== null ||
                      m.directCie !== undefined && m.directCie !== null;
                    const hasSeeVal =
                      s.seeRawMax > 0 &&
                      (Boolean(m.absentSee) || (m.seeRaw !== undefined && m.seeRaw !== null));
                    const isPending = res.status === 'PENDING';
                    const cells = renderInputsForRow(res, false);
                    const isExpanded = expandedId === s.id;
                    return (
                      <React.Fragment key={s.id}>
                        <tr className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 pl-5 pr-3 max-w-[260px]">
                            <div className="font-medium text-slate-900 leading-snug">
                              {s.subjectName}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span>{s.category}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {s.ciePattern === 'SKILL_LAB_50_50'
                                  ? '1-Cr Skill Lab (External SEE /50)'
                                  : s.courseType}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedId(isExpanded ? null : s.id)
                                }
                                className="inline-flex items-center gap-0.5 text-blue-700 hover:underline ml-1"
                              >
                                Math
                                {isExpanded ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-2 font-mono text-xs font-semibold text-slate-700 whitespace-nowrap">
                            {s.subjectCode}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums text-slate-700">
                            {s.credits}
                          </td>
                          <td className="py-3 px-2 text-right whitespace-nowrap">
                            {cells.cie1Cell}
                          </td>
                          <td className="py-3 px-2 text-right whitespace-nowrap">
                            {cells.cie2Cell}
                          </td>
                          <td className="py-3 px-2 text-right whitespace-nowrap">
                            {cells.assignCell}
                          </td>
                          <td className="py-3 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                            {hasCieVal ? (
                              <>
                                <span
                                  className={
                                    isPending || res.passedCie ? 'text-slate-900' : 'text-red-700'
                                  }
                                >
                                  {res.finalCie}
                                </span>
                                <span className="text-xs text-slate-400">/{s.cieMax}</span>
                              </>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-right whitespace-nowrap">
                            {cells.seeCell}
                          </td>
                          <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                            {s.seeMax > 0 && hasSeeVal ? (
                              <>
                                <span
                                  className={
                                    isPending || res.passedSee ? 'text-slate-900' : 'text-red-700'
                                  }
                                >
                                  {res.scaledSee}
                                </span>
                                <span className="text-xs text-slate-400">/{s.seeMax}</span>
                              </>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-3 px-2 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                            {isPending ? (
                              <span className="text-xs font-normal text-slate-400">—</span>
                            ) : (
                              <>
                                {res.finalTotal}
                                <span className="text-xs font-normal text-slate-400">
                                  /{s.cieMax + s.seeMax}
                                </span>
                              </>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center whitespace-nowrap">
                            {renderStatusLabel(res)}
                          </td>
                          <td className="py-3 pl-2 pr-5 text-right font-mono font-bold tabular-nums text-slate-900">
                            {isPending || res.subject.credits === 0 ? '—' : res.gradePoint}
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50">
                            <td colSpan={12} className="px-5 py-3 text-xs text-slate-700">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-1.5">
                                <span className="font-semibold text-slate-900">
                                  Calculation Breakdown — {s.subjectCode} ({s.seeScalingRule})
                                </span>
                                <span className="text-slate-500">{s.regulationsNote}</span>
                              </div>
                              <ul className="font-mono text-[11px] space-y-0.5 text-slate-700 tabular-nums">
                                {res.breakdownSteps.map((step, i) => (
                                  <li key={i}>{step}</li>
                                ))}
                              </ul>
                              {res.validationWarnings.length > 0 && (
                                <p className="mt-1.5 text-amber-700 font-medium">
                                  Note: {res.validationWarnings.join(' · ')}
                                </p>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Mobile / Tablet Responsive Marks Cards */}
          <section className="lg:hidden space-y-3">
            {summary.subjects.map((res) => {
              const s = res.subject;
              const cells = renderInputsForRow(res, true);
              const isExpanded = expandedId === s.id;
              const usesSplitCie =
                s.ciePattern === 'THEORY_50_50_STANDARD' ||
                s.ciePattern === 'THEORY_50_50_MCQ' ||
                s.ciePattern === 'THEORY_40_60_2018';

              return (
                <div
                  key={s.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-500 font-mono">
                        {s.subjectCode} · {s.credits} Credits · {s.category}
                      </div>
                      <h3 className="font-display text-sm font-bold text-slate-900 mt-0.5">
                        {s.subjectName}
                      </h3>
                    </div>
                    <div className="text-right shrink-0">
                      {renderStatusLabel(res)}
                      <div className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                        {res.status === 'PENDING'
                          ? 'Awaiting marks'
                          : `Total ${res.finalTotal}/${s.cieMax + s.seeMax}`}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {usesSplitCie ? (
                      <>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            CIE 1 (Max {s.cie1Max})
                          </label>
                          {cells.cie1Cell}
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            CIE 2 (Max {s.cie2Max})
                          </label>
                          {cells.cie2Cell}
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Assignment (Max {s.assignmentMax})
                          </label>
                          {cells.assignCell}
                        </div>
                      </>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Direct CIE (Max {s.cieMax})
                        </label>
                        {cells.assignCell}
                      </div>
                    )}

                    {s.seeRawMax > 0 && (
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          {s.ciePattern === 'SKILL_LAB_50_50'
                            ? `External Exam SEE (Max ${s.seeRawMax})`
                            : `SEE Raw (Max ${s.seeRawMax})`}
                        </label>
                        {cells.seeCell}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 font-mono tabular-nums">
                    <span>
                      {res.status === 'PENDING'
                        ? 'Enter marks above to compute CIE / SEE'
                        : `Final CIE: ${res.finalCie}/${s.cieMax}${
                            s.seeMax > 0 ? ` · Scaled SEE: ${res.scaledSee}/${s.seeMax}` : ''
                          }`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : s.id)}
                      className="font-sans font-semibold text-blue-700"
                    >
                      {isExpanded ? 'Hide Math' : 'Show Math'}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="p-3 bg-slate-50 rounded-lg text-[11px] font-mono text-slate-700 space-y-0.5 tabular-nums">
                      {res.breakdownSteps.map((step, i) => (
                        <div key={i}>{step}</div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
};
