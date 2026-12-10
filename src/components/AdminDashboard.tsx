import React from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Database,
  Edit3,
  ExternalLink,
  FileText,
  FileUp,
  Layers,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AdminUsageStats,
  AssessmentPattern,
  BranchCode,
  CourseCategory,
  SchemeId,
  SourceDocument,
  StudentUser,
  SyllabusDraftItem,
  VerificationStatus,
  VtuBranch,
  VtuScheme,
  VtuSubject,
} from '../shared/types.ts';
import { SCHEME_ORDER } from '../shared/vtuSchemes.ts';

type AdminTab = 'stats' | 'subjects' | 'catalog' | 'syllabus';

interface AdminDashboardProps {
  user: StudentUser;
  authToken: string | null;
  schemes: VtuScheme[];
  branches: VtuBranch[];
  sourceDocuments: SourceDocument[];
  onCatalogChanged: () => Promise<void>;
  onBackToCalculator: () => void;
  onLogout: () => Promise<void>;
}

const CATEGORIES: CourseCategory[] = [
  'ASC',
  'BSC',
  'ESC',
  'PCC',
  'IPCC',
  'PCCL',
  'PEC',
  'OEC',
  'AEC',
  'SEC',
  'PLC',
  'ETC',
  'PROJ',
  'INT',
  'HSMC',
  'NCMC',
];

const COURSE_TYPES: VtuSubject['courseType'][] = [
  'Theory',
  'Integrated (IPCC)',
  'Laboratory',
  'Project / Internship',
  'Ability Enhancement',
  'Mandatory Non-Credit',
];

const PATTERNS: Array<{ value: AssessmentPattern; label: string }> = [
  { value: 'THEORY_50_50_STANDARD', label: 'Theory / IPCC 50:50 (CIE1+CIE2+Assign -> 50, SEE 100->50)' },
  { value: 'THEORY_50_50_MCQ', label: 'MCQ / 1-Cr Theory 50:50 (CIE 50, Direct SEE 50)' },
  { value: 'LAB_50_50', label: 'Practical Lab 50:50 (Direct CIE 50, SEE 100->50)' },
  { value: 'SKILL_LAB_50_50', label: '1-Credit Skill Lab 50:50 (CIE 50, External SEE 50)' },
  { value: 'PROJECT_50_50', label: 'Project / Internship 50:50 (CIE 50, Viva SEE 50)' },
  { value: 'CIE_ONLY_100', label: '100% CIE Only (No SEE)' },
  { value: 'NCMC_ZERO_CREDIT', label: '0-Credit Mandatory Non-Credit (PP / NP)' },
  { value: 'THEORY_40_60_2018', label: '2018 Scheme Theory 40:60 (CIE 40, SEE 100->60)' },
  { value: 'LAB_40_60_2018', label: '2018 Scheme Lab 40:60 (Direct CIE 40, SEE 100->60)' },
];

function getDefaultsForPattern(pattern: AssessmentPattern) {
  const is2018 = pattern === 'THEORY_40_60_2018' || pattern === 'LAB_40_60_2018';
  const isSplit =
    pattern === 'THEORY_50_50_STANDARD' ||
    pattern === 'THEORY_50_50_MCQ' ||
    pattern === 'THEORY_40_60_2018';
  const isCieOnly = pattern === 'CIE_ONLY_100' || pattern === 'NCMC_ZERO_CREDIT';
  const cieMax = isCieOnly ? 100 : is2018 ? 40 : 50;
  const seeMax = isCieOnly ? 0 : is2018 ? 60 : 50;
  const seeRawMax = isCieOnly
    ? 0
    : pattern === 'THEORY_50_50_MCQ' ||
        pattern === 'SKILL_LAB_50_50' ||
        pattern === 'PROJECT_50_50'
      ? 50
      : 100;
  return {
    cieMax,
    cie1Max: isSplit ? (is2018 ? 30 : 50) : 0,
    cie2Max: isSplit ? (is2018 ? 30 : 50) : 0,
    assignmentMax: isSplit ? (is2018 ? 10 : 25) : 0,
    seeMax,
    seeRawMax,
    minCiePass: isCieOnly ? 40 : is2018 ? 16 : 20,
    minSeeRawPass: seeRawMax === 0 ? 0 : seeRawMax === 50 ? 18 : 35,
    minTotalPass: 40,
  };
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  authToken,
  schemes,
  branches,
  sourceDocuments,
  onCatalogChanged,
  onBackToCalculator,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = React.useState<AdminTab>('stats');
  const [feedback, setFeedback] = React.useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Usage Stats State
  const [stats, setStats] = React.useState<AdminUsageStats | null>(null);
  const [loadingStats, setLoadingStats] = React.useState(false);

  // Subjects Manager State
  const [subjFilterScheme, setSubjFilterScheme] = React.useState<'ALL' | SchemeId>('VTU_2022');
  const [subjFilterBranch, setSubjFilterBranch] = React.useState<string>('ISE');
  const [subjFilterSem, setSubjFilterSem] = React.useState<'ALL' | number>(3);
  const [subjSearch, setSubjSearch] = React.useState('');
  const [adminSubjects, setAdminSubjects] = React.useState<VtuSubject[]>([]);
  const [loadingSubjects, setLoadingSubjects] = React.useState(false);
  const [confirmDeleteSubjId, setConfirmDeleteSubjId] = React.useState<string | null>(null);

  // Subject Editor Modal State
  const [editingSubject, setEditingSubject] = React.useState<VtuSubject | null>(null);
  const [subjectModalOpen, setSubjectModalOpen] = React.useState(false);
  const [subjForm, setSubjForm] = React.useState<{
    schemeId: SchemeId;
    branchCode: string;
    semester: number;
    cycle: 'ALL' | 'PHYSICS' | 'CHEMISTRY';
    subjectCode: string;
    subjectName: string;
    category: CourseCategory;
    credits: number;
    courseType: VtuSubject['courseType'];
    ciePattern: AssessmentPattern;
    cieMax: number;
    cie1Max: number;
    cie2Max: number;
    assignmentMax: number;
    seeMax: number;
    seeRawMax: number;
    minCiePass: number;
    minSeeRawPass: number;
    minTotalPass: number;
    regulationsNote: string;
    sourceUrl: string;
  }>({
    schemeId: 'VTU_2022',
    branchCode: 'ISE',
    semester: 3,
    cycle: 'ALL',
    subjectCode: '',
    subjectName: '',
    category: 'PCC',
    credits: 3,
    courseType: 'Theory',
    ciePattern: 'THEORY_50_50_STANDARD',
    ...getDefaultsForPattern('THEORY_50_50_STANDARD'),
    regulationsNote: '',
    sourceUrl: 'https://vtu.ac.in/en/ug-scheme-syllabus/',
  });
  const [savingSubject, setSavingSubject] = React.useState(false);

  // Schemes & Branches Editor State
  const [editingSchemes, setEditingSchemes] = React.useState<Record<string, VtuScheme>>({});
  const [savingSchemeId, setSavingSchemeId] = React.useState<string | null>(null);
  const [branchForm, setBranchForm] = React.useState<{
    isEdit: boolean;
    code: string;
    name: string;
    stream: string;
    schemesSupported: SchemeId[];
  }>({
    isEdit: false,
    code: '',
    name: '',
    stream: 'CSE Stream',
    schemesSupported: ['VTU_2025', 'VTU_2022'],
  });
  const [confirmDeleteBranch, setConfirmDeleteBranch] = React.useState<string | null>(null);
  const [savingBranch, setSavingBranch] = React.useState(false);

  // Syllabus & Verification State
  const [runningAudit, setRunningAudit] = React.useState(false);
  const [verifForm, setVerifForm] = React.useState<{
    schemeId: SchemeId;
    branchCode: string;
    semester: number;
    status: VerificationStatus;
    officialPdfUrl: string;
    officialNoticeUrl: string;
    officialSourcePageUrl: string;
    verificationReason: string;
  }>({
    schemeId: 'VTU_2025',
    branchCode: 'ISE',
    semester: 5,
    status: 'OFFICIAL_NOTICE_ONLY',
    officialPdfUrl: '',
    officialNoticeUrl: 'https://vtu.ac.in/wp-content/uploads/2026/01/5262-1.pdf',
    officialSourcePageUrl: 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
    verificationReason:
      'VTU published the 3rd–8th semester draft scheme circular, awaiting detailed module syllabus PDF.',
  });
  const [docForm, setDocForm] = React.useState<{
    title: string;
    url: string;
    schemeId: SchemeId;
    branchCode: string;
    academicYearVersion: string;
    verificationStatus: VerificationStatus;
  }>({
    title: '',
    url: 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
    schemeId: 'VTU_2025',
    branchCode: 'COMMON',
    academicYearVersion: '2025-26 Official',
    verificationStatus: 'VERIFIED',
  });
  const [drafts, setDrafts] = React.useState<SyllabusDraftItem[]>([]);
  const [ingestForm, setIngestForm] = React.useState({
    schemeId: 'VTU_2025' as SchemeId,
    branchCode: 'ISE',
    semester: 5,
    sourceTitle: 'VTU 2025 Official Detailed Syllabus PDF',
    sourceUrl: 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
    rawContent:
      '1BIS501 | Software Engineering & Project Management | 4 | PCC | THEORY_50_50_STANDARD',
  });

  const authHeaders = React.useCallback((): HeadersInit => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const fetchStats = React.useCallback(async () => {
    setLoadingStats(true);
    try {
      const res = await fetch('/api/admin/stats', {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      });
      if (res.ok) {
        const data = await res.json();
        setStats(data.stats ?? null);
      }
    } finally {
      setLoadingStats(false);
    }
  }, [authToken]);

  const fetchSubjects = React.useCallback(async () => {
    setLoadingSubjects(true);
    try {
      const params = new URLSearchParams();
      if (subjFilterScheme !== 'ALL') params.set('schemeId', subjFilterScheme);
      if (subjFilterBranch !== 'ALL') params.set('branchCode', subjFilterBranch);
      if (subjFilterSem !== 'ALL') params.set('semester', String(subjFilterSem));
      if (subjSearch.trim()) params.set('search', subjSearch.trim());
      const res = await fetch(`/api/admin/subjects?${params.toString()}`, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
      });
      if (res.ok) {
        const data = await res.json();
        setAdminSubjects(data.subjects ?? []);
      }
    } finally {
      setLoadingSubjects(false);
    }
  }, [authToken, subjFilterScheme, subjFilterBranch, subjFilterSem, subjSearch]);

  const fetchDrafts = React.useCallback(async () => {
    const res = await fetch('/api/admin/drafts', {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
    });
    if (res.ok) {
      const data = await res.json();
      setDrafts(data.drafts ?? []);
    }
  }, [authToken]);

  React.useEffect(() => {
    fetchStats();
    fetchDrafts();
  }, [fetchStats, fetchDrafts]);

  React.useEffect(() => {
    fetchSubjects();
  }, [fetchSubjects]);

  React.useEffect(() => {
    const map: Record<string, VtuScheme> = {};
    for (const sch of schemes) {
      map[sch.id] = { ...sch };
    }
    setEditingSchemes(map);
  }, [schemes]);

  const openNewSubjectModal = () => {
    const sch = subjFilterScheme === 'ALL' ? 'VTU_2022' : subjFilterScheme;
    const br = subjFilterBranch === 'ALL' ? branches[0]?.code ?? 'CSE' : subjFilterBranch;
    const sem = subjFilterSem === 'ALL' ? 3 : subjFilterSem;
    const pat: AssessmentPattern =
      sch === 'VTU_2018' ? 'THEORY_40_60_2018' : 'THEORY_50_50_STANDARD';
    const schemeObj = schemes.find((s) => s.id === sch);
    setEditingSubject(null);
    setSubjForm({
      schemeId: sch,
      branchCode: br,
      semester: sem,
      cycle: sem <= 2 ? 'PHYSICS' : 'ALL',
      subjectCode: sch === 'VTU_2025' ? '1BCS' : '',
      subjectName: '',
      category: 'PCC',
      credits: 3,
      courseType: 'Theory',
      ciePattern: pat,
      ...getDefaultsForPattern(pat),
      regulationsNote: schemeObj?.passingRulesSummary ?? '',
      sourceUrl: schemeObj?.officialPortalUrl ?? 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
    });
    setSubjectModalOpen(true);
  };

  const openEditSubjectModal = (s: VtuSubject) => {
    setEditingSubject(s);
    setSubjForm({
      schemeId: s.schemeId,
      branchCode: s.branchCode,
      semester: s.semester,
      cycle: s.cycle ?? 'ALL',
      subjectCode: s.subjectCode,
      subjectName: s.subjectName,
      category: s.category,
      credits: s.credits,
      courseType: s.courseType,
      ciePattern: s.ciePattern,
      cieMax: s.cieMax,
      cie1Max: s.cie1Max,
      cie2Max: s.cie2Max,
      assignmentMax: s.assignmentMax,
      seeMax: s.seeMax,
      seeRawMax: s.seeRawMax,
      minCiePass: s.minCiePass,
      minSeeRawPass: s.minSeeRawPass,
      minTotalPass: s.minTotalPass,
      regulationsNote: s.regulationsNote,
      sourceUrl: s.sourceUrl,
    });
    setSubjectModalOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSubject(true);
    setFeedback(null);
    try {
      const url = editingSubject
        ? `/api/admin/subjects/${encodeURIComponent(editingSubject.id)}`
        : '/api/admin/subjects';
      const method = editingSubject ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify(subjForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error ?? 'Failed to save subject.' });
        return;
      }
      setSubjectModalOpen(false);
      setFeedback({
        type: 'success',
        text: editingSubject
          ? `Updated ${data.subject.subjectCode} (${data.subject.credits} cr). Calculator updated live.`
          : `Added ${data.subject.subjectCode} — ${data.subject.subjectName}. Calculator updated live.`,
      });
      await Promise.all([fetchSubjects(), fetchStats(), onCatalogChanged()]);
    } finally {
      setSavingSubject(false);
    }
  };

  const handleDeleteSubject = async (id: string) => {
    setFeedback(null);
    const res = await fetch(`/api/admin/subjects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    setConfirmDeleteSubjId(null);
    if (!res.ok) {
      const d = await res.json();
      setFeedback({ type: 'error', text: d.error ?? 'Failed to delete subject.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: 'Subject deleted from database and removed from the live calculator.',
    });
    await Promise.all([fetchSubjects(), fetchStats(), onCatalogChanged()]);
  };

  const handleSaveScheme = async (schemeId: SchemeId) => {
    const edited = editingSchemes[schemeId];
    if (!edited) return;
    setSavingSchemeId(schemeId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/schemes/${encodeURIComponent(schemeId)}`, {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          name: edited.name,
          shortName: edited.shortName,
          academicYears: edited.academicYears,
          officialPortalUrl: edited.officialPortalUrl,
          passingRulesSummary: edited.passingRulesSummary,
          cgpaFormulaNote: edited.cgpaFormulaNote,
          description: edited.description,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error ?? 'Failed to update scheme.' });
        return;
      }
      setFeedback({
        type: 'success',
        text: `Saved ${data.scheme.shortName} regulations and reflected on the main site.`,
      });
      await onCatalogChanged();
    } finally {
      setSavingSchemeId(null);
    }
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBranch(true);
    setFeedback(null);
    try {
      const endpoint = branchForm.isEdit
        ? `/api/admin/branches/${encodeURIComponent(branchForm.code)}`
        : '/api/admin/branches';
      const method = branchForm.isEdit ? 'PUT' : 'POST';
      const res = await fetch(endpoint, {
        method,
        headers: authHeaders(),
        body: JSON.stringify({
          code: branchForm.code,
          name: branchForm.name,
          stream: branchForm.stream,
          schemesSupported: branchForm.schemesSupported,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error ?? 'Failed to save branch.' });
        return;
      }
      setFeedback({
        type: 'success',
        text: `${branchForm.isEdit ? 'Updated' : 'Added'} branch ${data.branch.code} (${data.branch.name}).`,
      });
      setBranchForm({
        isEdit: false,
        code: '',
        name: '',
        stream: 'CSE Stream',
        schemesSupported: ['VTU_2025', 'VTU_2022'],
      });
      await Promise.all([fetchStats(), onCatalogChanged()]);
    } finally {
      setSavingBranch(false);
    }
  };

  const handleDeleteBranch = async (code: string) => {
    setFeedback(null);
    const res = await fetch(`/api/admin/branches/${encodeURIComponent(code)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    setConfirmDeleteBranch(null);
    if (!res.ok) {
      const d = await res.json();
      setFeedback({ type: 'error', text: d.error ?? 'Failed to delete branch.' });
      return;
    }
    setFeedback({ type: 'success', text: `Deleted engineering branch ${code}.` });
    await Promise.all([fetchStats(), onCatalogChanged()]);
  };

  const handleSaveVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch('/api/admin/verification', {
      method: 'PUT',
      headers: authHeaders(),
      body: JSON.stringify(verifForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: 'error', text: data.error ?? 'Failed to update verification info.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: `Updated academic syllabus status for ${verifForm.schemeId} ${verifForm.branchCode} Sem ${verifForm.semester} to ${verifForm.status}.`,
    });
    await onCatalogChanged();
  };

  const handleSaveDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch('/api/admin/documents', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(docForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: 'error', text: data.error ?? 'Failed to save document.' });
      return;
    }
    setDocForm((prev) => ({ ...prev, title: '' }));
    setFeedback({ type: 'success', text: `Saved official source document "${data.document.title}".` });
    await Promise.all([fetchStats(), onCatalogChanged()]);
  };

  const handleDeleteDocument = async (id: string) => {
    const res = await fetch(`/api/admin/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) {
      setFeedback({ type: 'success', text: 'Source document removed.' });
      await Promise.all([fetchStats(), onCatalogChanged()]);
    }
  };

  const handleRunAudit = async () => {
    setRunningAudit(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/verify-vtu2025', {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error ?? 'VTU recheck failed.' });
      } else {
        setFeedback({
          type: 'success',
          text: `Live VTU 2025 recheck complete: ${data.counts.VERIFIED} Verified, ${data.counts.OFFICIAL_NOTICE_ONLY} Notice Only, ${data.counts.NOT_YET_PUBLISHED} Unpublished, ${data.counts.VERIFICATION_FAILED} Failed.`,
        });
        await onCatalogChanged();
      }
    } finally {
      setRunningAudit(false);
    }
  };

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const res = await fetch('/api/admin/ingest', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(ingestForm),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: 'error', text: data.error ?? 'Failed to stage syllabus rows.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: `Staged ${(data.drafts ?? []).length} subject row(s) in the review queue.`,
    });
    await Promise.all([fetchDrafts(), fetchStats()]);
  };

  const handleDraftAction = async (id: string, action: 'approve' | 'reject') => {
    const res = await fetch(`/api/admin/drafts/${encodeURIComponent(id)}/${action}`, {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback({ type: 'error', text: data.error ?? 'Draft action failed.' });
      return;
    }
    setFeedback({
      type: 'success',
      text: action === 'approve' ? 'Draft approved and published to catalog.' : 'Draft rejected.',
    });
    await Promise.all([fetchDrafts(), fetchSubjects(), fetchStats(), onCatalogChanged()]);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-40 bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-bold truncate">
                GradeWise Admin Dashboard
              </div>
              <div className="text-[11px] text-slate-400 truncate hidden sm:block">
                {user.name} · {user.email} · Role: ADMIN
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToCalculator}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Main Calculator</span>
              <span className="sm:hidden">Site</span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-red-600/90 hover:bg-red-600 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Responsive Sub-Navigation Tabs */}
        <div className="bg-white border-b border-slate-200 text-slate-700">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'stats', label: 'Usage Statistics', icon: BarChart3 },
                { id: 'subjects', label: 'Subjects & Credits', icon: BookOpen },
                { id: 'catalog', label: 'Schemes & Branches', icon: Layers },
                { id: 'syllabus', label: 'Syllabus & Academic Info', icon: FileText },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-blue-700 text-blue-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {feedback && (
          <div
            role="status"
            className={`px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 rounded hover:bg-black/5"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB 1: USAGE STATISTICS */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                  Website Usage &amp; Database Overview
                </h1>
                <p className="text-xs sm:text-sm text-slate-600">
                  Live student activity metrics, saved semester counts, and syllabus catalog health.
                </p>
              </div>
              <button
                type="button"
                onClick={fetchStats}
                disabled={loadingStats}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg self-start sm:self-auto"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
                Refresh Statistics
              </button>
            </div>

            {stats && (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Registered Accounts</span>
                      <Users className="w-4 h-4 text-blue-700" />
                    </div>
                    <div className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
                      {stats.totalUsers}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {stats.totalStudents} Students · {stats.totalAdmins} Admin(s)
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Saved Semester Records</span>
                      <Database className="w-4 h-4 text-emerald-700" />
                    </div>
                    <div className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
                      {stats.totalSavedRecords}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {stats.activeSessions} active login session(s)
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Calculations &amp; Predictions</span>
                      <Activity className="w-4 h-4 text-indigo-700" />
                    </div>
                    <div className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
                      {stats.calculationsTotal + stats.predictionsTotal}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {stats.calculationsLast24h} in last 24h · {stats.subjectLookupsTotal} lookups
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>VTU Catalog Size</span>
                      <BookOpen className="w-4 h-4 text-amber-700" />
                    </div>
                    <div className="font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
                      {stats.totalSubjects}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {stats.totalSchemes} Schemes · {stats.totalBranches} Branches
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <section className="bg-white border border-slate-200 rounded-xl p-5">
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Most Queried VTU Schemes
                    </h2>
                    <div className="mt-4 space-y-3">
                      {stats.popularSchemes.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No scheme usage events recorded yet. Student lookups and calculations populate this chart.
                        </p>
                      ) : (
                        stats.popularSchemes.map((item) => {
                          const max = Math.max(1, stats.popularSchemes[0]?.count ?? 1);
                          return (
                            <div key={item.schemeId} className="space-y-1">
                              <div className="flex justify-between text-xs font-medium">
                                <span>{item.schemeId}</span>
                                <span className="font-mono text-slate-600">{item.count}</span>
                              </div>
                              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-blue-700 rounded-full"
                                  style={{ width: `${Math.max(6, (item.count / max) * 100)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </section>

                  <section className="bg-white border border-slate-200 rounded-xl p-5">
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Most Active Engineering Branches
                    </h2>
                    <div className="mt-4 space-y-3">
                      {stats.popularBranches.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No branch activity recorded yet.
                        </p>
                      ) : (
                        stats.popularBranches.map((item) => {
                          const max = Math.max(1, stats.popularBranches[0]?.count ?? 1);
                          return (
                            <div key={item.branchCode} className="space-y-1">
                              <div className="flex justify-between text-xs font-medium">
                                <span className="font-mono">{item.branchCode}</span>
                                <span className="font-mono text-slate-600">{item.count}</span>
                              </div>
                              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-emerald-600 rounded-full"
                                  style={{ width: `${Math.max(6, (item.count / max) * 100)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </section>
                </div>

                <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200">
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Recent Registered Accounts
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                          <th className="py-3 pl-5 pr-3">Name</th>
                          <th className="py-3 px-3">Email</th>
                          <th className="py-3 px-3">USN / ID</th>
                          <th className="py-3 px-3">Role</th>
                          <th className="py-3 px-3">Defaults</th>
                          <th className="py-3 pl-3 pr-5">Created</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {stats.recentUsers.map((u) => (
                          <tr key={u.id}>
                            <td className="py-2.5 pl-5 pr-3 font-medium text-slate-900">{u.name}</td>
                            <td className="py-2.5 px-3 text-slate-600">{u.email}</td>
                            <td className="py-2.5 px-3 font-mono">{u.usn}</td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded font-mono font-bold text-[11px] ${
                                  u.role === 'ADMIN'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {u.role}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-600">
                              {u.defaultScheme} · {u.defaultBranch}
                            </td>
                            <td className="py-2.5 pl-3 pr-5 font-mono text-slate-500">
                              {new Date(u.createdAt).toLocaleDateString()}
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
        )}

        {/* TAB 2: SUBJECTS & CREDITS MANAGER */}
        {activeTab === 'subjects' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                  Manage VTU Subjects, Codes &amp; Credits
                </h1>
                <p className="text-xs sm:text-sm text-slate-600">
                  Add, edit, or delete subjects per scheme, branch, semester, and cycle. Updates apply immediately to the calculator.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewSubjectModal}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg self-start sm:self-auto whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add New Subject
              </button>
            </div>

            {/* Filter Bar */}
            <section className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  VTU Scheme
                </label>
                <select
                  value={subjFilterScheme}
                  onChange={(e) => setSubjFilterScheme(e.target.value as 'ALL' | SchemeId)}
                  className="w-full h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="ALL">All Schemes</option>
                  {schemes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Branch
                </label>
                <select
                  value={subjFilterBranch}
                  onChange={(e) => setSubjFilterBranch(e.target.value)}
                  className="w-full h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="ALL">All Branches</option>
                  {branches.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Semester
                </label>
                <select
                  value={subjFilterSem}
                  onChange={(e) =>
                    setSubjFilterSem(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                  }
                  className="w-full h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="ALL">All Semesters</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                    <option key={sem} value={sem}>
                      Semester {sem}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Search Code / Name
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={subjSearch}
                    onChange={(e) => setSubjSearch(e.target.value)}
                    placeholder="e.g., BCS301 or Data"
                    className="w-full h-10 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </section>

            {/* Desktop Subjects Table */}
            <section className="hidden lg:block bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-500">
                <span>Showing {adminSubjects.length} subject(s)</span>
                {loadingSubjects && <span>Loading...</span>}
              </div>
              <div className="overflow-x-auto max-h-[600px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold z-10">
                    <tr>
                      <th className="py-3 pl-5 pr-2">Term</th>
                      <th className="py-3 px-2">Code</th>
                      <th className="py-3 px-2">Subject Name</th>
                      <th className="py-3 px-2">Category</th>
                      <th className="py-3 px-2 text-right">Credits</th>
                      <th className="py-3 px-2">Pattern &amp; Max Marks</th>
                      <th className="py-3 pl-2 pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {adminSubjects.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pl-5 pr-2 font-mono whitespace-nowrap">
                          {s.schemeId.replace('VTU_', '')} · {s.branchCode} S{s.semester}
                          {s.semester <= 2 && s.cycle && s.cycle !== 'ALL'
                            ? ` (${s.cycle === 'PHYSICS' ? 'P' : 'C'})`
                            : ''}
                        </td>
                        <td className="py-3 px-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                          {s.subjectCode}
                        </td>
                        <td className="py-3 px-2 font-medium text-slate-900">{s.subjectName}</td>
                        <td className="py-3 px-2 font-mono text-slate-600">{s.category}</td>
                        <td className="py-3 px-2 text-right font-mono font-bold">{s.credits}</td>
                        <td className="py-3 px-2 text-slate-600">
                          <div>{s.ciePattern}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            CIE {s.cieMax} (min {s.minCiePass}) · SEE {s.seeRawMax}-&gt;{s.seeMax}
                          </div>
                        </td>
                        <td className="py-3 pl-2 pr-5 text-right whitespace-nowrap">
                          {confirmDeleteSubjId === s.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeleteSubject(s.id)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSubjId(null)}
                                className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 rounded"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditSubjectModal(s)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSubjId(s.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Mobile Subject Cards */}
            <section className="lg:hidden space-y-3">
              <div className="text-xs text-slate-500">Showing {adminSubjects.length} subject(s)</div>
              {adminSubjects.map((s) => (
                <div
                  key={s.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-mono text-xs text-slate-500">
                        {s.schemeId.replace('VTU_', '')} · {s.branchCode} Sem {s.semester}
                        {s.semester <= 2 && s.cycle && s.cycle !== 'ALL' ? ` · ${s.cycle}` : ''}
                      </div>
                      <div className="font-mono text-sm font-bold text-slate-900 mt-0.5">
                        {s.subjectCode} · {s.credits} Cr
                      </div>
                      <div className="text-sm font-medium text-slate-800">{s.subjectName}</div>
                    </div>
                    <span className="font-mono text-[11px] bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                      {s.category}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {s.ciePattern} · CIE {s.cieMax} / SEE {s.seeRawMax}-&gt;{s.seeMax}
                  </div>
                  <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditSubjectModal(s)}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-blue-700 bg-blue-50 rounded-lg"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    {confirmDeleteSubjId === s.id ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteSubject(s.id)}
                        className="flex-1 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg"
                      >
                        Confirm Delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSubjId(s.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-2 text-xs font-semibold text-red-700 bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}

        {/* TAB 3: SCHEMES & BRANCHES MANAGER */}
        {activeTab === 'catalog' && (
          <div className="space-y-8">
            <section className="space-y-4">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                  Manage VTU Schemes (2025, 2022, 2021, 2018)
                </h1>
                <p className="text-xs sm:text-sm text-slate-600">
                  Update official portal links, academic batch notes, passing rules summaries, and CGPA notes shown across GradeWise.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {SCHEME_ORDER.map((id) => {
                  const sch = editingSchemes[id];
                  if (!sch) return null;
                  return (
                    <div
                      key={id}
                      className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded">
                          {sch.id}
                        </span>
                        <button
                          type="button"
                          disabled={savingSchemeId === id}
                          onClick={() => handleSaveScheme(id)}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg"
                        >
                          {savingSchemeId === id ? 'Saving...' : 'Save Scheme'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Scheme Name
                          </label>
                          <input
                            type="text"
                            value={sch.name}
                            onChange={(e) =>
                              setEditingSchemes((prev) => ({
                                ...prev,
                                [id]: { ...sch, name: e.target.value },
                              }))
                            }
                            className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Academic Batches
                          </label>
                          <input
                            type="text"
                            value={sch.academicYears}
                            onChange={(e) =>
                              setEditingSchemes((prev) => ({
                                ...prev,
                                [id]: { ...sch, academicYears: e.target.value },
                              }))
                            }
                            className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Official VTU Portal URL
                        </label>
                        <input
                          type="url"
                          value={sch.officialPortalUrl}
                          onChange={(e) =>
                            setEditingSchemes((prev) => ({
                              ...prev,
                              [id]: { ...sch, officialPortalUrl: e.target.value },
                            }))
                          }
                          className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Passing Rules Summary
                        </label>
                        <input
                          type="text"
                          value={sch.passingRulesSummary}
                          onChange={(e) =>
                            setEditingSchemes((prev) => ({
                              ...prev,
                              [id]: { ...sch, passingRulesSummary: e.target.value },
                            }))
                          }
                          className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Scheme Description
                        </label>
                        <textarea
                          rows={2}
                          value={sch.description}
                          onChange={(e) =>
                            setEditingSchemes((prev) => ({
                              ...prev,
                              [id]: { ...sch, description: e.target.value },
                            }))
                          }
                          className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Engineering Branches Manager */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Manage Engineering Branches
                </h2>
                <p className="text-xs text-slate-600">
                  Add new engineering branches, edit existing branch names/streams, or configure supported VTU schemes.
                </p>
              </div>

              <form
                onSubmit={handleSaveBranch}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">
                    {branchForm.isEdit ? `Edit Branch: ${branchForm.code}` : 'Add New Branch'}
                  </span>
                  {branchForm.isEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        setBranchForm({
                          isEdit: false,
                          code: '',
                          name: '',
                          stream: 'CSE Stream',
                          schemesSupported: ['VTU_2025', 'VTU_2022'],
                        })
                      }
                      className="text-xs font-semibold text-slate-600 hover:underline"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Branch Code
                    </label>
                    <input
                      type="text"
                      required
                      disabled={branchForm.isEdit}
                      value={branchForm.code}
                      onChange={(e) =>
                        setBranchForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))
                      }
                      placeholder="e.g., ICB or CSE"
                      className="w-full h-9 px-2.5 text-xs font-mono uppercase bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Full Branch Name
                    </label>
                    <input
                      type="text"
                      required
                      value={branchForm.name}
                      onChange={(e) => setBranchForm((prev) => ({ ...prev, name: e.target.value }))}
                      placeholder="e.g., CSE (IoT & Cyber Security)"
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      VTU Stream
                    </label>
                    <input
                      type="text"
                      required
                      value={branchForm.stream}
                      onChange={(e) =>
                        setBranchForm((prev) => ({ ...prev, stream: e.target.value }))
                      }
                      placeholder="e.g., CSE Stream"
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Supported Schemes:
                    </span>
                    {SCHEME_ORDER.map((sid) => {
                      const checked = branchForm.schemesSupported.includes(sid);
                      return (
                        <label
                          key={sid}
                          className="inline-flex items-center gap-1.5 text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setBranchForm((prev) => ({
                                ...prev,
                                schemesSupported: e.target.checked
                                  ? [...new Set([...prev.schemesSupported, sid])]
                                  : prev.schemesSupported.filter((x) => x !== sid),
                              }));
                            }}
                            className="rounded border-slate-300 text-blue-700"
                          />
                          <span className="font-mono">{sid.replace('VTU_', '')}</span>
                        </label>
                      );
                    })}
                  </div>
                  <button
                    type="submit"
                    disabled={savingBranch}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    {savingBranch
                      ? 'Saving...'
                      : branchForm.isEdit
                        ? 'Update Branch'
                        : 'Add Branch'}
                  </button>
                </div>
              </form>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2.5 pl-4 pr-2">Code</th>
                      <th className="py-2.5 px-2">Branch Name</th>
                      <th className="py-2.5 px-2">Stream</th>
                      <th className="py-2.5 px-2">Supported Schemes</th>
                      <th className="py-2.5 pl-2 pr-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {branches.map((b) => (
                      <tr key={b.code}>
                        <td className="py-2.5 pl-4 pr-2 font-mono font-bold text-slate-900">
                          {b.code}
                        </td>
                        <td className="py-2.5 px-2 font-medium text-slate-900">{b.name}</td>
                        <td className="py-2.5 px-2 text-slate-600">{b.stream}</td>
                        <td className="py-2.5 px-2 font-mono text-slate-600">
                          {b.schemesSupported.map((s) => s.replace('VTU_', '')).join(', ')}
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                          {confirmDeleteBranch === b.code ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeleteBranch(b.code)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBranch(null)}
                                className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 rounded"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setBranchForm({
                                    isEdit: true,
                                    code: b.code,
                                    name: b.name,
                                    stream: b.stream,
                                    schemesSupported: b.schemesSupported,
                                  })
                                }
                                className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 rounded"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBranch(b.code)}
                                className="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 rounded"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: SYLLABUS & ACADEMIC INFORMATION */}
        {activeTab === 'syllabus' && (
          <div className="space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900">
                  Syllabus Verification, Academic Notices &amp; Documents
                </h1>
                <p className="text-xs text-slate-600 mt-1">
                  Run automated VTU 2025 PDF validation, update semester verification notices, and manage official source circulars.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunAudit}
                disabled={runningAudit}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${runningAudit ? 'animate-spin' : ''}`} />
                {runningAudit ? 'Auditing vtu.ac.in...' : 'Run Live VTU 2025 Audit'}
              </button>
            </section>

            {/* Semester Verification & Academic Status Editor */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Update Semester Verification &amp; Academic Information
              </h2>
              <form onSubmit={handleSaveVerification} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Scheme
                    </label>
                    <select
                      value={verifForm.schemeId}
                      onChange={(e) =>
                        setVerifForm((p) => ({ ...p, schemeId: e.target.value as SchemeId }))
                      }
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {schemes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.shortName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Branch
                    </label>
                    <select
                      value={verifForm.branchCode}
                      onChange={(e) =>
                        setVerifForm((p) => ({ ...p, branchCode: e.target.value }))
                      }
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {branches.map((b) => (
                        <option key={b.code} value={b.code}>
                          {b.code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Semester
                    </label>
                    <select
                      value={verifForm.semester}
                      onChange={(e) =>
                        setVerifForm((p) => ({ ...p, semester: Number(e.target.value) }))
                      }
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                        <option key={sem} value={sem}>
                          Semester {sem}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Verification Status
                    </label>
                    <select
                      value={verifForm.status}
                      onChange={(e) =>
                        setVerifForm((p) => ({
                          ...p,
                          status: e.target.value as VerificationStatus,
                        }))
                      }
                      className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="VERIFIED">VERIFIED</option>
                      <option value="OFFICIAL_NOTICE_ONLY">OFFICIAL_NOTICE_ONLY</option>
                      <option value="NOT_YET_PUBLISHED">NOT_YET_PUBLISHED</option>
                      <option value="VERIFICATION_FAILED">VERIFICATION_FAILED</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Official PDF URL (required for VTU 2025 VERIFIED)
                    </label>
                    <input
                      type="url"
                      value={verifForm.officialPdfUrl}
                      onChange={(e) =>
                        setVerifForm((p) => ({ ...p, officialPdfUrl: e.target.value }))
                      }
                      placeholder="https://vtu.ac.in/pdf/..."
                      className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Official Notice / Draft URL
                    </label>
                    <input
                      type="url"
                      value={verifForm.officialNoticeUrl}
                      onChange={(e) =>
                        setVerifForm((p) => ({ ...p, officialNoticeUrl: e.target.value }))
                      }
                      placeholder="https://vtu.ac.in/wp-content/..."
                      className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      VTU Source Page URL
                    </label>
                    <input
                      type="url"
                      required
                      value={verifForm.officialSourcePageUrl}
                      onChange={(e) =>
                        setVerifForm((p) => ({ ...p, officialSourcePageUrl: e.target.value }))
                      }
                      className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Verification Reason / Student-Facing Academic Note
                  </label>
                  <input
                    type="text"
                    required
                    value={verifForm.verificationReason}
                    onChange={(e) =>
                      setVerifForm((p) => ({ ...p, verificationReason: e.target.value }))
                    }
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                >
                  Update Academic Verification Status
                </button>
              </form>
            </section>

            {/* Official Source Documents Manager */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Official Source Documents &amp; Circulars ({sourceDocuments.length})
              </h2>
              <form
                onSubmit={handleSaveDocument}
                className="p-4 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
              >
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Document Title
                  </label>
                  <input
                    type="text"
                    required
                    value={docForm.title}
                    onChange={(e) => setDocForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g., VTU 2025 Sem 5 Syllabus"
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Official PDF / Portal URL
                  </label>
                  <input
                    type="url"
                    required
                    value={docForm.url}
                    onChange={(e) => setDocForm((p) => ({ ...p, url: e.target.value }))}
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Scheme
                  </label>
                  <select
                    value={docForm.schemeId}
                    onChange={(e) =>
                      setDocForm((p) => ({ ...p, schemeId: e.target.value as SchemeId }))
                    }
                    className="w-full h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {schemes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shortName}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="h-9 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  Add Document
                </button>
              </form>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg max-h-[300px] overflow-y-auto">
                {sourceDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{doc.title}</div>
                      <div className="text-slate-500">
                        {doc.schemeId} · {doc.branchCode} · {doc.academicYearVersion} ·{' '}
                        <span className="font-mono font-semibold">{doc.verificationStatus}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                      >
                        Open
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDeleteDocument(doc.id)}
                        className="text-red-700 hover:underline font-semibold"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Batch Syllabus Staging & Draft Queue */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-bold text-slate-900">
                Batch Syllabus Import &amp; Draft Review Queue
              </h2>
              <form onSubmit={handleIngest} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={ingestForm.schemeId}
                    onChange={(e) =>
                      setIngestForm((p) => ({ ...p, schemeId: e.target.value as SchemeId }))
                    }
                    className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {schemes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shortName}
                      </option>
                    ))}
                  </select>
                  <select
                    value={ingestForm.branchCode}
                    onChange={(e) =>
                      setIngestForm((p) => ({ ...p, branchCode: e.target.value }))
                    }
                    className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {branches.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.code} — {b.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={ingestForm.semester}
                    onChange={(e) =>
                      setIngestForm((p) => ({ ...p, semester: Number(e.target.value) }))
                    }
                    className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                      <option key={sem} value={sem}>
                        Semester {sem}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={ingestForm.sourceTitle}
                    onChange={(e) =>
                      setIngestForm((p) => ({ ...p, sourceTitle: e.target.value }))
                    }
                    placeholder="Official Document Title"
                    className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <input
                    type="url"
                    required
                    value={ingestForm.sourceUrl}
                    onChange={(e) =>
                      setIngestForm((p) => ({ ...p, sourceUrl: e.target.value }))
                    }
                    placeholder="https://vtu.ac.in/..."
                    className="h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <textarea
                  rows={3}
                  required
                  value={ingestForm.rawContent}
                  onChange={(e) =>
                    setIngestForm((p) => ({ ...p, rawContent: e.target.value }))
                  }
                  className="w-full p-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg"
                />

                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  Stage Rows for Review
                </button>
              </form>

              {drafts.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2 pl-3 pr-2">Target</th>
                        <th className="py-2 px-2">Code &amp; Name</th>
                        <th className="py-2 px-2">Validation</th>
                        <th className="py-2 px-2">Status</th>
                        <th className="py-2 pl-2 pr-3 text-right">Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {drafts.map((d) => (
                        <tr key={d.id}>
                          <td className="py-2 pl-3 pr-2 font-mono whitespace-nowrap">
                            {d.schemeId} · {d.branchCode} S{d.semester}
                          </td>
                          <td className="py-2 px-2">
                            <span className="font-mono font-bold">{d.subjectCode}</span> —{' '}
                            {d.subjectName} ({d.credits} cr)
                          </td>
                          <td className="py-2 px-2">
                            {d.validationErrors.length === 0 ? (
                              <span className="text-emerald-700 font-medium">Valid</span>
                            ) : (
                              <span className="text-amber-700">
                                {d.validationErrors.join(' · ')}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2 font-semibold">{d.reviewStatus}</td>
                          <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap">
                            {d.reviewStatus === 'PENDING' && (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDraftAction(d.id, 'approve')}
                                  className="px-2 py-1 text-[11px] font-semibold text-white bg-emerald-700 rounded"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDraftAction(d.id, 'reject')}
                                  className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-semibold text-red-700 bg-red-50 rounded"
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
              )}
            </section>
          </div>
        )}
      </main>

      {/* ADD / EDIT SUBJECT MODAL */}
      {subjectModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="subject-modal-title"
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-lg max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="subject-modal-title" className="font-display text-base font-bold text-slate-900">
                {editingSubject
                  ? `Edit Subject: ${editingSubject.subjectCode}`
                  : 'Add New VTU Subject'}
              </h2>
              <button
                type="button"
                onClick={() => setSubjectModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSubject} className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Scheme</label>
                  <select
                    value={subjForm.schemeId}
                    onChange={(e) => {
                      const nextSch = e.target.value as SchemeId;
                      setSubjForm((p) => ({
                        ...p,
                        schemeId: nextSch,
                        sourceUrl:
                          schemes.find((s) => s.id === nextSch)?.officialPortalUrl ?? p.sourceUrl,
                      }));
                    }}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                  >
                    {schemes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.shortName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Branch</label>
                  <select
                    value={subjForm.branchCode}
                    onChange={(e) =>
                      setSubjForm((p) => ({ ...p, branchCode: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                  >
                    {branches.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.code} — {b.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Semester</label>
                  <select
                    value={subjForm.semester}
                    onChange={(e) => {
                      const sem = Number(e.target.value);
                      setSubjForm((p) => ({
                        ...p,
                        semester: sem,
                        cycle: sem > 2 ? 'ALL' : p.cycle === 'ALL' ? 'PHYSICS' : p.cycle,
                      }));
                    }}
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                      <option key={sem} value={sem}>
                        Semester {sem}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {subjForm.semester <= 2 && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    1st-Year Cycle (Sem 1 &amp; 2)
                  </label>
                  <select
                    value={subjForm.cycle}
                    onChange={(e) =>
                      setSubjForm((p) => ({
                        ...p,
                        cycle: e.target.value as 'ALL' | 'PHYSICS' | 'CHEMISTRY',
                      }))
                    }
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="PHYSICS">Physics Cycle (P-Cycle)</option>
                    <option value="CHEMISTRY">Chemistry Cycle (C-Cycle)</option>
                    <option value="ALL">Common to Both Cycles</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Subject Code
                  </label>
                  <input
                    type="text"
                    required
                    value={subjForm.subjectCode}
                    onChange={(e) =>
                      setSubjForm((p) => ({
                        ...p,
                        subjectCode: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder={subjForm.schemeId === 'VTU_2025' ? '1BCS401' : 'BCS301'}
                    className="w-full h-9 px-2.5 font-mono uppercase bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Subject Name
                  </label>
                  <input
                    type="text"
                    required
                    value={subjForm.subjectName}
                    onChange={(e) =>
                      setSubjForm((p) => ({ ...p, subjectName: e.target.value }))
                    }
                    placeholder="e.g., Operating Systems"
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Credits (0–20)</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    required
                    value={subjForm.credits}
                    onChange={(e) =>
                      setSubjForm((p) => ({ ...p, credits: Number(e.target.value) }))
                    }
                    className="w-full h-9 px-2.5 font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={subjForm.category}
                    onChange={(e) =>
                      setSubjForm((p) => ({
                        ...p,
                        category: e.target.value as CourseCategory,
                      }))
                    }
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Course Type</label>
                  <select
                    value={subjForm.courseType}
                    onChange={(e) =>
                      setSubjForm((p) => ({
                        ...p,
                        courseType: e.target.value as VtuSubject['courseType'],
                      }))
                    }
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                  >
                    {COURSE_TYPES.map((ct) => (
                      <option key={ct} value={ct}>
                        {ct}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Assessment Pattern
                </label>
                <select
                  value={subjForm.ciePattern}
                  onChange={(e) => {
                    const pat = e.target.value as AssessmentPattern;
                    setSubjForm((p) => ({
                      ...p,
                      ciePattern: pat,
                      ...getDefaultsForPattern(pat),
                    }));
                  }}
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                >
                  {PATTERNS.map((pat) => (
                    <option key={pat.value} value={pat.value}>
                      {pat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">CIE Max</label>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={subjForm.cieMax}
                    onChange={(e) =>
                      setSubjForm((p) => ({ ...p, cieMax: Number(e.target.value) }))
                    }
                    className="w-full h-8 px-2 font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">SEE Raw Max</label>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={subjForm.seeRawMax}
                    onChange={(e) =>
                      setSubjForm((p) => ({ ...p, seeRawMax: Number(e.target.value) }))
                    }
                    className="w-full h-8 px-2 font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Min CIE Pass</label>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={subjForm.minCiePass}
                    onChange={(e) =>
                      setSubjForm((p) => ({ ...p, minCiePass: Number(e.target.value) }))
                    }
                    className="w-full h-8 px-2 font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">Min SEE Raw Pass</label>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={subjForm.minSeeRawPass}
                    onChange={(e) =>
                      setSubjForm((p) => ({ ...p, minSeeRawPass: Number(e.target.value) }))
                    }
                    className="w-full h-8 px-2 font-mono bg-white border border-slate-300 rounded"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Source URL
                  </label>
                  <input
                    type="url"
                    required
                    value={subjForm.sourceUrl}
                    onChange={(e) =>
                      setSubjForm((p) => ({ ...p, sourceUrl: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Regulations Note
                  </label>
                  <input
                    type="text"
                    value={subjForm.regulationsNote}
                    onChange={(e) =>
                      setSubjForm((p) => ({ ...p, regulationsNote: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSubjectModalOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSubject}
                  className="px-4 py-2 font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg"
                >
                  {savingSubject
                    ? 'Saving...'
                    : editingSubject
                      ? 'Save Subject Changes'
                      : 'Add Subject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
