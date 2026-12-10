import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileUp,
  History,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AssessmentPattern,
  BranchCode,
  SchemeId,
  SemesterCoverageRow,
  SourceDocument,
  StudentUser,
  SyllabusDraftItem,
  VerificationHistoryEntry,
  VerificationStatus,
  VtuBranch,
  VtuScheme,
} from '../shared/types.ts';
import { SCHEME_ORDER, VTU_BRANCHES, VTU_SCHEMES } from '../shared/vtuSchemes.ts';

interface CoverageAdminPanelProps {
  coverage: SemesterCoverageRow[];
  summary: {
    totalSubjects: number;
    totalCombinations: number;
    verifiedCombinations: number;
    noticeOnlyCombinations: number;
    notYetPublishedCombinations: number;
    failedCombinations: number;
    lastAuditAt: string | null;
    officialSourcePageUrl: string;
  };
  sourceDocuments: SourceDocument[];
  verificationHistory: VerificationHistoryEntry[];
  schemesMap?: Record<SchemeId, VtuScheme>;
  branches?: VtuBranch[];
  user: StudentUser | null;
  authToken: string | null;
  onOpenAuth: () => void;
  onOpenAdmin?: () => void;
  onRefreshCoverage: () => Promise<void>;
  onSelectCombination: (scheme: SchemeId, branch: BranchCode, sem: number) => void;
  onUserUpdated: () => Promise<void>;
}

const SAMPLE_INGEST_TEXT = `1BCS401 | Discrete Mathematics and Graph Theory | 4 | ASC | THEORY_50_50_STANDARD
1BCS402 | Database Management Systems | 4 | IPCC | THEORY_50_50_STANDARD
1BCSL405 | Algorithms Laboratory | 1 | PCCL | LAB_50_50`;

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const CoverageAdminPanel: React.FC<CoverageAdminPanelProps> = ({
  coverage,
  summary,
  sourceDocuments,
  verificationHistory,
  schemesMap = VTU_SCHEMES,
  branches = VTU_BRANCHES,
  user,
  authToken,
  onOpenAuth,
  onOpenAdmin,
  onRefreshCoverage,
  onSelectCombination,
  onUserUpdated,
}) => {
  const [schemeFilter, setSchemeFilter] = React.useState<'ALL' | SchemeId>('VTU_2025');
  const [statusFilter, setStatusFilter] = React.useState<'ALL' | VerificationStatus>('ALL');
  const [branchFilter, setBranchFilter] = React.useState<'ALL' | BranchCode>('ALL');

  // Admin state
  const [adminStatus, setAdminStatus] = React.useState<{
    adminConfigured: boolean;
    envPasscodeConfigured: boolean;
    canClaimInitialAdmin: boolean;
    isAdmin: boolean;
  } | null>(null);
  const [claimPasscode, setClaimPasscode] = React.useState('');
  const [claimError, setClaimError] = React.useState<string | null>(null);

  // Live recheck state
  const [runningAudit, setRunningAudit] = React.useState(false);
  const [auditFeedback, setAuditFeedback] = React.useState<string | null>(null);

  // Ingestion form state
  const [ingestScheme, setIngestScheme] = React.useState<SchemeId>('VTU_2025');
  const [ingestBranch, setIngestBranch] = React.useState<BranchCode>('ISE');
  const [ingestSemester, setIngestSemester] = React.useState<number>(5);
  const [sourceTitle, setSourceTitle] = React.useState(
    'VTU 2025 Official 5th Semester Detailed Syllabus PDF'
  );
  const [sourceUrl, setSourceUrl] = React.useState(
    'https://vtu.ac.in/en/b-e-scheme-syllabus/'
  );
  const [rawContent, setRawContent] = React.useState(SAMPLE_INGEST_TEXT);
  const [drafts, setDrafts] = React.useState<SyllabusDraftItem[]>([]);
  const [ingestFeedback, setIngestFeedback] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const authHeaders = React.useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const loadAdminState = React.useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status', {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      });
      if (res.ok) {
        const data = await res.json();
        setAdminStatus(data);
        if (data.isAdmin) {
          const dRes = await fetch('/api/admin/drafts', {
            headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
          });
          if (dRes.ok) {
            const dJson = await dRes.json();
            setDrafts(dJson.drafts ?? []);
          }
        }
      }
    } catch {
      // Ignore transient network check errors
    }
  }, [authToken]);

  React.useEffect(() => {
    loadAdminState();
  }, [loadAdminState, user]);

  const filteredCoverage = React.useMemo(() => {
    return coverage.filter((row) => {
      if (schemeFilter !== 'ALL' && row.schemeId !== schemeFilter) return false;
      if (statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (branchFilter !== 'ALL' && row.branchCode !== branchFilter) return false;
      return true;
    });
  }, [coverage, schemeFilter, statusFilter, branchFilter]);

  const handleRunLiveAudit = async () => {
    setRunningAudit(true);
    setAuditFeedback(null);
    try {
      const res = await fetch('/api/admin/verify-vtu2025', {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuditFeedback(data.error ?? 'Live VTU recheck failed.');
      } else {
        setAuditFeedback(
          `Recheck complete against vtu.ac.in: ${data.counts.VERIFIED} Verified, ${data.counts.OFFICIAL_NOTICE_ONLY} Official Notice Only, ${data.counts.NOT_YET_PUBLISHED} Not Yet Published, ${data.counts.VERIFICATION_FAILED} Failed.`
        );
        await onRefreshCoverage();
      }
    } catch {
      setAuditFeedback('Network error connecting to VTU verification endpoint.');
    } finally {
      setRunningAudit(false);
    }
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    const res = await fetch('/api/admin/claim', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ passcode: claimPasscode }),
    });
    const data = await res.json();
    if (!res.ok) {
      setClaimError(data.error ?? 'Failed to verify admin access.');
      return;
    }
    await onUserUpdated();
    await loadAdminState();
  };

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setIngestFeedback(null);
    try {
      const res = await fetch('/api/admin/ingest', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          schemeId: ingestScheme,
          branchCode: ingestBranch,
          semester: ingestSemester,
          sourceTitle,
          sourceUrl,
          rawContent,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setIngestFeedback(data.error ?? 'Syllabus extraction failed.');
      } else {
        setIngestFeedback(
          `Extracted ${(data.drafts ?? []).length} subject row(s) into the Review Queue.`
        );
        await loadAdminState();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDraftAction = async (id: string, action: 'approve' | 'reject') => {
    const res = await fetch(`/api/admin/drafts/${id}/${action}`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.ok) {
      await loadAdminState();
      await onRefreshCoverage();
    } else {
      const d = await res.json();
      setIngestFeedback(d.error ?? 'Action failed.');
    }
  };

  const renderStatusCell = (status: VerificationStatus) => {
    if (status === 'VERIFIED') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Verified
        </span>
      );
    }
    if (status === 'OFFICIAL_NOTICE_ONLY') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Official Notice Only
        </span>
      );
    }
    if (status === 'VERIFICATION_FAILED') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          Verification Failed
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        Not Yet Published
      </span>
    );
  };

  return (
    <div className="space-y-8">
      {/* Coverage Overview Metrics */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              VTU Syllabus Verification &amp; Source Audit
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Strict 7-gate PDF verification against{' '}
              <a
                href={summary.officialSourcePageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-blue-700 hover:underline"
              >
                vtu.ac.in
              </a>
              . Unverified semesters or scheme notices are never shown as verified.
            </p>
          </div>
          <div className="flex flex-col sm:items-end gap-2 shrink-0">
            <div className="text-xs text-slate-500">
              Last portal audit: <span className="font-mono text-slate-700">{formatTimestamp(summary.lastAuditAt)}</span>
            </div>
            {adminStatus?.isAdmin && (
              <button
                type="button"
                onClick={handleRunLiveAudit}
                disabled={runningAudit}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${runningAudit ? 'animate-spin' : ''}`} />
                {runningAudit ? 'Auditing vtu.ac.in PDFs...' : 'Run Live VTU 2025 Recheck'}
              </button>
            )}
          </div>
        </div>

        {auditFeedback && (
          <div className="mt-4 p-3 rounded-lg border border-blue-200 bg-blue-50 text-xs font-medium text-blue-900">
            {auditFeedback}
          </div>
        )}

        <div className="mt-5 grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <div className="text-xs text-slate-500">Verified Subjects</div>
            <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {summary.totalSubjects}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Verified</div>
            <div className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
              {summary.verifiedCombinations} / {summary.totalCombinations}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Official Notice Only</div>
            <div className="font-mono text-2xl font-bold text-amber-700 tabular-nums mt-1">
              {summary.noticeOnlyCombinations}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Not Yet Published</div>
            <div className="font-mono text-2xl font-bold text-slate-600 tabular-nums mt-1">
              {summary.notYetPublishedCombinations}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Verification Failed</div>
            <div className="font-mono text-2xl font-bold text-red-700 tabular-nums mt-1">
              {summary.failedCombinations}
            </div>
          </div>
        </div>
      </section>

      {/* Filterable Verification Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-slate-900">
            Scheme × Branch × Semester Verification Matrix ({filteredCoverage.length} entries)
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by scheme"
              value={schemeFilter}
              onChange={(e) => setSchemeFilter(e.target.value as 'ALL' | SchemeId)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="ALL">All Schemes</option>
              {SCHEME_ORDER.map((id) => (
                <option key={id} value={id}>
                  {(schemesMap[id] ?? VTU_SCHEMES[id]).shortName}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by branch"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value as 'ALL' | BranchCode)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by verification status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'ALL' | VerificationStatus)
              }
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="ALL">All Statuses</option>
              <option value="VERIFIED">Verified</option>
              <option value="OFFICIAL_NOTICE_ONLY">Official Notice Only</option>
              <option value="NOT_YET_PUBLISHED">Not Yet Published</option>
              <option value="VERIFICATION_FAILED">Verification Failed</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[540px]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600 z-10">
              <tr>
                <th className="py-3 pl-5 pr-3">Scheme Year</th>
                <th className="py-3 px-3">Branch</th>
                <th className="py-3 px-3 text-right">Sem</th>
                <th className="py-3 px-3 text-right">Subjects / Credits</th>
                <th className="py-3 px-3">Verification Status</th>
                <th className="py-3 px-3">Official PDF &amp; VTU Source</th>
                <th className="py-3 px-3">Last Checked</th>
                <th className="py-3 px-3 min-w-[260px]">Reason</th>
                <th className="py-3 pl-3 pr-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredCoverage.map((row) => (
                <tr
                  key={`${row.schemeId}-${row.branchCode}-${row.semester}`}
                  className="hover:bg-slate-50/80 align-top"
                >
                  <td className="py-3 pl-5 pr-3 font-medium text-slate-900 whitespace-nowrap">
                    {row.schemeYear}
                  </td>
                  <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                    <span className="font-mono font-semibold text-slate-900">
                      {row.branchCode}
                    </span>{' '}
                    <span className="text-slate-500 hidden xl:inline">· {row.branchName}</span>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    Sem {row.semester}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {row.status === 'VERIFIED'
                      ? `${row.subjectsFound} / ${row.totalCredits} cr`
                      : '0 / —'}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {renderStatusCell(row.status)}
                  </td>
                  <td className="py-3 px-3 space-y-1">
                    {row.status === 'VERIFIED' && row.officialPdfUrl ? (
                      <div>
                        <a
                          href={row.officialPdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline whitespace-nowrap"
                        >
                          Official Syllabus PDF
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ) : row.status === 'OFFICIAL_NOTICE_ONLY' && row.officialNoticeUrl ? (
                      <div>
                        <a
                          href={row.officialNoticeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-amber-800 hover:underline whitespace-nowrap"
                        >
                          Draft / Notice PDF
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ) : (
                      <div className="text-slate-500">No Syllabus PDF</div>
                    )}
                    <div>
                      <a
                        href={row.officialSourcePageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-700 hover:underline whitespace-nowrap"
                      >
                        vtu.ac.in source page
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {formatTimestamp(row.lastCheckedAt)}
                  </td>
                  <td className="py-3 px-3 text-slate-700 leading-relaxed max-w-sm">
                    {row.verificationReason}
                  </td>
                  <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectCombination(row.schemeId, row.branchCode, row.semester)
                      }
                      className="text-blue-700 font-semibold hover:underline"
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Verification Audit History Log */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-blue-700" />
              Preserved Verification History Log ({verificationHistory.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable audit trail across startup audits, scheduled periodic checks, and manual
              live VTU portal rechecks.
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto max-h-[300px] border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="py-2.5 pl-3 pr-2">Checked At</th>
                <th className="py-2.5 px-2">Target</th>
                <th className="py-2.5 px-2">Status Transition</th>
                <th className="py-2.5 px-2">Trigger</th>
                <th className="py-2.5 pl-2 pr-3">Audit Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {verificationHistory.slice(0, 60).map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2 pl-3 pr-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {formatTimestamp(entry.checkedAt)}
                  </td>
                  <td className="py-2 px-2 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {entry.schemeId} · {entry.branchCode} S{entry.semester}
                  </td>
                  <td className="py-2 px-2 font-mono text-[11px] whitespace-nowrap">
                    {entry.previousStatus ? `${entry.previousStatus} → ` : ''}
                    <span className="font-bold text-slate-900">{entry.newStatus}</span>
                  </td>
                  <td className="py-2 px-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {entry.triggerType}
                  </td>
                  <td className="py-2 pl-2 pr-3 text-slate-700">{entry.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Official Source Documents Registry */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-bold text-slate-900">
          Official VTU Source Documents &amp; Circulars Registry
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          All syllabus records and notice statuses are traced back to official VTU PDFs and
          scheme circulars on vtu.ac.in.
        </p>

        <div className="mt-4 divide-y divide-slate-200 border border-slate-200 rounded-lg">
          {sourceDocuments.map((doc) => (
            <div
              key={doc.id}
              className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="font-semibold text-slate-900">{doc.title}</div>
                <div className="text-slate-500 mt-0.5">
                  {(schemesMap[doc.schemeId] ?? VTU_SCHEMES[doc.schemeId]).shortName} · {doc.branchCode} · Version{' '}
                  {doc.academicYearVersion} · Retrieved {doc.retrievedDate} ·{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {doc.verificationStatus}
                  </span>
                </div>
              </div>
              <a
                href={doc.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline shrink-0"
              >
                vtu.ac.in
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      </section>

      {/* Admin Syllabus Ingestion & Review Workflow */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              Admin Syllabus Ingestion &amp; Verification Workflow
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Import structured syllabus rows extracted from official VTU PDFs (strictly
              requiring https://vtu.ac.in URLs and 1B* codes for VTU 2025), detect duplicates, and
              publish verified subjects.
            </p>
          </div>
          {onOpenAdmin && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {adminStatus?.isAdmin ? 'Open Full Admin Dashboard' : 'Admin Portal Login'}
            </button>
          )}
        </div>

        {!user ? (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              Sign in via the dedicated Admin Portal to run live VTU audits, manage subjects, or stage official syllabus imports.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              {onOpenAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  Admin Login
                </button>
              )}
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                Student Sign In
              </button>
            </div>
          </div>
        ) : !adminStatus?.isAdmin ? (
          <form
            onSubmit={handleClaimAdmin}
            className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3"
          >
            <div className="text-xs text-slate-700 font-medium">
              {adminStatus?.canClaimInitialAdmin
                ? 'First-Run Admin Setup: No administrator has been claimed yet. Claim initial syllabus administrator privileges on your signed-in account.'
                : 'Administrator Access: Enter the configured server admin passcode (GRADEWISE_ADMIN_PASSCODE) to enable syllabus publishing and live audits.'}
            </div>
            {claimError && (
              <div className="text-xs font-medium text-red-700">{claimError}</div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {!adminStatus?.canClaimInitialAdmin && (
                <input
                  type="password"
                  required
                  value={claimPasscode}
                  onChange={(e) => setClaimPasscode(e.target.value)}
                  placeholder="Enter admin passcode"
                  className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                />
              )}
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                {adminStatus?.canClaimInitialAdmin
                  ? 'Claim Initial Admin Access'
                  : 'Verify Admin Passcode'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-6">
            <form onSubmit={handleIngest} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Scheme
                  </label>
                  <select
                    value={ingestScheme}
                    onChange={(e) => setIngestScheme(e.target.value as SchemeId)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {SCHEME_ORDER.map((id) => (
                      <option key={id} value={id}>
                        {(schemesMap[id] ?? VTU_SCHEMES[id]).shortName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Branch
                  </label>
                  <select
                    value={ingestBranch}
                    onChange={(e) => setIngestBranch(e.target.value as BranchCode)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {branches.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.code} — {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Semester
                  </label>
                  <select
                    value={ingestSemester}
                    onChange={(e) => setIngestSemester(Number(e.target.value))}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={s}>
                        Semester {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Official Document Title
                  </label>
                  <input
                    type="text"
                    required
                    value={sourceTitle}
                    onChange={(e) => setSourceTitle(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Official Source URL (strictly https://vtu.ac.in for 2025)
                  </label>
                  <input
                    type="url"
                    required
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Extracted Syllabus Rows (Format: CODE | Subject Name | Credits | Category |
                  Pattern)
                </label>
                <textarea
                  rows={4}
                  required
                  value={rawContent}
                  onChange={(e) => setRawContent(e.target.value)}
                  className="w-full p-3 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Supported patterns:{' '}
                  {(
                    [
                      'THEORY_50_50_STANDARD',
                      'THEORY_50_50_MCQ',
                      'LAB_50_50',
                      'PROJECT_50_50',
                      'CIE_ONLY_100',
                      'NCMC_ZERO_CREDIT',
                      'THEORY_40_60_2018',
                    ] as AssessmentPattern[]
                  ).join(', ')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  {submitting ? 'Validating...' : 'Extract & Stage for Review'}
                </button>
                {ingestFeedback && (
                  <span className="text-xs font-medium text-slate-700">
                    {ingestFeedback}
                  </span>
                )}
              </div>
            </form>

            {/* Draft Review Queue */}
            {drafts.length > 0 && (
              <div className="border-t border-slate-200 pt-4">
                <h3 className="font-display text-sm font-bold text-slate-900 mb-2">
                  Administrator Review Queue ({drafts.length})
                </h3>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2.5 pl-3 pr-2">Target</th>
                        <th className="py-2.5 px-2">Code &amp; Name</th>
                        <th className="py-2.5 px-2 text-right">Credits</th>
                        <th className="py-2.5 px-2">Validation / Duplicate Check</th>
                        <th className="py-2.5 px-2">Status</th>
                        <th className="py-2.5 pl-2 pr-3 text-right">Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {drafts.map((d) => (
                        <tr key={d.id}>
                          <td className="py-2.5 pl-3 pr-2 font-mono whitespace-nowrap">
                            {d.schemeId} · {d.branchCode} S{d.semester}
                          </td>
                          <td className="py-2.5 px-2">
                            <span className="font-mono font-semibold">{d.subjectCode}</span> —{' '}
                            {d.subjectName}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            {d.credits}
                          </td>
                          <td className="py-2.5 px-2">
                            {d.validationErrors.length === 0 ? (
                              <span className="text-emerald-700 font-medium">
                                Ready to publish
                              </span>
                            ) : (
                              <span className="text-amber-700">
                                {d.validationErrors.join(' · ')}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 font-semibold">{d.reviewStatus}</td>
                          <td className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap">
                            {d.reviewStatus === 'PENDING' && (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDraftAction(d.id, 'approve')}
                                  className="px-2 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded"
                                >
                                  Approve &amp; Publish
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDraftAction(d.id, 'reject')}
                                  className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded"
                                >
                                  <XCircle className="w-3 h-3" />
                                  Reject
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
