import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import {
  calculateCumulativeCgpa,
  calculateSemesterSgpa,
  calculateSubjectMarks,
  predictTargetSgpa,
  validateMarksMap,
} from '../shared/vtuCalculator.ts';
import { buildAdditionalSkillLabSubject } from '../shared/vtuSchemes.ts';
import { buildVerifiedVtuCatalog, computeCoverageMatrix } from '../server/vtuCatalog.ts';
import {
  getVerificationRecord,
  queryVerificationHistory,
  queryVerificationRecords,
  resetDbForTests,
} from '../server/database.ts';
import {
  isOfficialVtuUrl,
  recordVerificationResult,
  validateVtu2025PdfContent,
  VTU_OFFICIAL_SOURCE_PAGE,
} from '../server/vtuVerifier.ts';
import { createApp } from '../../server.ts';
import type {
  BranchCode,
  FirstYearCycle,
  SavedSemesterRecord,
  VtuSubject,
} from '../shared/types.ts';

const catalog = buildVerifiedVtuCatalog();

function getSubjects(
  scheme: string,
  branch: BranchCode,
  sem: number,
  cycle: FirstYearCycle = 'PHYSICS'
): VtuSubject[] {
  return catalog.filter(
    (s) =>
      s.schemeId === scheme &&
      s.branchCode === branch &&
      s.semester === sem &&
      (sem > 2 || s.cycle === 'ALL' || !s.cycle || s.cycle === cycle)
  );
}

test('Test A: Audited coverage matrix — VTU 2022/2021/2018 verified (168) + VTU 2025 Sem 1-4 verified (32) + VTU 2025 Sem 5-8 unverified (32)', () => {
  const memDb = new DatabaseSync(':memory:');
  resetDbForTests(memDb);
  const verifRecords = queryVerificationRecords(memDb);
  const matrix = computeCoverageMatrix(catalog, verifRecords);

  const all2022: BranchCode[] = ['CSE', 'ISE', 'AIML', 'AIDS', 'ECE', 'EEE', 'ME', 'CV'];
  const all2021: BranchCode[] = ['CSE', 'ISE', 'AIML', 'ECE', 'EEE', 'ME', 'CV'];
  const all2018: BranchCode[] = ['CSE', 'ISE', 'ECE', 'EEE', 'ME', 'CV'];

  for (const branch of all2022) {
    for (let sem = 1; sem <= 8; sem++) {
      const row = matrix.find(
        (r) => r.schemeId === 'VTU_2022' && r.branchCode === branch && r.semester === sem
      );
      assert.ok(row);
      assert.equal(row.status, 'VERIFIED');
      assert.ok(row.subjectsFound >= 3);
      assert.ok(row.totalCredits >= 16);
    }
  }

  for (const branch of all2021) {
    for (let sem = 1; sem <= 8; sem++) {
      const row = matrix.find(
        (r) => r.schemeId === 'VTU_2021' && r.branchCode === branch && r.semester === sem
      );
      assert.ok(row);
      assert.equal(row.status, 'VERIFIED');
      assert.ok(row.subjectsFound >= 2);
    }
  }

  for (const branch of all2018) {
    for (let sem = 1; sem <= 8; sem++) {
      const row = matrix.find(
        (r) => r.schemeId === 'VTU_2018' && r.branchCode === branch && r.semester === sem
      );
      assert.ok(row);
      assert.equal(row.status, 'VERIFIED');
      assert.ok(row.subjectsFound >= 5);
    }
  }

  // VTU 2025 Semesters 1-4 strictly verified with official vtu.ac.in PDF URLs
  for (const branch of all2022) {
    for (let sem = 1; sem <= 4; sem++) {
      const row = matrix.find(
        (r) => r.schemeId === 'VTU_2025' && r.branchCode === branch && r.semester === sem
      );
      assert.ok(row, `Missing VTU_2025 ${branch} Sem ${sem}`);
      assert.equal(row.status, 'VERIFIED', `Expected VERIFIED for VTU_2025 ${branch} Sem ${sem}`);
      assert.ok(row.officialPdfUrl && isOfficialVtuUrl(row.officialPdfUrl));
      assert.ok(row.subjectsFound >= 8);
      assert.ok(row.totalCredits >= 20);
    }

    // VTU 2025 Semesters 5-8 strictly NEVER verified; zero subjects & null PDF link
    for (let sem = 5; sem <= 8; sem++) {
      const row = matrix.find(
        (r) => r.schemeId === 'VTU_2025' && r.branchCode === branch && r.semester === sem
      );
      assert.ok(row, `Missing VTU_2025 ${branch} Sem ${sem}`);
      assert.notEqual(row.status, 'VERIFIED', `VTU_2025 ${branch} Sem ${sem} MUST NOT be VERIFIED`);
      assert.equal(
        row.status,
        branch === 'ME' ? 'NOT_YET_PUBLISHED' : 'OFFICIAL_NOTICE_ONLY'
      );
      assert.equal(row.officialPdfUrl, null);
      assert.equal(row.subjectsFound, 0);
      assert.equal(row.totalCredits, 0);
      assert.equal(row.officialSourcePageUrl, VTU_OFFICIAL_SOURCE_PAGE);
    }
  }

  assert.equal(matrix.length, 232);
  assert.equal(matrix.filter((r) => r.status === 'VERIFIED').length, 200);
  assert.equal(matrix.filter((r) => r.status === 'OFFICIAL_NOTICE_ONLY').length, 28);
  assert.equal(matrix.filter((r) => r.status === 'NOT_YET_PUBLISHED').length, 4);
  assert.equal(matrix.filter((r) => r.status === 'VERIFICATION_FAILED').length, 0);
});

test('Test B: Authentic VTU 2025 Sem 1-4 subjects (no fabricated Sem 5-8 rows) and both P/C cycles', () => {
  const iseSem3_2022 = getSubjects('VTU_2022', 'ISE', 3);
  assert.ok(iseSem3_2022.some((s) => s.subjectCode === 'BCS301' && s.credits === 4));

  // VTU 2025 Sem 1 P-Cycle & C-Cycle (20 credits each matching phycyc.pdf / chemcyc.pdf)
  const cse2025Sem1P = getSubjects('VTU_2025', 'CSE', 1, 'PHYSICS');
  assert.equal(cse2025Sem1P.reduce((a, b) => a + b.credits, 0), 20);
  assert.ok(cse2025Sem1P.some((s) => s.subjectCode === '1BMATS101' && s.credits === 4));
  assert.ok(cse2025Sem1P.some((s) => s.subjectCode === '1BPHYS102' && s.credits === 4));
  assert.ok(cse2025Sem1P.some((s) => s.subjectCode === '1BCEDS103' && s.credits === 3));
  assert.ok(cse2025Sem1P.some((s) => s.subjectCode === '1BSKS106' && s.credits === 0));
  assert.ok(!cse2025Sem1P.some((s) => s.subjectCode === '1BCHES102'));

  const cse2025Sem1C = getSubjects('VTU_2025', 'CSE', 1, 'CHEMISTRY');
  assert.equal(cse2025Sem1C.reduce((a, b) => a + b.credits, 0), 20);
  assert.ok(cse2025Sem1C.some((s) => s.subjectCode === '1BMATS101' && s.credits === 4));
  assert.ok(cse2025Sem1C.some((s) => s.subjectCode === '1BCHES102' && s.credits === 4));
  assert.ok(cse2025Sem1C.some((s) => s.subjectCode === '1BICO107' && s.credits === 0));
  assert.ok(!cse2025Sem1C.some((s) => s.subjectCode === '1BPHYS102'));

  // VTU 2025 Sem 3 & 4 verified branches
  assert.ok(getSubjects('VTU_2025', 'ISE', 3).some((s) => s.subjectCode === '1BMATCS301' && s.credits === 4));
  assert.ok(getSubjects('VTU_2025', 'ISE', 4).some((s) => s.subjectCode === '1BCAL406A' && s.credits === 1));
  assert.ok(getSubjects('VTU_2025', 'AIML', 4).some((s) => s.subjectCode === '1BAI404' && s.credits === 4));
  assert.ok(getSubjects('VTU_2025', 'ECE', 3).some((s) => s.subjectCode === '1BEC302' && s.credits === 4));
  assert.ok(getSubjects('VTU_2025', 'EEE', 4).some((s) => s.subjectCode === '1BEE409' && s.credits === 3));
  assert.ok(getSubjects('VTU_2025', 'ME', 4).some((s) => s.subjectCode === '1BME402' && s.credits === 4));
  assert.ok(getSubjects('VTU_2025', 'CV', 4).some((s) => s.subjectCode === '1BCV401' && s.credits === 3));

  // VTU 2025 Semesters 5-8 MUST NOT exist in the catalog
  for (const branch of ['CSE', 'ISE', 'AIML', 'AIDS', 'ECE', 'EEE', 'ME', 'CV'] as BranchCode[]) {
    for (const sem of [5, 6, 7, 8]) {
      assert.equal(getSubjects('VTU_2025', branch, sem).length, 0);
    }
  }
});

test('Test C, D, E: Standard CIE/Assignment calculation, SEE scaling, Final Total & Grade', () => {
  const bcs301 = getSubjects('VTU_2022', 'ISE', 3).find(
    (s) => s.subjectCode === 'BCS301'
  )!;
  assert.ok(bcs301);

  const res = calculateSubjectMarks(bcs301, {
    subjectId: bcs301.id,
    cie1: 40,
    cie2: 44,
    assignment: 23,
    seeRaw: 80,
  });

  assert.equal(res.cieAverage, 42);
  assert.equal(res.scaledCie, 21);
  assert.equal(res.finalCie, 44);
  assert.equal(res.scaledSee, 40);
  assert.equal(res.finalTotal, 84);
  assert.equal(res.letterGrade, 'A+');
  assert.equal(res.gradePoint, 9);
  assert.equal(res.passedOverall, true);
});

test('Test F: Credit-weighted SGPA with mixed credits (20cr VTU 2025 Sem 1 P-Cycle), 0-credit NCMC, and component fail', () => {
  const cse2025Sem1 = getSubjects('VTU_2025', 'CSE', 1, 'PHYSICS');
  const marks: Record<
    string,
    { subjectId: string; cie1?: number; cie2?: number; assignment?: number; seeRaw?: number; directCie?: number }
  > = {};

  for (const s of cse2025Sem1) {
    if (s.subjectCode === '1BMATS101') marks[s.id] = { subjectId: s.id, cie1: 40, cie2: 44, assignment: 23, seeRaw: 80 }; // 84 -> A+ (9) => 36
    if (s.subjectCode === '1BPHYS102') marks[s.id] = { subjectId: s.id, cie1: 44, cie2: 44, assignment: 24, seeRaw: 92 }; // 92 -> O (10) => 40
    if (s.subjectCode === '1BCEDS103') marks[s.id] = { subjectId: s.id, cie1: 38, cie2: 38, assignment: 21, seeRaw: 76 }; // 78 -> A (8) => 24
    if (s.subjectCode === '1BESC104A') marks[s.id] = { subjectId: s.id, cie1: 30, cie2: 34, assignment: 19, seeRaw: 60 }; // 65 -> B+ (7) => 21
    if (s.subjectCode === '1BPSC105A') marks[s.id] = { subjectId: s.id, cie1: 30, cie2: 30, assignment: 15, seeRaw: 28 }; // FAIL_SEE -> 0
    if (s.subjectCode === '1BSKS106') marks[s.id] = { subjectId: s.id, directCie: 85 }; // 0cr PP
    if (s.subjectCode === '1BPSCL107A') marks[s.id] = { subjectId: s.id, directCie: 45, seeRaw: 90 }; // 90 -> O (10) => 10
    if (s.subjectCode === '1BIDTL158') marks[s.id] = { subjectId: s.id, directCie: 40, seeRaw: 80 }; // 80 -> A+ (9) => 9
    if (s.subjectCode === '1BKSK109') marks[s.id] = { subjectId: s.id, cie1: 44, cie2: 44, assignment: 23, seeRaw: 45 }; // 90 -> O (10) => 10
  }

  const summary = calculateSemesterSgpa(cse2025Sem1, marks);
  assert.equal(summary.totalApplicableCredits, 20);
  assert.equal(summary.totalEarnedCredits, 17);
  assert.equal(summary.totalWeightedPoints, 150);
  assert.equal(summary.sgpa, 7.5);
  assert.equal(summary.passedAll, false);
  assert.equal(summary.failedCount, 1);
});

test('Test G: Cumulative CGPA uses credit-weighted totals across semesters', () => {
  const records: SavedSemesterRecord[] = [
    {
      id: '1',
      studentId: 'stu',
      schemeId: 'VTU_2022',
      branchCode: 'CSE',
      semester: 1,
      academicTermLabel: 'Sem 1',
      marks: {},
      sgpa: 8.5,
      totalCredits: 20,
      totalWeightedPoints: 170,
      passedAll: true,
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: '2',
      studentId: 'stu',
      schemeId: 'VTU_2022',
      branchCode: 'CSE',
      semester: 2,
      academicTermLabel: 'Sem 2',
      marks: {},
      sgpa: 9.0,
      totalCredits: 20,
      totalWeightedPoints: 180,
      passedAll: true,
      updatedAt: '2026-06-01T00:00:00Z',
    },
    {
      id: '3',
      studentId: 'stu',
      schemeId: 'VTU_2022',
      branchCode: 'CSE',
      semester: 8,
      academicTermLabel: 'Sem 8',
      marks: {},
      sgpa: 9.5,
      totalCredits: 16,
      totalWeightedPoints: 152,
      passedAll: true,
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];
  const cgpa = calculateCumulativeCgpa(records);
  assert.equal(cgpa.totalCredits, 56);
  assert.equal(cgpa.totalWeightedPoints, 502);
  assert.equal(cgpa.cgpa, 8.96);
});

test('Test H: Target SGPA predictor handles achievable and mathematically impossible targets', () => {
  const iseSem3 = getSubjects('VTU_2022', 'ISE', 3);
  const marks: Record<string, { subjectId: string; cie1?: number; cie2?: number; assignment?: number; directCie?: number }> = {};
  for (const s of iseSem3) {
    if (s.ciePattern === 'THEORY_50_50_STANDARD') {
      marks[s.id] = { subjectId: s.id, cie1: 30, cie2: 30, assignment: 15 };
    } else if (s.ciePattern === 'LAB_50_50' || s.ciePattern === 'SKILL_LAB_50_50') {
      marks[s.id] = { subjectId: s.id, directCie: 35 };
    } else {
      marks[s.id] = { subjectId: s.id, directCie: 80 };
    }
  }

  const achievable = predictTargetSgpa(iseSem3, marks, 8.5, true);
  assert.equal(achievable.isAchievable, true);
  assert.equal(achievable.isImpossible, false);
  assert.ok(achievable.predictedSgpa >= 8.5);

  const impossible = predictTargetSgpa(iseSem3, marks, 9.6, true);
  assert.equal(impossible.isAchievable, false);
  assert.equal(impossible.isImpossible, true);
  assert.equal(impossible.maxAchievableSgpa, 9);
});

test('Test I & J: Persistence across sessions & strict student record isolation via API', async () => {
  const memDb = new DatabaseSync(':memory:');
  resetDbForTests(memDb);
  const app = createApp();

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    const regA = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Aarav Kulkarni',
        email: 'aarav@vtu.test',
        usn: '1RV22IS001',
        password: 'Password123!',
      }),
    });
    assert.equal(regA.status, 201);
    const dataA = await regA.json();
    const tokenA = dataA.token as string;

    const iseSem3 = getSubjects('VTU_2022', 'ISE', 3);
    const marksA: Record<string, unknown> = {};
    for (const s of iseSem3) {
      marksA[s.id] =
        s.ciePattern === 'THEORY_50_50_STANDARD'
          ? { subjectId: s.id, cie1: 40, cie2: 44, assignment: 23, seeRaw: 80 }
          : s.seeRawMax > 0
            ? {
                subjectId: s.id,
                directCie: Math.min(s.cieMax, 45),
                seeRaw: Math.min(s.seeRawMax, 45),
              }
            : { subjectId: s.id, directCie: Math.min(s.cieMax, 85) };
    }

    const saveRes = await fetch(`${base}/api/records`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        schemeId: 'VTU_2022',
        branchCode: 'ISE',
        semester: 3,
        marks: marksA,
      }),
    });
    assert.equal(saveRes.status, 201);
    const savedPayload = await saveRes.json();
    const recordIdA = savedPayload.record.id as string;

    await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const loginA = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'aarav@vtu.test', password: 'Password123!' }),
    });
    assert.equal(loginA.status, 200);
    const tokenA2 = (await loginA.json()).token as string;

    const getA = await fetch(`${base}/api/records`, {
      headers: { Authorization: `Bearer ${tokenA2}` },
    });
    assert.equal(getA.status, 200);
    const recordsA = await getA.json();
    assert.equal(recordsA.records.length, 1);
    assert.equal(recordsA.records[0].id, recordIdA);

    const regB = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Diya Shetty',
        email: 'diya@vtu.test',
        usn: '1RV22CS042',
        password: 'Password123!',
      }),
    });
    assert.equal(regB.status, 201);
    const tokenB = (await regB.json()).token as string;

    const getB = await fetch(`${base}/api/records`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    const recordsB = await getB.json();
    assert.equal(recordsB.records.length, 0);

    const delAttempt = await fetch(`${base}/api/records/${recordIdA}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(delAttempt.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Test K: API cycle filtering (P-Cycle vs C-Cycle) and audited 4-status coverage counts', async () => {
  const memDb = new DatabaseSync(':memory:');
  resetDbForTests(memDb);
  const app = createApp();

  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    const covRes = await fetch(`${base}/api/vtu/coverage`);
    assert.equal(covRes.status, 200);
    const covJson = await covRes.json();
    assert.equal(covJson.summary.totalCombinations, 232);
    assert.equal(covJson.summary.verifiedCombinations, 200);
    assert.equal(covJson.summary.noticeOnlyCombinations, 28);
    assert.equal(covJson.summary.notYetPublishedCombinations, 4);
    assert.equal(covJson.summary.failedCombinations, 0);

    const sem1Chem = await (
      await fetch(`${base}/api/vtu/subjects?schemeId=VTU_2025&branchCode=CSE&semester=1&cycle=CHEMISTRY`)
    ).json();
    assert.equal(sem1Chem.status, 'VERIFIED');
    assert.equal(sem1Chem.officialPdfUrl, 'https://vtu.ac.in/pdf/UG2024/chemcyc.pdf');
    assert.equal(sem1Chem.cycle, 'CHEMISTRY');
    assert.ok(sem1Chem.subjects.some((s: VtuSubject) => s.subjectCode === '1BCHES102'));
    assert.ok(!sem1Chem.subjects.some((s: VtuSubject) => s.subjectCode === '1BPHYS102'));

    const sem2Phys = await (
      await fetch(`${base}/api/vtu/subjects?schemeId=VTU_2025&branchCode=CSE&semester=2&cycle=PHYSICS`)
    ).json();
    assert.equal(sem2Phys.status, 'VERIFIED');
    assert.equal(sem2Phys.officialPdfUrl, 'https://vtu.ac.in/pdf/UG2024/phycyc.pdf');
    assert.equal(sem2Phys.cycle, 'PHYSICS');
    assert.ok(sem2Phys.subjects.some((s: VtuSubject) => s.subjectCode === '1BPHYS202'));
    assert.ok(!sem2Phys.subjects.some((s: VtuSubject) => s.subjectCode === '1BCHES202'));

    const regRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Cycle Tester',
        email: 'cycle@vtu.test',
        usn: '1RV25CS010',
        password: 'Password123!',
      }),
    });
    assert.equal(regRes.status, 201);
    const { token } = await regRes.json();

    const chemMarks: Record<string, unknown> = {};
    for (const s of sem1Chem.subjects as VtuSubject[]) {
      chemMarks[s.id] = s.ciePattern.startsWith('THEORY_')
        ? {
            subjectId: s.id,
            cie1: 42,
            cie2: 44,
            assignment: 23,
            seeRaw: s.seeRawMax === 50 ? 44 : 84,
          }
        : s.seeRawMax > 0
          ? {
              subjectId: s.id,
              directCie: Math.min(s.cieMax, 45),
              seeRaw: Math.min(s.seeRawMax, 44),
            }
          : { subjectId: s.id, directCie: Math.min(s.cieMax, 88) };
    }

    const saveChem = await fetch(`${base}/api/records`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        schemeId: 'VTU_2025',
        branchCode: 'CSE',
        semester: 1,
        cycle: 'CHEMISTRY',
        marks: chemMarks,
      }),
    });
    assert.equal(saveChem.status, 201);
    const savedChemJson = await saveChem.json();
    assert.equal(savedChemJson.record.cycle, 'CHEMISTRY');
    assert.ok(savedChemJson.record.academicTermLabel.includes('Chemistry Cycle'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Test L: Strict 7-condition PDF validator blocks false verification (2022 Scheme, third-party URL, draft circular, wrong sem/branch)', () => {
  // 1. Third-party website MUST fail
  const thirdParty = validateVtu2025PdfContent({
    branchCode: 'ISE',
    semester: 5,
    sourceUrl: 'https://vtu-notes-unofficial.example.com/ise-5th-sem.pdf',
    pdfText: '2025 Scheme Information Science Semester 5 1BIS501 Module-1 Course outcomes',
  });
  assert.equal(thirdParty.status, 'VERIFICATION_FAILED');

  // 2. Empty/scanned unreadable PDF MUST fail
  const unreadable = validateVtu2025PdfContent({
    branchCode: 'ISE',
    semester: 5,
    sourceUrl: 'https://vtu.ac.in/pdf/2025syll3to8/5issyll.pdf',
    pdfText: '   \n  ',
  });
  assert.equal(unreadable.status, 'VERIFICATION_FAILED');

  // 3. 2022 Scheme PDF (BCS501) MUST NOT verify as 2025 Scheme
  const scheme2022Copy = validateVtu2025PdfContent({
    branchCode: 'ISE',
    semester: 5,
    sourceUrl: 'https://vtu.ac.in/pdf/2022_3to8/is5_8syll.pdf',
    pdfText:
      'VISVESVARAYA TECHNOLOGICAL UNIVERSITY, BELAGAVI 2022 Scheme Effective from the academic year 2022-23 Information Science and Engineering V Semester BCS501 Software Engineering Module-1 Course outcomes Teaching-Learning Process Textbooks',
  });
  assert.equal(scheme2022Copy.status, 'VERIFICATION_FAILED');

  // 4. Draft/Feedback circular / 3-8 scheme summary without modules -> OFFICIAL_NOTICE_ONLY
  const draftCircular = validateVtu2025PdfContent({
    branchCode: 'ISE',
    semester: 5,
    sourceUrl: 'https://vtu.ac.in/wp-content/uploads/2026/01/5262-1.pdf',
    pdfText:
      'VISVESVARAYA TECHNOLOGICAL UNIVERSITY Seeking Feedback on Draft Scheme of Teaching and Examinations 2025 Scheme 3rd to 8th Semester CS & Allied Branches Information Science and Engineering 1BIS501 1BIS502 V Semester VI Semester VII Semester VIII Semester',
  });
  assert.equal(draftCircular.status, 'OFFICIAL_NOTICE_ONLY');

  // 5. Wrong semester PDF (contains only Sem 3 while checking Sem 5) -> VERIFICATION_FAILED
  const wrongSemester = validateVtu2025PdfContent({
    branchCode: 'ISE',
    semester: 5,
    sourceUrl: 'https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf',
    pdfText:
      'VISVESVARAYA TECHNOLOGICAL UNIVERSITY 2025 Scheme Information Science and Engineering Semester 3 1BMATCS301 1BCS302 1BCS303 Module-1 Course outcomes Teaching-Learning Process Textbooks',
  });
  assert.equal(wrongSemester.status, 'VERIFICATION_FAILED');

  // 6. Wrong branch PDF (Mechanical Engineering checked for ISE) -> VERIFICATION_FAILED
  const wrongBranch = validateVtu2025PdfContent({
    branchCode: 'ISE',
    semester: 4,
    sourceUrl: 'https://vtu.ac.in/pdf/2025syll3to8/34mecsyll.pdf',
    pdfText:
      'VISVESVARAYA TECHNOLOGICAL UNIVERSITY 2025 Scheme B.E. in Mechanical Engineering IV Semester 1BMATM401 1BME402 1BME403 1BME404 Module-1 Course outcomes Teaching-Learning Process Textbooks',
  });
  assert.equal(wrongBranch.status, 'VERIFICATION_FAILED');

  // 7. Genuine VTU 2025 detailed module syllabus PDF passes all 7 gates -> VERIFIED
  const genuine = validateVtu2025PdfContent({
    branchCode: 'ISE',
    semester: 4,
    sourceUrl: 'https://vtu.ac.in/pdf/2025syll3to8/4issyll.pdf',
    pdfText:
      'VISVESVARAYA TECHNOLOGICAL UNIVERSITY, BELAGAVI Scheme of Teaching and Examinations 2025 Scheme Information Science and Engineering IV Semester 1BCS401 1BCS402 1BCS403 1BCS404 1BCSL405 1BCAL406A 1BCS407 Module-1 Module-2 Course outcomes Teaching-Learning Process Textbooks',
    expectedSubjectCodes: ['1BCS401', '1BCS402', '1BCS403', '1BCS404', '1BCSL405', '1BCAL406A'],
  });
  assert.equal(genuine.status, 'VERIFIED');
});

test('Test M: ISE Sem 3-8 strict audit, legacy DB cleanup, admin ingestion guardrails & preserved verification history', async () => {
  const memDb = new DatabaseSync(':memory:');
  // Simulate pre-audit stale DB containing fabricated VTU 2025 Sem 5 ISE data & 2022 codes
  resetDbForTests(memDb);
  memDb.exec(`
    INSERT INTO vtu_subjects VALUES (
      'FAKE_2025_ISE_S5_BCS501', 'VTU_2025', 'ISE', 5, 'ALL', 'BCS501',
      'Software Engineering (Fake Copied 2022)', 'PCC', 4, 'Theory', 50,
      'THEORY_50_50_STANDARD', 50, 50, 25, 50, 100, 'Raw SEE (100) scaled to 50',
      20, 35, 40, 'Fake', 'DOC_FAKE', 'https://example.com/fake.pdf', 'VERIFIED'
    );
  `);
  // Re-run database initialization/cleanup (same as server restart)
  resetDbForTests(memDb);

  const staleCheck = memDb
    .prepare("SELECT COUNT(*) as cnt FROM vtu_subjects WHERE scheme_id = 'VTU_2025' AND semester >= 5")
    .get() as { cnt: number };
  assert.equal(staleCheck.cnt, 0, 'Migration must purge pre-audit Sem 5-8 VTU 2025 data');

  // Record a new check entry and verify history is preserved rather than overwritten
  const initialHistory = queryVerificationHistory(memDb, {
    schemeId: 'VTU_2025',
    branchCode: 'ISE',
    semester: 5,
  });
  assert.ok(initialHistory.length >= 1);

  const existingRecord = getVerificationRecord(memDb, 'VTU_2025', 'ISE', 5)!;
  recordVerificationResult(
    memDb,
    {
      ...existingRecord,
      lastCheckedAt: '2026-12-08T12:00:00.000Z',
      verificationReason: 'Scheduled automatic recheck confirmed detailed syllabus still unpublished.',
    },
    'SCHEDULED_RECHECK'
  );
  const updatedHistory = queryVerificationHistory(memDb, {
    schemeId: 'VTU_2025',
    branchCode: 'ISE',
    semester: 5,
  });
  assert.equal(updatedHistory.length, initialHistory.length + 1);

  const app = createApp();
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    // ISE Sem 3 & 4 VERIFIED with direct official vtu.ac.in syllabus PDFs
    const ise3 = await (await fetch(`${base}/api/vtu/subjects?schemeId=VTU_2025&branchCode=ISE&semester=3`)).json();
    assert.equal(ise3.status, 'VERIFIED');
    assert.equal(ise3.officialPdfUrl, 'https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf');
    assert.ok(ise3.subjects.length >= 8);

    const ise4 = await (await fetch(`${base}/api/vtu/subjects?schemeId=VTU_2025&branchCode=ISE&semester=4`)).json();
    assert.equal(ise4.status, 'VERIFIED');
    assert.equal(ise4.officialPdfUrl, 'https://vtu.ac.in/pdf/2025syll3to8/4issyll.pdf');
    assert.ok(ise4.subjects.length >= 8);

    // ISE Sem 5, 6, 7, 8 MUST return OFFICIAL_NOTICE_ONLY, 0 subjects, and null officialPdfUrl
    for (const sem of [5, 6, 7, 8]) {
      const iseUpper = await (
        await fetch(`${base}/api/vtu/subjects?schemeId=VTU_2025&branchCode=ISE&semester=${sem}`)
      ).json();
      assert.equal(iseUpper.status, 'OFFICIAL_NOTICE_ONLY');
      assert.equal(iseUpper.subjects.length, 0);
      assert.equal(iseUpper.officialPdfUrl, null);
      assert.equal(iseUpper.officialSourcePageUrl, VTU_OFFICIAL_SOURCE_PAGE);
      assert.ok(iseUpper.officialNoticeUrl);
      assert.ok(iseUpper.lastCheckedAt);
      assert.ok(iseUpper.verificationReason);
    }

    // History endpoint exposes preserved history
    const histRes = await (await fetch(`${base}/api/vtu/verification/history?schemeId=VTU_2025&branchCode=ISE&semester=5`)).json();
    assert.ok(histRes.history.length >= 2);

    // Register student, claim initial admin, verify third-party URLs and 2022 codes are rejected on 2025 ingestion
    const regAdmin = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Audit Admin',
        email: 'admin@vtu.test',
        usn: '1RV22IS099',
        password: 'Password123!',
      }),
    });
    const { token } = await regAdmin.json();
    await fetch(`${base}/api/admin/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });

    // Cannot save student marks for unverified VTU 2025 ISE Sem 5
    const saveUnverified = await fetch(`${base}/api/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        schemeId: 'VTU_2025',
        branchCode: 'ISE',
        semester: 5,
        marks: {},
      }),
    });
    assert.equal(saveUnverified.status, 400);

    // Reject third-party URL for VTU 2025 ingest
    const badIngestUrl = await fetch(`${base}/api/admin/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        schemeId: 'VTU_2025',
        branchCode: 'ISE',
        semester: 5,
        sourceTitle: 'Unofficial Blog',
        sourceUrl: 'https://unofficial-vtu-notes.example.com/sem5.pdf',
        rawContent: '1BIS501 | Dummy | 4 | PCC | THEORY_50_50_STANDARD',
      }),
    });
    assert.equal(badIngestUrl.status, 400);

    // Flag 2022 Scheme BCS501 code in VTU 2025 draft queue and prevent approval
    const badCodeIngest = await fetch(`${base}/api/admin/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        schemeId: 'VTU_2025',
        branchCode: 'ISE',
        semester: 5,
        sourceTitle: 'VTU Test',
        sourceUrl: 'https://vtu.ac.in/en/b-e-scheme-syllabus/',
        rawContent: 'BCS501 | Software Engineering (2022 Code) | 4 | PCC | THEORY_50_50_STANDARD',
      }),
    });
    assert.equal(badCodeIngest.status, 201);
    const badDraftJson = await badCodeIngest.json();
    assert.ok(badDraftJson.drafts[0].validationErrors.length > 0);
    const approveBad = await fetch(`${base}/api/admin/drafts/${badDraftJson.drafts[0].id}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(approveBad.status, 400);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Test N: 1-credit Skill Labs with External Exam (CIE 50 + SEE 50), empty PENDING initial state, and strict max-marks validation', async () => {
  const ise2025Sem3 = getSubjects('VTU_2025', 'ISE', 3);
  const aecSkillLab = ise2025Sem3.find((s) => s.subjectCode === '1BCSL307A')!;
  assert.ok(aecSkillLab);
  assert.equal(aecSkillLab.credits, 1);
  assert.equal(aecSkillLab.ciePattern, 'SKILL_LAB_50_50');
  assert.equal(aecSkillLab.cieMax, 50);
  assert.equal(aecSkillLab.seeMax, 50);
  assert.equal(aecSkillLab.seeRawMax, 50);
  assert.equal(aecSkillLab.minCiePass, 20);
  assert.equal(aecSkillLab.minSeeRawPass, 18);

  // Check exact external exam SEE boundaries on 1-credit Skill Lab
  const passMin = calculateSubjectMarks(aecSkillLab, {
    subjectId: aecSkillLab.id,
    directCie: 22,
    seeRaw: 18,
  });
  assert.equal(passMin.passedOverall, true);
  assert.equal(passMin.finalTotal, 40);
  assert.equal(passMin.letterGrade, 'P');

  const failSee = calculateSubjectMarks(aecSkillLab, {
    subjectId: aecSkillLab.id,
    directCie: 25,
    seeRaw: 17,
  });
  assert.equal(failSee.passedOverall, false);
  assert.equal(failSee.status, 'FAIL_SEE');

  // Optional VTU 2025 Additional Skill Lab slot stays excluded when empty, joins SGPA when entered
  const extraSkillLab = buildAdditionalSkillLabSubject('VTU_2025', 'ISE', 3, 1);
  assert.equal(extraSkillLab.credits, 1);
  assert.equal(extraSkillLab.ciePattern, 'SKILL_LAB_50_50');
  assert.equal(extraSkillLab.seeRawMax, 50);

  const combinedSubjects = [...ise2025Sem3, extraSkillLab];
  const emptySummary = calculateSemesterSgpa(combinedSubjects, {});
  assert.equal(emptySummary.hasAnyMarks, false);
  assert.equal(emptySummary.failedCount, 0);
  assert.equal(emptySummary.passedAll, false);
  assert.equal(emptySummary.totalApplicableCredits, 21);
  for (const r of emptySummary.subjects) {
    assert.equal(r.status, 'PENDING');
    assert.equal(r.letterGrade, '—');
  }

  // Entering marks for the optional 1-credit Skill Lab includes its 1 credit (21 + 1 = 22)
  const withSkillMarks = calculateSemesterSgpa(combinedSubjects, {
    [extraSkillLab.id]: { subjectId: extraSkillLab.id, directCie: 45, seeRaw: 45 },
  });
  assert.equal(withSkillMarks.hasAnyMarks, true);
  assert.equal(withSkillMarks.totalApplicableCredits, 22);
  assert.equal(withSkillMarks.totalEarnedCredits, 1);

  // Strict max-marks validator catches out-of-range inputs
  const theorySubj = ise2025Sem3.find((s) => s.ciePattern === 'THEORY_50_50_STANDARD')!;
  const validationErrors = validateMarksMap(combinedSubjects, {
    [theorySubj.id]: { subjectId: theorySubj.id, cie1: 55, cie2: 40, assignment: 20, seeRaw: 80 },
    [aecSkillLab.id]: { subjectId: aecSkillLab.id, directCie: 40, seeRaw: 55 },
  });
  assert.equal(validationErrors.length, 2);

  // API rejection check
  const memDb = new DatabaseSync(':memory:');
  resetDbForTests(memDb);
  const app = createApp();
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    // Over-max SEE on 1-credit Skill Lab (55 > 50) rejected with 400
    const badCalc = await fetch(`${base}/api/calculate/semester`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schemeId: 'VTU_2025',
        branchCode: 'ISE',
        semester: 3,
        marks: {
          [aecSkillLab.id]: { subjectId: aecSkillLab.id, directCie: 40, seeRaw: 55 },
        },
      }),
    });
    assert.equal(badCalc.status, 400);

    // Valid optional Additional Skill Lab mark accepted & included in SGPA
    const goodCalc = await fetch(`${base}/api/calculate/semester`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schemeId: 'VTU_2025',
        branchCode: 'ISE',
        semester: 3,
        marks: {
          [aecSkillLab.id]: { subjectId: aecSkillLab.id, directCie: 45, seeRaw: 45 },
          [extraSkillLab.id]: { subjectId: extraSkillLab.id, directCie: 45, seeRaw: 45 },
        },
      }),
    });
    assert.equal(goodCalc.status, 200);
    const goodJson = await goodCalc.json();
    assert.equal(goodJson.totalApplicableCredits, 22);
    assert.equal(goodJson.totalEarnedCredits, 2);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Test O: Admin login/setup RBAC, subject/scheme/branch CRUD live reflection, persistence across restarts, and usage stats isolation', async () => {
  const memDb = new DatabaseSync(':memory:');
  resetDbForTests(memDb);
  const app = createApp();
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}`;

    // 1. First-run admin setup succeeds once and locks afterwards when no env passcode is set
    const setupRes = await fetch(`${base}/api/admin/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Primary Admin',
        usn: 'ADMIN001',
        email: 'primary-admin@vtu.test',
        password: 'AdminPassword123!',
      }),
    });
    assert.equal(setupRes.status, 201);
    const setupJson = await setupRes.json();
    assert.equal(setupJson.user.role, 'ADMIN');
    const adminToken = setupJson.token as string;
    assert.ok(adminToken);

    const secondSetupRes = await fetch(`${base}/api/admin/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rogue Admin',
        usn: 'ADMIN002',
        email: 'rogue@vtu.test',
        password: 'Password123!',
      }),
    });
    assert.equal(secondSetupRes.status, 403);

    // 2. Register a normal student and verify strict RBAC rejections
    const regStudentRes = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Normal Student',
        usn: '1RV22IS042',
        email: 'student42@vtu.test',
        password: 'StudentPassword123!',
      }),
    });
    assert.equal(regStudentRes.status, 201);
    const studentJson = await regStudentRes.json();
    assert.equal(studentJson.user.role, 'STUDENT');
    const studentToken = studentJson.token as string;

    const studentAdminLogin = await fetch(`${base}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'student42@vtu.test',
        password: 'StudentPassword123!',
      }),
    });
    assert.equal(studentAdminLogin.status, 403);

    const adminLoginRes = await fetch(`${base}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'primary-admin@vtu.test',
        password: 'AdminPassword123!',
      }),
    });
    assert.equal(adminLoginRes.status, 200);

    for (const [method, url, body] of [
      ['GET', '/api/admin/stats', undefined],
      ['GET', '/api/admin/subjects', undefined],
      [
        'POST',
        '/api/admin/subjects',
        {
          schemeId: 'VTU_2022',
          branchCode: 'ISE',
          semester: 3,
          subjectCode: 'BCS399Z',
          subjectName: 'Unauthorized Insert',
          category: 'PCC',
          credits: 3,
          courseType: 'Theory',
          ciePattern: 'THEORY_50_50_STANDARD',
        },
      ],
      ['PUT', '/api/admin/schemes/VTU_2022', { passingRulesSummary: 'Tampered' }],
      ['POST', '/api/admin/branches', { code: 'XX', name: 'Fake', schemesSupported: ['VTU_2022'] }],
      ['POST', '/api/admin/documents', { title: 'Fake', url: 'https://vtu.ac.in', schemeId: 'VTU_2022', branchCode: 'ISE' }],
    ] as const) {
      const blocked = await fetch(`${base}${url}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${studentToken}`,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(blocked.status, 403, `Student must be blocked from ${method} ${url}`);
    }

    // 3. Subject CRUD (edit seeded, add new, delete seeded) + live calculator sync + restart persistence
    const initialSubjsJson = await (
      await fetch(`${base}/api/vtu/subjects?schemeId=VTU_2022&branchCode=ISE&semester=3`)
    ).json();
    const initialCount = initialSubjsJson.subjects.length;
    const bcs301 = initialSubjsJson.subjects.find((s: VtuSubject) => s.subjectCode === 'BCS301')!;
    const bcs306a = initialSubjsJson.subjects.find((s: VtuSubject) => s.subjectCode === 'BCS306A')!;
    assert.ok(bcs301 && bcs306a);

    const editSubjRes = await fetch(`${base}/api/admin/subjects/${encodeURIComponent(bcs301.id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        credits: bcs301.credits + 1,
        subjectName: 'Mathematics for Computer Science (Admin Updated)',
      }),
    });
    assert.equal(editSubjRes.status, 200);

    const addSubjRes = await fetch(`${base}/api/admin/subjects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        schemeId: 'VTU_2022',
        branchCode: 'ISE',
        semester: 3,
        subjectCode: 'BCS399X',
        subjectName: 'Cloud Security Elective',
        category: 'PEC',
        credits: 3,
        courseType: 'Theory',
        ciePattern: 'THEORY_50_50_STANDARD',
      }),
    });
    assert.equal(addSubjRes.status, 201);

    const delSubjRes = await fetch(`${base}/api/admin/subjects/${encodeURIComponent(bcs306a.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(delSubjRes.status, 200);

    // Re-run seed/migrations (simulating server restart) and confirm overrides survived
    resetDbForTests(memDb);

    const liveSubjsJson = await (
      await fetch(`${base}/api/vtu/subjects?schemeId=VTU_2022&branchCode=ISE&semester=3`)
    ).json();
    assert.equal(liveSubjsJson.subjects.length, initialCount);
    const updated301 = liveSubjsJson.subjects.find((s: VtuSubject) => s.subjectCode === 'BCS301')!;
    const added399 = liveSubjsJson.subjects.find((s: VtuSubject) => s.subjectCode === 'BCS399X')!;
    const deleted306 = liveSubjsJson.subjects.find((s: VtuSubject) => s.subjectCode === 'BCS306A');
    assert.equal(updated301.credits, bcs301.credits + 1);
    assert.equal(updated301.subjectName, 'Mathematics for Computer Science (Admin Updated)');
    assert.equal(added399.credits, 3);
    assert.equal(deleted306, undefined);

    const calcRes = await fetch(`${base}/api/calculate/semester`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schemeId: 'VTU_2022',
        branchCode: 'ISE',
        semester: 3,
        marks: {
          [added399.id]: {
            subjectId: added399.id,
            cie1: 45,
            cie2: 45,
            assignment: 22,
            seeRaw: 85,
          },
        },
      }),
    });
    assert.equal(calcRes.status, 200);
    const calcJson = await calcRes.json();
    assert.equal(calcJson.totalEarnedCredits, 3);

    // 4. Scheme & Branch CRUD live reflection in /api/vtu/schemes and /api/vtu/coverage
    const schemeUpdateRes = await fetch(`${base}/api/admin/schemes/VTU_2022`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        passingRulesSummary: 'CIE 20/50 · SEE 18/50 (35/100) · Total >= 40 (Admin Audited)',
      }),
    });
    assert.equal(schemeUpdateRes.status, 200);

    const addBranchRes = await fetch(`${base}/api/admin/branches`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        code: 'BT',
        name: 'Biotechnology',
        schemesSupported: ['VTU_2022'],
      }),
    });
    assert.equal(addBranchRes.status, 201);

    const addBtSubjRes = await fetch(`${base}/api/admin/subjects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        schemeId: 'VTU_2022',
        branchCode: 'BT',
        semester: 3,
        subjectCode: 'BBT301',
        subjectName: 'Biochemistry and Molecular Biology',
        category: 'PCC',
        credits: 4,
        courseType: 'Theory',
        ciePattern: 'THEORY_50_50_STANDARD',
      }),
    });
    assert.equal(addBtSubjRes.status, 201);

    const schemesJson = await (await fetch(`${base}/api/vtu/schemes`)).json();
    const updated2022 = schemesJson.schemes.find((s: { id: string }) => s.id === 'VTU_2022');
    const addedBt = schemesJson.branches.find((b: { code: string }) => b.code === 'BT');
    assert.ok(updated2022.passingRulesSummary.includes('(Admin Audited)'));
    assert.equal(addedBt.name, 'Biotechnology');

    const covJson = await (await fetch(`${base}/api/vtu/coverage`)).json();
    assert.ok(covJson.coverage.some((r: { branchCode: string }) => r.branchCode === 'BT'));

    // 5. Usage stats returned to admin without any password hashes
    const statsRes = await fetch(`${base}/api/admin/stats`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(statsRes.status, 200);
    const statsJson = (await statsRes.json()).stats;
    assert.ok(statsJson.calculationsTotal >= 1);
    assert.ok(statsJson.subjectLookupsTotal >= 1);
    assert.ok(statsJson.totalUsers >= 2);
    assert.ok(statsJson.totalSubjects > 0);
    assert.equal(
      JSON.stringify(statsJson).includes('passwordHash') ||
        JSON.stringify(statsJson).includes('password_hash'),
      false
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
