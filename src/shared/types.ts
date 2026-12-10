export type SchemeId = 'VTU_2025' | 'VTU_2022' | 'VTU_2021' | 'VTU_2018';

export type BranchCode =
  | 'CSE'
  | 'ISE'
  | 'AIML'
  | 'AIDS'
  | 'ECE'
  | 'EEE'
  | 'ME'
  | 'CV'
  | (string & {});

export type AssessmentPattern =
  | 'THEORY_50_50_STANDARD' // CIE1(/50) + CIE2(/50) -> avg/2 (/25) + Assignment(/25) = Final CIE(/50); Raw SEE(/100) -> Scaled SEE(/50)
  | 'THEORY_50_50_MCQ' // CIE1(/50) + CIE2(/50) -> /25 + Assignment(/25) = Final CIE(/50); Raw SEE(/50) -> Scaled SEE(/50)
  | 'LAB_50_50' // Lab CIE(/50); Practical Raw SEE(/100) -> Scaled SEE(/50)
  | 'SKILL_LAB_50_50' // 1-Credit Skill Lab: CIE(/50, min 20); External Exam Raw SEE(/50, 1:1 direct, min 18); Total 100 (min 40)
  | 'PROJECT_50_50' // Project CIE(/50); Viva/SEE(/50)
  | 'CIE_ONLY_100' // 100% CIE evaluated (Social Connect / Internship / Audit)
  | 'NCMC_ZERO_CREDIT' // 0-credit mandatory course (PP/NP)
  | 'THEORY_40_60_2018' // CIE1(/30) + CIE2(/30) -> avg + Assignment(/10) = Final CIE(/40); Raw SEE(/100) -> Scaled SEE(/60)
  | 'LAB_40_60_2018'; // Lab CIE(/40); Raw SEE(/100) -> Scaled SEE(/60)

export type CourseCategory =
  | 'ASC'
  | 'BSC'
  | 'ESC'
  | 'PCC'
  | 'IPCC'
  | 'PCCL'
  | 'PEC'
  | 'OEC'
  | 'AEC'
  | 'SEC'
  | 'PLC'
  | 'ETC'
  | 'PROJ'
  | 'INT'
  | 'HSMC'
  | 'NCMC';

export type FirstYearCycle = 'PHYSICS' | 'CHEMISTRY';

export type VerificationStatus =
  | 'VERIFIED'
  | 'OFFICIAL_NOTICE_ONLY'
  | 'NOT_YET_PUBLISHED'
  | 'VERIFICATION_FAILED';

export interface GradeBoundary {
  grade: string;
  label: string;
  minTotal: number;
  maxTotal: number;
  gradePoint: number;
  passing: boolean;
}

export interface VtuScheme {
  id: SchemeId;
  name: string;
  shortName: string;
  academicYears: string;
  description: string;
  officialPortalUrl: string;
  gradeScale: GradeBoundary[];
  cgpaFormulaNote: string;
  passingRulesSummary: string;
}

export interface VtuBranch {
  code: BranchCode;
  name: string;
  stream: string;
  schemesSupported: SchemeId[];
}

export interface SourceDocument {
  id: string;
  title: string;
  url: string;
  schemeId: SchemeId;
  branchCode: BranchCode | 'COMMON';
  academicYearVersion: string;
  retrievedDate: string;
  verificationStatus: VerificationStatus;
}

export interface VtuSubject {
  id: string;
  schemeId: SchemeId;
  branchCode: BranchCode;
  semester: number;
  cycle?: 'ALL' | FirstYearCycle;
  subjectCode: string;
  subjectName: string;
  category: CourseCategory;
  credits: number;
  courseType:
    | 'Theory'
    | 'Integrated (IPCC)'
    | 'Laboratory'
    | 'Project / Internship'
    | 'Ability Enhancement'
    | 'Mandatory Non-Credit';
  cieMax: number;
  ciePattern: AssessmentPattern;
  cie1Max: number;
  cie2Max: number;
  assignmentMax: number;
  seeMax: number;
  seeRawMax: number;
  seeScalingRule: string;
  minCiePass: number;
  minSeeRawPass: number;
  minTotalPass: number;
  regulationsNote: string;
  sourceDocId: string;
  sourceUrl: string;
  verificationStatus: VerificationStatus;
  isOptionalAdditional?: boolean;
}

export interface SubjectMarkInput {
  subjectId: string;
  cie1?: number | null;
  cie2?: number | null;
  assignment?: number | null;
  directCie?: number | null;
  seeRaw?: number | null;
  absentSee?: boolean;
}

export interface SubjectCalculationResult {
  subject: VtuSubject;
  input: SubjectMarkInput;
  cieAverage: number | null;
  scaledCie: number | null;
  finalCie: number;
  scaledSee: number;
  finalTotal: number;
  letterGrade: string;
  gradePoint: number;
  creditPoints: number;
  passedCie: boolean;
  passedSee: boolean;
  passedOverall: boolean;
  status: 'PENDING' | 'PASS' | 'FAIL_CIE' | 'FAIL_SEE' | 'FAIL_TOTAL' | 'PP' | 'NP';
  breakdownSteps: string[];
  validationWarnings: string[];
}

export interface SemesterCalculationSummary {
  schemeId: SchemeId;
  branchCode: BranchCode;
  semester: number;
  subjects: SubjectCalculationResult[];
  sgpa: number;
  totalApplicableCredits: number;
  totalEarnedCredits: number;
  totalWeightedPoints: number;
  totalMarksObtained: number;
  totalMaxMarks: number;
  percentageEquivalent: number;
  passedAll: boolean;
  failedCount: number;
  hasAnyMarks: boolean;
  enteredCount: number;
  pendingCount: number;
}

export interface TargetSubjectPlan {
  subject: VtuSubject;
  currentFinalCie: number;
  currentSeeRaw: number | null;
  isSeeLocked: boolean;
  minSeeToPass: number | null;
  requiredSeeRaw: number | null;
  requiredScaledSee: number | null;
  projectedTotal: number | null;
  projectedGrade: string;
  projectedGradePoint: number;
  nextGradeLabel: string | null;
  nextGradeSeeRaw: number | null;
  achievableMaxGrade: string;
  achievableMaxGp: number;
  priorityScore: number;
  priorityTier: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'LOCKED';
  explanation: string;
}

export interface TargetSgpaPredictionResult {
  targetSgpa: number;
  isAchievable: boolean;
  isImpossible: boolean;
  currentProjectedSgpa: number;
  minAchievableSgpa: number;
  maxAchievableSgpa: number;
  predictedSgpa: number;
  totalCredits: number;
  requiredWeightedPoints: number;
  predictedWeightedPoints: number;
  summaryMessage: string;
  subjectPlans: TargetSubjectPlan[];
}

export interface SavedSemesterRecord {
  id: string;
  studentId: string;
  schemeId: SchemeId;
  branchCode: BranchCode;
  semester: number;
  cycle?: FirstYearCycle | null;
  academicTermLabel: string;
  marks: Record<string, SubjectMarkInput>;
  sgpa: number;
  totalCredits: number;
  totalWeightedPoints: number;
  passedAll: boolean;
  updatedAt: string;
}

export interface CgpaSummary {
  cgpa: number;
  percentage: number;
  classification: string;
  totalCredits: number;
  totalWeightedPoints: number;
  semestersCount: number;
  semesters: SavedSemesterRecord[];
}

export interface SemesterCoverageRow {
  schemeId: SchemeId;
  schemeName: string;
  schemeYear: string;
  branchCode: BranchCode;
  branchName: string;
  semester: number;
  subjectsFound: number;
  totalCredits: number;
  verifiedCount: number;
  sourceVerified: boolean;
  status: VerificationStatus;
  officialPdfUrl: string | null;
  officialSourcePageUrl: string;
  officialNoticeUrl?: string | null;
  lastCheckedAt: string;
  verificationReason: string;
  checksPassed: string[];
  checksFailed: string[];
  missingNote?: string;
}

export interface VerificationRecord {
  schemeId: SchemeId;
  schemeYear: string;
  branchCode: BranchCode;
  semester: number;
  status: VerificationStatus;
  officialPdfUrl: string | null;
  officialSourcePageUrl: string;
  officialNoticeUrl: string | null;
  lastCheckedAt: string;
  verificationReason: string;
  checksPassed: string[];
  checksFailed: string[];
}

export interface VerificationHistoryEntry {
  id: string;
  schemeId: SchemeId;
  branchCode: BranchCode;
  semester: number;
  previousStatus: VerificationStatus | null;
  newStatus: VerificationStatus;
  officialPdfUrl: string | null;
  officialSourcePageUrl: string;
  checkedAt: string;
  reason: string;
  triggerType: 'STARTUP_AUDIT' | 'SCHEDULED_RECHECK' | 'MANUAL_RECHECK' | 'PDF_VALIDATION';
}

export interface SyllabusDraftItem {
  id: string;
  schemeId: SchemeId;
  branchCode: BranchCode;
  semester: number;
  subjectCode: string;
  subjectName: string;
  category: CourseCategory;
  credits: number;
  ciePattern: AssessmentPattern;
  sourceTitle: string;
  sourceUrl: string;
  duplicateOfId: string | null;
  validationErrors: string[];
  reviewStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

export interface StudentUser {
  id: string;
  name: string;
  email: string;
  usn: string;
  role: 'STUDENT' | 'ADMIN';
  defaultScheme: SchemeId;
  defaultBranch: BranchCode;
}

export interface AdminUsageStats {
  totalUsers: number;
  totalStudents: number;
  totalAdmins: number;
  activeSessions: number;
  totalSavedRecords: number;
  totalSubjects: number;
  totalSchemes: number;
  totalBranches: number;
  totalSourceDocuments: number;
  pendingDrafts: number;
  calculationsLast24h: number;
  calculationsTotal: number;
  predictionsTotal: number;
  subjectLookupsTotal: number;
  recordsSavedEventsTotal: number;
  popularSchemes: Array<{ schemeId: string; count: number }>;
  popularBranches: Array<{ branchCode: string; count: number }>;
  recentUsers: Array<{
    id: string;
    name: string;
    email: string;
    usn: string;
    role: 'STUDENT' | 'ADMIN';
    defaultScheme: string;
    defaultBranch: string;
    createdAt: string;
  }>;
}

