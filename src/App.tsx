import React from 'react';
import { TopBar } from './components/TopBar.tsx';
import type { ActiveTab } from './components/TopBar.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { OverviewSection } from './components/OverviewSection.tsx';
import { MarksCalculator } from './components/MarksCalculator.tsx';
import { TargetPredictor } from './components/TargetPredictor.tsx';
import { CgpaDashboard } from './components/CgpaDashboard.tsx';
import { CoverageAdminPanel } from './components/CoverageAdminPanel.tsx';
import { AdminLoginPage } from './components/AdminLoginPage.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import {
  calculateCumulativeCgpa,
  calculateSemesterSgpa,
  predictTargetSgpa,
} from './shared/vtuCalculator.ts';
import {
  buildAdditionalSkillLabSubject,
  getAdditionalSkillLabSlotFromId,
  VTU_BRANCHES,
  VTU_SCHEMES,
} from './shared/vtuSchemes.ts';
import type {
  BranchCode,
  CgpaSummary,
  FirstYearCycle,
  SavedSemesterRecord,
  SchemeId,
  SemesterCoverageRow,
  SourceDocument,
  StudentUser,
  SubjectMarkInput,
  VerificationHistoryEntry,
  VerificationStatus,
  VtuBranch,
  VtuScheme,
  VtuSubject,
} from './shared/types.ts';

function isAdminPathname(pathname: string): boolean {
  return /^\/admin(\/|$)/i.test(pathname);
}

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = React.useState<boolean>(() =>
    typeof window !== 'undefined' ? isAdminPathname(window.location.pathname) : false
  );
  const [activeTab, setActiveTab] = React.useState<ActiveTab>('overview');
  const [schemeId, setSchemeId] = React.useState<SchemeId>('VTU_2022');
  const [branchCode, setBranchCode] = React.useState<BranchCode>('ISE');
  const [semester, setSemester] = React.useState<number>(3);
  const [firstYearCycle, setFirstYearCycle] = React.useState<FirstYearCycle>('PHYSICS');

  const [schemesList, setSchemesList] = React.useState<VtuScheme[]>(() =>
    Object.values(VTU_SCHEMES)
  );
  const [branchesList, setBranchesList] = React.useState<VtuBranch[]>(VTU_BRANCHES);
  const [catalogRevision, setCatalogRevision] = React.useState<number>(0);

  const schemesMap = React.useMemo<Record<SchemeId, VtuScheme>>(() => {
    const map: Record<SchemeId, VtuScheme> = { ...VTU_SCHEMES };
    for (const s of schemesList) {
      map[s.id] = s;
    }
    return map;
  }, [schemesList]);

  const navigateTo = React.useCallback((path: string, tab?: ActiveTab) => {
    if (typeof window !== 'undefined' && window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setIsAdminRoute(isAdminPathname(path));
    if (tab) {
      setActiveTab(tab);
    }
  }, []);

  React.useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(isAdminPathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [subjects, setSubjects] = React.useState<VtuSubject[]>([]);
  const [loadingSubjects, setLoadingSubjects] = React.useState<boolean>(true);
  const [subjectLoadStatus, setSubjectLoadStatus] =
    React.useState<VerificationStatus>('VERIFIED');
  const [missingReason, setMissingReason] = React.useState<string | null>(null);
  const [subjectVerification, setSubjectVerification] = React.useState<{
    schemeYear: string;
    officialPdfUrl: string | null;
    officialSourcePageUrl: string;
    officialNoticeUrl: string | null;
    lastCheckedAt: string | null;
    verificationReason: string | null;
    checksPassed: string[];
    checksFailed: string[];
  }>({
    schemeYear: '2022 Scheme',
    officialPdfUrl: null,
    officialSourcePageUrl: 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
    officialNoticeUrl: null,
    lastCheckedAt: null,
    verificationReason: null,
    checksPassed: [],
    checksFailed: [],
  });

  // Keyed by `${schemeId}:${branchCode}:${semester}` -> subjectId -> SubjectMarkInput
  const [marksByTerm, setMarksByTerm] = React.useState<
    Record<string, Record<string, SubjectMarkInput>>
  >({});

  // Optional 1-credit VTU 2025 Additional Skill Lab slots shown per term (0..5)
  const [skillLabSlotsByTerm, setSkillLabSlotsByTerm] = React.useState<
    Record<string, number>
  >({});

  // Target SGPA predictor controls
  const [targetSgpa, setTargetSgpa] = React.useState<number>(8.5);
  const [lockEnteredSee, setLockEnteredSee] = React.useState<boolean>(true);

  // Auth & saved student records
  const [user, setUser] = React.useState<StudentUser | null>(null);
  const [authToken, setAuthToken] = React.useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = React.useState<boolean>(false);
  const [records, setRecords] = React.useState<SavedSemesterRecord[]>([]);
  const [cgpaSummary, setCgpaSummary] = React.useState<CgpaSummary>(() =>
    calculateCumulativeCgpa([])
  );
  const [loadingRecords, setLoadingRecords] = React.useState<boolean>(false);
  const [savingRecord, setSavingRecord] = React.useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = React.useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Coverage dashboard state
  const [coverage, setCoverage] = React.useState<SemesterCoverageRow[]>([]);
  const [coverageSummary, setCoverageSummary] = React.useState<{
    totalSubjects: number;
    totalCombinations: number;
    verifiedCombinations: number;
    noticeOnlyCombinations: number;
    notYetPublishedCombinations: number;
    failedCombinations: number;
    lastAuditAt: string | null;
    officialSourcePageUrl: string;
  }>({
    totalSubjects: 0,
    totalCombinations: 0,
    verifiedCombinations: 0,
    noticeOnlyCombinations: 0,
    notYetPublishedCombinations: 0,
    failedCombinations: 0,
    lastAuditAt: null,
    officialSourcePageUrl: 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
  });
  const [sourceDocuments, setSourceDocuments] = React.useState<SourceDocument[]>([]);
  const [verificationHistory, setVerificationHistory] = React.useState<
    VerificationHistoryEntry[]
  >([]);

  const termKey =
    semester <= 2
      ? `${schemeId}:${branchCode}:${semester}:${firstYearCycle}`
      : `${schemeId}:${branchCode}:${semester}`;
  const currentMarksMap = React.useMemo(
    () => marksByTerm[termKey] ?? {},
    [marksByTerm, termKey]
  );

  const supportsAdditionalSkillLabs =
    schemeId === 'VTU_2025' &&
    subjectLoadStatus === 'VERIFIED' &&
    subjects.length > 0 &&
    semester <= 6;

  const activeSkillLabCount = supportsAdditionalSkillLabs
    ? (skillLabSlotsByTerm[termKey] ?? 1)
    : 0;

  const effectiveSubjects = React.useMemo(() => {
    const baseSubjects = subjects.filter(
      (s) =>
        !s.subjectCode.includes('NSS') &&
        !s.subjectCode.includes('NSK') &&
        !s.subjectName.toLowerCase().includes('national service scheme')
    );
    if (!supportsAdditionalSkillLabs || activeSkillLabCount <= 0) {
      return baseSubjects;
    }
    const extra: VtuSubject[] = [];
    for (let slot = 1; slot <= activeSkillLabCount; slot++) {
      extra.push(buildAdditionalSkillLabSubject(schemeId, branchCode, semester, slot));
    }
    return [...baseSubjects, ...extra];
  }, [supportsAdditionalSkillLabs, activeSkillLabCount, subjects, schemeId, branchCode, semester]);

  const authHeaders = React.useCallback((): HeadersInit | undefined => {
    return authToken ? { Authorization: `Bearer ${authToken}` } : undefined;
  }, [authToken]);

  const fetchCoverage = React.useCallback(async () => {
    try {
      const [covRes, histRes] = await Promise.all([
        fetch('/api/vtu/coverage'),
        fetch('/api/vtu/verification/history?limit=120'),
      ]);
      if (covRes.ok) {
        const data = await covRes.json();
        setCoverage(data.coverage ?? []);
        if (data.summary) setCoverageSummary(data.summary);
        setSourceDocuments(data.sourceDocuments ?? []);
      }
      if (histRes.ok) {
        const hData = await histRes.json();
        setVerificationHistory(hData.history ?? []);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  const fetchSchemesAndBranches = React.useCallback(async () => {
    try {
      const res = await fetch('/api/vtu/schemes');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.schemes) && data.schemes.length > 0) {
          setSchemesList(data.schemes);
        }
        if (Array.isArray(data.branches) && data.branches.length > 0) {
          setBranchesList(data.branches);
        }
      }
    } catch {
      // ignore transient error
    }
  }, []);

  const refreshCatalog = React.useCallback(async () => {
    await Promise.all([fetchSchemesAndBranches(), fetchCoverage()]);
    setCatalogRevision((prev) => prev + 1);
  }, [fetchSchemesAndBranches, fetchCoverage]);

  React.useEffect(() => {
    const supported = branchesList.filter((b) => b.schemesSupported.includes(schemeId));
    if (supported.length > 0 && !supported.some((b) => b.code === branchCode)) {
      setBranchCode(supported[0].code);
    }
  }, [branchesList, schemeId, branchCode]);

  const fetchRecords = React.useCallback(
    async (tokenOverride?: string | null) => {
      setLoadingRecords(true);
      try {
        const tok = tokenOverride !== undefined ? tokenOverride : authToken;
        const res = await fetch('/api/records', {
          headers: tok ? { Authorization: `Bearer ${tok}` } : undefined,
        });
        if (res.ok) {
          const data = await res.json();
          setRecords(data.records ?? []);
          setCgpaSummary(data.cgpaSummary ?? calculateCumulativeCgpa([]));
        }
      } finally {
        setLoadingRecords(false);
      }
    },
    [authToken]
  );

  const fetchMe = React.useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { headers: authHeaders() });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user ?? null);
        if (data.user) {
          await fetchRecords();
        } else {
          setRecords([]);
          setCgpaSummary(calculateCumulativeCgpa([]));
        }
      }
    } catch {
      // ignore
    }
  }, [authHeaders, fetchRecords]);

  React.useEffect(() => {
    fetchMe();
    fetchSchemesAndBranches();
    fetchCoverage();
  }, [fetchMe, fetchSchemesAndBranches, fetchCoverage]);

  React.useEffect(() => {
    let cancelled = false;
    setLoadingSubjects(true);
    setSaveFeedback(null);
    const cycleQuery = semester <= 2 ? `&cycle=${encodeURIComponent(firstYearCycle)}` : '';
    fetch(
      `/api/vtu/subjects?schemeId=${encodeURIComponent(
        schemeId
      )}&branchCode=${encodeURIComponent(branchCode)}&semester=${semester}${cycleQuery}`
    )
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setSubjects(data.subjects ?? []);
        setSubjectLoadStatus((data.status ?? 'VERIFIED') as VerificationStatus);
        setMissingReason(data.missingReason ?? null);
        setSubjectVerification({
          schemeYear: data.schemeYear ?? `${schemeId.replace('VTU_', '')} Scheme`,
          officialPdfUrl: data.officialPdfUrl ?? null,
          officialSourcePageUrl:
            data.officialSourcePageUrl ?? 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
          officialNoticeUrl: data.officialNoticeUrl ?? null,
          lastCheckedAt: data.lastCheckedAt ?? null,
          verificationReason: data.verificationReason ?? data.missingReason ?? null,
          checksPassed: data.checksPassed ?? [],
          checksFailed: data.checksFailed ?? [],
        });
      })
      .catch(() => {
        if (!cancelled) {
          setSubjects([]);
          setSubjectLoadStatus('VERIFICATION_FAILED');
          setMissingReason('Failed to load subjects from server.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSubjects(false);
      });
    return () => {
      cancelled = true;
    };
  }, [schemeId, branchCode, semester, firstYearCycle, catalogRevision]);

  const handleChangeSelection = (
    nextScheme: SchemeId,
    nextBranch: BranchCode,
    nextSem: number,
    nextCycle?: FirstYearCycle
  ) => {
    setSchemeId(nextScheme);
    setBranchCode(nextBranch);
    setSemester(nextSem);
    if (nextCycle) {
      setFirstYearCycle(nextCycle);
    }
    setSaveFeedback(null);
  };

  const handleUpdateMark = (subjectId: string, patch: Partial<SubjectMarkInput>) => {
    setMarksByTerm((prev) => {
      const existingTerm = prev[termKey] ?? {};
      const existingSubj = existingTerm[subjectId] ?? { subjectId };
      return {
        ...prev,
        [termKey]: {
          ...existingTerm,
          [subjectId]: { ...existingSubj, ...patch },
        },
      };
    });
  };

  const handleAddSkillLab = () => {
    if (!supportsAdditionalSkillLabs) return;
    setSkillLabSlotsByTerm((prev) => {
      const curr = prev[termKey] ?? 1;
      if (curr >= 5) return prev;
      return { ...prev, [termKey]: curr + 1 };
    });
  };

  const handleRemoveSkillLab = () => {
    if (!supportsAdditionalSkillLabs) return;
    const curr = skillLabSlotsByTerm[termKey] ?? 1;
    if (curr <= 0) return;
    const removedId = `VTU_2025_SKILL_LAB_${curr}`;
    setSkillLabSlotsByTerm((prev) => ({ ...prev, [termKey]: curr - 1 }));
    setMarksByTerm((prev) => {
      const existingTerm = prev[termKey];
      if (!existingTerm || !(removedId in existingTerm)) return prev;
      const nextTerm = { ...existingTerm };
      delete nextTerm[removedId];
      return { ...prev, [termKey]: nextTerm };
    });
  };

  const handleFillSampleMarks = () => {
    const sample: Record<string, SubjectMarkInput> = {};
    effectiveSubjects.forEach((s, idx) => {
      if (
        s.ciePattern === 'THEORY_50_50_STANDARD' ||
        s.ciePattern === 'THEORY_50_50_MCQ'
      ) {
        sample[s.id] = {
          subjectId: s.id,
          cie1: idx === 0 ? 40 : Math.min(s.cie1Max, 38 + (idx % 4) * 3),
          cie2: idx === 0 ? 44 : Math.min(s.cie2Max, 40 + (idx % 3) * 3),
          assignment: idx === 0 ? 23 : Math.min(s.assignmentMax, 21 + (idx % 4)),
          seeRaw:
            s.seeRawMax === 50
              ? 41
              : idx === 0
                ? 80
                : Math.min(s.seeRawMax, 72 + (idx % 5) * 4),
        };
      } else if (s.ciePattern === 'THEORY_40_60_2018') {
        sample[s.id] = {
          subjectId: s.id,
          cie1: 25,
          cie2: 27,
          assignment: 9,
          seeRaw: 76,
        };
      } else if (s.ciePattern === 'LAB_50_50' || s.ciePattern === 'LAB_40_60_2018') {
        sample[s.id] = {
          subjectId: s.id,
          directCie: s.cieMax === 40 ? 36 : 45,
          seeRaw: 84,
        };
      } else if (s.ciePattern === 'SKILL_LAB_50_50' || s.ciePattern === 'PROJECT_50_50') {
        sample[s.id] = {
          subjectId: s.id,
          directCie: 44,
          seeRaw: 42,
        };
      } else {
        // CIE_ONLY_100 or NCMC_ZERO_CREDIT
        sample[s.id] = {
          subjectId: s.id,
          directCie: 88,
        };
      }
    });
    setMarksByTerm((prev) => ({ ...prev, [termKey]: sample }));
  };

  const handleClearMarks = () => {
    setMarksByTerm((prev) => ({ ...prev, [termKey]: {} }));
  };

  const semesterSummary = React.useMemo(
    () => calculateSemesterSgpa(effectiveSubjects, currentMarksMap),
    [effectiveSubjects, currentMarksMap]
  );

  const targetPrediction = React.useMemo(
    () => predictTargetSgpa(effectiveSubjects, currentMarksMap, targetSgpa, lockEnteredSee),
    [effectiveSubjects, currentMarksMap, targetSgpa, lockEnteredSee]
  );

  const handleAuthenticated = async (loggedUser: StudentUser, token: string) => {
    setUser(loggedUser);
    setAuthToken(token);
    await fetchRecords(token);
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
    setUser(null);
    setAuthToken(null);
    setRecords([]);
    setCgpaSummary(calculateCumulativeCgpa([]));
  };

  const handleSaveSemester = async (academicTermLabel: string) => {
    setSavingRecord(true);
    setSaveFeedback(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await fetch('/api/records', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          schemeId,
          branchCode,
          semester,
          cycle: semester <= 2 ? firstYearCycle : null,
          academicTermLabel,
          marks: currentMarksMap,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveFeedback({
          type: 'error',
          text: data.error ?? 'Failed to save semester record.',
        });
      } else {
        await fetchRecords();
        const cycleLabel =
          semester <= 2
            ? firstYearCycle === 'CHEMISTRY'
              ? ' (Chemistry Cycle)'
              : ' (Physics Cycle)'
            : '';
        setSaveFeedback({
          type: 'success',
          text: `Saved ${branchCode} Semester ${semester}${cycleLabel} (SGPA ${data.record.sgpa.toFixed(
            2
          )}). Cumulative CGPA is now ${data.cgpaSummary.cgpa.toFixed(2)}.`,
        });
      }
    } catch {
      setSaveFeedback({ type: 'error', text: 'Network error while saving record.' });
    } finally {
      setSavingRecord(false);
    }
  };

  const handleLoadRecordIntoCalculator = (record: SavedSemesterRecord) => {
    const recCycle: FirstYearCycle = record.cycle ?? 'PHYSICS';
    const key =
      record.semester <= 2
        ? `${record.schemeId}:${record.branchCode}:${record.semester}:${recCycle}`
        : `${record.schemeId}:${record.branchCode}:${record.semester}`;
    const maxSkillSlot = Object.keys(record.marks ?? {}).reduce((max, id) => {
      const slot = getAdditionalSkillLabSlotFromId(id);
      return slot !== null && slot > max ? slot : max;
    }, 0);
    if (maxSkillSlot > 0) {
      setSkillLabSlotsByTerm((prev) => ({
        ...prev,
        [key]: Math.max(prev[key] ?? 1, maxSkillSlot),
      }));
    }
    setMarksByTerm((prev) => ({ ...prev, [key]: record.marks }));
    setSchemeId(record.schemeId);
    setBranchCode(record.branchCode);
    setSemester(record.semester);
    if (record.semester <= 2) {
      setFirstYearCycle(recCycle);
    }
    setActiveTab('calculator');
  };

  const handleDeleteRecord = async (recordId: string) => {
    const res = await fetch(`/api/records/${encodeURIComponent(recordId)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    if (res.ok) {
      await fetchRecords();
    }
  };

  const handleAdminAuthenticated = async (loggedUser: StudentUser, token: string) => {
    setUser(loggedUser);
    setAuthToken(token);
    await fetchRecords(token);
    navigateTo('/admin');
  };

  if (isAdminRoute) {
    if (user?.role === 'ADMIN') {
      return (
        <AdminDashboard
          user={user}
          authToken={authToken}
          schemes={schemesList}
          branches={branchesList}
          sourceDocuments={sourceDocuments}
          onCatalogChanged={refreshCatalog}
          onBackToCalculator={() => navigateTo('/', 'calculator')}
          onLogout={async () => {
            await handleLogout();
            navigateTo('/admin/login');
          }}
        />
      );
    }

    return (
      <AdminLoginPage
        user={user}
        authToken={authToken}
        onAuthenticated={handleAdminAuthenticated}
        onLogout={handleLogout}
        onBackToCalculator={() => navigateTo('/', 'overview')}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        onOpenAdmin={() => navigateTo('/admin')}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === 'overview' && (
          <OverviewSection
            selectedScheme={schemeId}
            selectedBranch={branchCode}
            selectedSemester={semester}
            firstYearCycle={firstYearCycle}
            schemesMap={schemesMap}
            branches={branchesList}
            onChangeSelection={handleChangeSelection}
            onChangeCycle={setFirstYearCycle}
            onLaunchCalculator={() => setActiveTab('calculator')}
            onOpenPredictor={() => setActiveTab('predictor')}
            onOpenCoverage={() => setActiveTab('coverage')}
            coverageStats={coverageSummary}
          />
        )}

        {activeTab === 'calculator' && (
          <MarksCalculator
            schemeId={schemeId}
            branchCode={branchCode}
            semester={semester}
            firstYearCycle={firstYearCycle}
            schemesMap={schemesMap}
            branches={branchesList}
            onChangeSelection={handleChangeSelection}
            onChangeCycle={setFirstYearCycle}
            subjects={effectiveSubjects}
            loadingSubjects={loadingSubjects}
            subjectLoadStatus={subjectLoadStatus}
            missingReason={missingReason}
            verificationInfo={subjectVerification}
            marksMap={currentMarksMap}
            onUpdateMark={handleUpdateMark}
            onFillSampleMarks={handleFillSampleMarks}
            onClearMarks={handleClearMarks}
            supportsAdditionalSkillLabs={supportsAdditionalSkillLabs}
            activeSkillLabCount={activeSkillLabCount}
            onAddSkillLab={handleAddSkillLab}
            onRemoveSkillLab={handleRemoveSkillLab}
            summary={semesterSummary}
            user={user}
            onOpenAuth={() => setAuthModalOpen(true)}
            onSaveSemester={handleSaveSemester}
            savingRecord={savingRecord}
            saveFeedback={saveFeedback}
            onGoToPredictor={() => setActiveTab('predictor')}
            onGoToCoverage={() => setActiveTab('coverage')}
          />
        )}

        {activeTab === 'predictor' && (
          <TargetPredictor
            schemeId={schemeId}
            branchCode={branchCode}
            semester={semester}
            firstYearCycle={firstYearCycle}
            schemesMap={schemesMap}
            subjects={effectiveSubjects}
            targetSgpa={targetSgpa}
            onChangeTargetSgpa={setTargetSgpa}
            lockEnteredSee={lockEnteredSee}
            onToggleLockEnteredSee={setLockEnteredSee}
            prediction={targetPrediction}
            onGoToCalculator={() => setActiveTab('calculator')}
          />
        )}

        {activeTab === 'cgpa' && (
          <CgpaDashboard
            user={user}
            onOpenAuth={() => setAuthModalOpen(true)}
            records={records}
            cgpaSummary={cgpaSummary}
            schemesMap={schemesMap}
            loading={loadingRecords}
            onLoadRecordIntoCalculator={handleLoadRecordIntoCalculator}
            onDeleteRecord={handleDeleteRecord}
            onGoToCalculator={() => setActiveTab('calculator')}
          />
        )}

        {activeTab === 'coverage' && (
          <CoverageAdminPanel
            coverage={coverage}
            summary={coverageSummary}
            sourceDocuments={sourceDocuments}
            verificationHistory={verificationHistory}
            schemesMap={schemesMap}
            branches={branchesList}
            user={user}
            authToken={authToken}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenAdmin={() => navigateTo(user?.role === 'ADMIN' ? '/admin' : '/admin/login')}
            onRefreshCoverage={refreshCatalog}
            onSelectCombination={(s, b, sem) => {
              handleChangeSelection(s, b, sem);
              setActiveTab('calculator');
            }}
            onUserUpdated={fetchMe}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            GradeWise · Built for VTU Engineering Students across Karnataka
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://vtu.ac.in/en/b-e-scheme-syllabus/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-slate-800 hover:underline"
            >
              Official VTU Scheme &amp; Syllabus Portal
            </a>
            <button
              type="button"
              onClick={() => setActiveTab('coverage')}
              className="hover:text-slate-800 hover:underline"
            >
              Database Coverage
            </button>
            <button
              type="button"
              onClick={() => navigateTo(user?.role === 'ADMIN' ? '/admin' : '/admin/login')}
              className="hover:text-slate-800 hover:underline font-medium"
            >
              {user?.role === 'ADMIN' ? 'Admin Dashboard' : 'Admin Portal'}
            </button>
          </div>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        schemesMap={schemesMap}
        branches={branchesList}
      />
    </div>
  );
}
