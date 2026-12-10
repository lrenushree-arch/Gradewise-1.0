import type { BranchCode, GradeBoundary, SchemeId, VtuBranch, VtuScheme, VtuSubject } from './types.ts';

export const VTU_SKILL_LAB_OFFICIAL_URL =
  'https://vtu.ac.in/en/university-approved-skill-labs-in-affiliated-colleges/';

export function buildAdditionalSkillLabSubject(
  schemeId: SchemeId,
  branchCode: BranchCode,
  semester: number,
  slotIndex: number
): VtuSubject {
  const safeSlot = Math.max(1, Math.min(5, Math.floor(slotIndex)));
  return {
    id: `VTU_2025_SKILL_LAB_${safeSlot}`,
    schemeId,
    branchCode,
    semester,
    cycle: 'ALL',
    subjectCode: `1BSKL0${safeSlot}`,
    subjectName: `Additional Skill Lab #${safeSlot} (30-Hr · External Exam)`,
    category: 'SEC',
    credits: 1,
    courseType: 'Laboratory',
    cieMax: 50,
    ciePattern: 'SKILL_LAB_50_50',
    cie1Max: 0,
    cie2Max: 0,
    assignmentMax: 0,
    seeMax: 50,
    seeRawMax: 50,
    seeScalingRule: 'Skill Lab External Exam (SEE) conducted for 50 marks (1:1 direct, min 18)',
    minCiePass: 20,
    minSeeRawPass: 18,
    minTotalPass: 40,
    regulationsNote:
      'VTU 2025 Scheme (phycyc.pdf / chemcyc.pdf): Students must complete 5 offline 1-credit Skill Labs (30 hrs each) before 7th semester. CIE 50 (min 20) + External SEE 50 (min 18) = 100 (min 40).',
    sourceDocId: 'DOC_VTU_2025_SKILL_LABS',
    sourceUrl: VTU_SKILL_LAB_OFFICIAL_URL,
    verificationStatus: 'VERIFIED',
    isOptionalAdditional: true,
  };
}

export function getAdditionalSkillLabSlotFromId(subjectId: string): number | null {
  const m = /^VTU_2025_SKILL_LAB_([1-5])$/.exec(subjectId);
  return m ? Number(m[1]) : null;
}

export const VTU_STANDARD_10_POINT_SCALE: GradeBoundary[] = [
  { grade: 'O', label: 'Outstanding', minTotal: 90, maxTotal: 100, gradePoint: 10, passing: true },
  { grade: 'A+', label: 'Excellent', minTotal: 80, maxTotal: 89, gradePoint: 9, passing: true },
  { grade: 'A', label: 'Very Good', minTotal: 70, maxTotal: 79, gradePoint: 8, passing: true },
  { grade: 'B+', label: 'Good', minTotal: 60, maxTotal: 69, gradePoint: 7, passing: true },
  { grade: 'B', label: 'Above Average', minTotal: 55, maxTotal: 59, gradePoint: 6, passing: true },
  { grade: 'C', label: 'Average', minTotal: 50, maxTotal: 54, gradePoint: 5, passing: true },
  { grade: 'P', label: 'Pass', minTotal: 40, maxTotal: 49, gradePoint: 4, passing: true },
  { grade: 'F', label: 'Fail', minTotal: 0, maxTotal: 39, gradePoint: 0, passing: false },
];

export const VTU_2018_CBCS_SCALE: GradeBoundary[] = [
  { grade: 'S', label: 'Outstanding', minTotal: 90, maxTotal: 100, gradePoint: 10, passing: true },
  { grade: 'A', label: 'Excellent', minTotal: 80, maxTotal: 89, gradePoint: 9, passing: true },
  { grade: 'B', label: 'Very Good', minTotal: 70, maxTotal: 79, gradePoint: 8, passing: true },
  { grade: 'C', label: 'Good', minTotal: 60, maxTotal: 69, gradePoint: 7, passing: true },
  { grade: 'D', label: 'Above Average', minTotal: 50, maxTotal: 59, gradePoint: 6, passing: true },
  { grade: 'E', label: 'Pass', minTotal: 40, maxTotal: 49, gradePoint: 4, passing: true },
  { grade: 'F', label: 'Fail', minTotal: 0, maxTotal: 39, gradePoint: 0, passing: false },
];

export const VTU_SCHEMES: Record<SchemeId, VtuScheme> = {
  VTU_2025: {
    id: 'VTU_2025',
    name: 'VTU 2025 Scheme (OBCS / NCrF)',
    shortName: '2025 Scheme',
    academicYears: '2025–26 Batch Onwards',
    description:
      'National Credit Framework (NCrF) aligned VTU curriculum featuring stream-specific Applied Math/Science cycles in Year 1 and updated 1B-prefixed courses.',
    officialPortalUrl: 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
    gradeScale: VTU_STANDARD_10_POINT_SCALE,
    cgpaFormulaNote: 'CGPA = Σ(Credits × Grade Points) / Σ(Credits); Percentage = (CGPA - 0.75) × 10',
    passingRulesSummary: 'Minimum 40% in CIE (20/50), 35% in SEE (18/50 scaled), and 40% aggregate (40/100).',
  },
  VTU_2022: {
    id: 'VTU_2022',
    name: 'VTU 2022 Scheme (CBCS / OBE)',
    shortName: '2022 Scheme',
    academicYears: '2022–2024 Admitted Batches',
    description:
      'Outcome-Based Education curriculum with 50:50 CIE/SEE weightage, Integrated Professional Core Courses (IPCC), Skill Enhancement Labs, and flexible 7th/8th-semester internships.',
    officialPortalUrl: 'https://vtu.ac.in/en/ug-scheme-syllabus/',
    gradeScale: VTU_STANDARD_10_POINT_SCALE,
    cgpaFormulaNote: 'CGPA = Σ(Credits × Grade Points) / Σ(Credits); Percentage = (CGPA - 0.75) × 10',
    passingRulesSummary: 'Minimum 40% in CIE (20/50), 35% in SEE (18/50 scaled), and 40% aggregate (40/100).',
  },
  VTU_2021: {
    id: 'VTU_2021',
    name: 'VTU 2021 Scheme (NEP-Aligned CBCS)',
    shortName: '2021 Scheme',
    academicYears: '2021 Admitted Batch',
    description:
      'Equal 50% CIE and 50% SEE weightage scheme introducing 4-credit IPCC courses, Ability Enhancement Courses, and 160-credit degree framework.',
    officialPortalUrl: 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
    gradeScale: VTU_STANDARD_10_POINT_SCALE,
    cgpaFormulaNote: 'CGPA = Σ(Credits × Grade Points) / Σ(Credits); Percentage = (CGPA - 0.75) × 10',
    passingRulesSummary: 'Minimum 40% in CIE (20/50), 35% in SEE (18/50 scaled), and 40% aggregate (40/100).',
  },
  VTU_2018: {
    id: 'VTU_2018',
    name: 'VTU 2018 Scheme (CBCS)',
    shortName: '2018 Scheme',
    academicYears: '2018–2020 Admitted Batches',
    description:
      'Legacy 40:60 CIE/SEE scheme (30 marks internal tests + 10 marks assignment = 40 CIE; 100 raw SEE scaled to 60) with separate Theory and Laboratory courses.',
    officialPortalUrl: 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
    gradeScale: VTU_2018_CBCS_SCALE,
    cgpaFormulaNote: 'CGPA = Σ(Credits × Grade Points) / Σ(Credits); Percentage = (CGPA - 0.75) × 10',
    passingRulesSummary: 'Minimum 35% in SEE (21/60 scaled) and 40% aggregate (40/100). CIE min 16/40 where applicable.',
  },
};

export const VTU_BRANCHES: VtuBranch[] = [
  {
    code: 'CSE',
    name: 'Computer Science & Engineering',
    stream: 'CSE Stream',
    schemesSupported: ['VTU_2025', 'VTU_2022', 'VTU_2021', 'VTU_2018'],
  },
  {
    code: 'ISE',
    name: 'Information Science & Engineering',
    stream: 'CSE Stream',
    schemesSupported: ['VTU_2025', 'VTU_2022', 'VTU_2021', 'VTU_2018'],
  },
  {
    code: 'AIML',
    name: 'Artificial Intelligence & Machine Learning',
    stream: 'CSE Stream',
    schemesSupported: ['VTU_2025', 'VTU_2022', 'VTU_2021'],
  },
  {
    code: 'AIDS',
    name: 'Artificial Intelligence & Data Science',
    stream: 'CSE Stream',
    schemesSupported: ['VTU_2025', 'VTU_2022'],
  },
  {
    code: 'ECE',
    name: 'Electronics & Communication Engineering',
    stream: 'Electrical Stream',
    schemesSupported: ['VTU_2025', 'VTU_2022', 'VTU_2021', 'VTU_2018'],
  },
  {
    code: 'EEE',
    name: 'Electrical & Electronics Engineering',
    stream: 'Electrical Stream',
    schemesSupported: ['VTU_2025', 'VTU_2022', 'VTU_2021', 'VTU_2018'],
  },
  {
    code: 'ME',
    name: 'Mechanical Engineering',
    stream: 'Mechanical Stream',
    schemesSupported: ['VTU_2025', 'VTU_2022', 'VTU_2021', 'VTU_2018'],
  },
  {
    code: 'CV',
    name: 'Civil Engineering',
    stream: 'Civil Stream',
    schemesSupported: ['VTU_2025', 'VTU_2022', 'VTU_2021', 'VTU_2018'],
  },
];

export const SCHEME_ORDER: SchemeId[] = ['VTU_2025', 'VTU_2022', 'VTU_2021', 'VTU_2018'];
