import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  authenticateUser,
  createSession,
  createUser,
  deleteAdminSubject,
  deleteBranch,
  deleteSession,
  deleteSourceDocument,
  deleteStudentSemesterRecord,
  getAdminUsageStats,
  getBranchByCode,
  getDb,
  getSchemeMap,
  getStudentSemesterRecords,
  getSubjectById,
  getUserBySessionToken,
  getVerificationRecord,
  hasAnyAdminUser,
  hashPassword,
  logUsageEvent,
  promoteUserToAdmin,
  queryAdminSubjects,
  queryAllSubjects,
  queryBranches,
  queryDrafts,
  querySchemes,
  querySemesterSubjects,
  querySourceDocuments,
  queryVerificationHistory,
  queryVerificationRecords,
  saveStudentSemesterRecord,
  updateScheme,
  upsertAdminSubject,
  upsertBranch,
  upsertSourceDocument,
} from './src/server/database.ts';
import { computeCoverageMatrix } from './src/server/vtuCatalog.ts';
import {
  isOfficialVtuUrl,
  recordVerificationResult,
  runVtu2025VerificationAudit,
  VTU_OFFICIAL_SOURCE_PAGE,
} from './src/server/vtuVerifier.ts';
import {
  calculateCumulativeCgpa,
  calculateSemesterSgpa,
  predictTargetSgpa,
  validateMarksMap,
} from './src/shared/vtuCalculator.ts';
import {
  buildAdditionalSkillLabSubject,
  getAdditionalSkillLabSlotFromId,
  VTU_SCHEMES,
} from './src/shared/vtuSchemes.ts';
import type {
  AssessmentPattern,
  BranchCode,
  CourseCategory,
  FirstYearCycle,
  SchemeId,
  SourceDocument,
  StudentUser,
  SubjectMarkInput,
  SyllabusDraftItem,
  VerificationRecord,
  VerificationStatus,
  VtuSubject,
} from './src/shared/types.ts';

dotenv.config();

interface AuthedRequest extends Request {
  user?: StudentUser | null;
  sessionToken?: string | null;
  authFromCookie?: boolean;
}

const VALID_SCHEMES = new Set<SchemeId>(['VTU_2025', 'VTU_2022', 'VTU_2021', 'VTU_2018']);
const VALID_COURSE_TYPES = new Set<VtuSubject['courseType']>([
  'Theory',
  'Integrated (IPCC)',
  'Laboratory',
  'Project / Internship',
  'Ability Enhancement',
  'Mandatory Non-Credit',
]);
const VALID_VERIFICATION_STATUSES = new Set<VerificationStatus>([
  'VERIFIED',
  'OFFICIAL_NOTICE_ONLY',
  'NOT_YET_PUBLISHED',
  'VERIFICATION_FAILED',
]);
const VALID_PATTERNS = new Set<AssessmentPattern>([
  'THEORY_50_50_STANDARD',
  'THEORY_50_50_MCQ',
  'LAB_50_50',
  'SKILL_LAB_50_50',
  'PROJECT_50_50',
  'CIE_ONLY_100',
  'NCMC_ZERO_CREDIT',
  'THEORY_40_60_2018',
  'LAB_40_60_2018',
]);
const VALID_CATEGORIES = new Set<CourseCategory>([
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
]);

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const isHttps =
    req.secure || String(req.headers['x-forwarded-proto'] ?? '').includes('https');
  const parts = [
    `gw_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${14 * 24 * 60 * 60}`,
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const isHttps =
    req.secure || String(req.headers['x-forwarded-proto'] ?? '').includes('https');
  const parts = ['gw_session=', 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const db = getDb();

  app.use('/api', (req, _res, next) => {
    console.log(`[API] ${req.method} ${req.url}`);
    next();
  });

  // Attach authenticated user if cookie or Bearer token present
  app.use((req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    let token: string | null = null;
    let fromCookie = false;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies.gw_session) {
        token = cookies.gw_session;
        fromCookie = true;
      }
    }
    if (token) {
      req.sessionToken = token;
      req.authFromCookie = fromCookie;
      req.user = getUserBySessionToken(db, token);
    } else {
      req.sessionToken = null;
      req.authFromCookie = false;
      req.user = null;
    }

    // Same-origin CSRF check on cookie-authenticated mutating requests
    if (
      fromCookie &&
      req.user &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())
    ) {
      const originHeader = req.headers.origin;
      const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
      if (originHeader && expectedHost) {
        try {
          const parsedOrigin = new URL(originHeader);
          if (parsedOrigin.host !== expectedHost) {
            res.status(403).json({ error: 'Cross-origin request rejected.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Invalid Origin header.' });
          return;
        }
      }
    }

    next();
  });

  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    next();
  }

  function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
    if (!req.user) {
      res.status(401).json({ error: 'Administrator authentication required.' });
      return;
    }
    if (req.user.role !== 'ADMIN') {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return;
    }
    next();
  }

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'GradeWise' });
  });

  // --- VTU Academic Catalog ---
  app.get('/api/vtu/schemes', (_req, res) => {
    res.json({
      schemes: querySchemes(db),
      branches: queryBranches(db),
    });
  });

  function parseCycle(raw: unknown, semester: number): FirstYearCycle | null {
    if (semester > 2) return null;
    const upper = String(raw ?? '').toUpperCase();
    if (upper === 'CHEMISTRY' || upper === 'C' || upper === 'C_CYCLE') return 'CHEMISTRY';
    return 'PHYSICS';
  }

  app.get('/api/vtu/subjects', (req, res) => {
    const schemeId = String(req.query.schemeId ?? 'VTU_2022') as SchemeId;
    const branchCode = String(req.query.branchCode ?? 'CSE').trim().toUpperCase() as BranchCode;
    const semester = Number(req.query.semester ?? 1);

    if (!VALID_SCHEMES.has(schemeId)) {
      res.status(400).json({ error: 'Invalid VTU scheme selected.' });
      return;
    }
    const branchInfo = getBranchByCode(db, branchCode);
    if (!branchInfo) {
      res.status(400).json({ error: 'Invalid engineering branch selected.' });
      return;
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
      res.status(400).json({ error: 'Semester must be between 1 and 8.' });
      return;
    }

    const schemeMap = getSchemeMap(db);
    const activeScheme = schemeMap[schemeId] ?? VTU_SCHEMES[schemeId];
    const cycle = parseCycle(req.query.cycle, semester);
    const rawSubjects = querySemesterSubjects(db, schemeId, branchCode, semester, cycle);
    const docs = querySourceDocuments(db).filter((d) => d.schemeId === schemeId);
    const verifRecord = getVerificationRecord(db, schemeId, branchCode, semester);

    let status: VerificationStatus;
    if (schemeId === 'VTU_2025') {
      status = verifRecord?.status ?? 'NOT_YET_PUBLISHED';
    } else {
      status =
        rawSubjects.length > 0
          ? 'VERIFIED'
          : (verifRecord?.status ?? 'NOT_YET_PUBLISHED');
    }

    // Strict guarantee: NEVER serve subjects or verified PDF URL unless status is VERIFIED
    const subjects = status === 'VERIFIED' ? rawSubjects : [];
    const officialSourcePageUrl =
      verifRecord?.officialSourcePageUrl ?? activeScheme.officialPortalUrl;

    let officialPdfUrl: string | null = null;
    if (status === 'VERIFIED') {
      if (verifRecord?.officialPdfUrl) {
        officialPdfUrl = verifRecord.officialPdfUrl;
      } else {
        const matchedDoc =
          docs.find((d) => d.id === subjects[0]?.sourceDocId && d.verificationStatus === 'VERIFIED') ??
          docs.find((d) => d.verificationStatus === 'VERIFIED');
        officialPdfUrl = matchedDoc?.url ?? activeScheme.officialPortalUrl;
      }
      if (schemeId === 'VTU_2025' && semester <= 2 && cycle === 'CHEMISTRY') {
        officialPdfUrl = 'https://vtu.ac.in/pdf/UG2024/chemcyc.pdf';
      }
    }

    const verificationReason =
      verifRecord?.verificationReason ??
      (status === 'VERIFIED'
        ? `Verified against official ${activeScheme.shortName} ${branchCode} Semester ${semester} syllabus on vtu.ac.in.`
        : schemeId === 'VTU_2025'
          ? `No verified detailed syllabus PDF has been published on vtu.ac.in for VTU 2025 ${branchCode} Semester ${semester}.`
          : `Official VTU syllabus records for ${activeScheme.shortName} · ${branchCode} Semester ${semester} are not yet published or imported.`);

    const missingReason = status === 'VERIFIED' ? null : verificationReason;

    logUsageEvent(db, 'SUBJECT_LOOKUP', { schemeId, branchCode, semester });

    res.json({
      scheme: activeScheme,
      schemeYear: `${schemeId.replace('VTU_', '')} Scheme`,
      branch: branchInfo,
      semester,
      cycle,
      status,
      officialPdfUrl,
      officialSourcePageUrl,
      officialNoticeUrl: verifRecord?.officialNoticeUrl ?? null,
      lastCheckedAt: verifRecord?.lastCheckedAt ?? null,
      verificationReason,
      checksPassed: verifRecord?.checksPassed ?? [],
      checksFailed: verifRecord?.checksFailed ?? [],
      missingReason,
      subjects,
      sourceDocuments: docs,
    });
  });

  app.get('/api/vtu/coverage', (req, res) => {
    const allSubjects = queryAllSubjects(db);
    const verifRecords = queryVerificationRecords(db);
    const schemeMap = getSchemeMap(db);
    const branches = queryBranches(db);
    let matrix = computeCoverageMatrix(allSubjects, verifRecords, schemeMap, branches);
    const filterScheme = req.query.schemeId ? String(req.query.schemeId) : null;
    if (filterScheme && VALID_SCHEMES.has(filterScheme as SchemeId)) {
      matrix = matrix.filter((r) => r.schemeId === filterScheme);
    }

    const totalCombinations = matrix.length;
    const verifiedCombinations = matrix.filter((r) => r.status === 'VERIFIED').length;
    const noticeOnlyCombinations = matrix.filter(
      (r) => r.status === 'OFFICIAL_NOTICE_ONLY'
    ).length;
    const notYetPublishedCombinations = matrix.filter(
      (r) => r.status === 'NOT_YET_PUBLISHED'
    ).length;
    const failedCombinations = matrix.filter(
      (r) => r.status === 'VERIFICATION_FAILED'
    ).length;
    const lastAuditAt =
      verifRecords.length > 0
        ? verifRecords.reduce(
            (latest, r) => (r.lastCheckedAt > latest ? r.lastCheckedAt : latest),
            verifRecords[0].lastCheckedAt
          )
        : null;

    res.json({
      summary: {
        totalSubjects: allSubjects.length,
        totalCombinations,
        verifiedCombinations,
        noticeOnlyCombinations,
        notYetPublishedCombinations,
        failedCombinations,
        lastAuditAt,
        officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
      },
      coverage: matrix,
      sourceDocuments: querySourceDocuments(db),
    });
  });

  app.get('/api/vtu/verification/history', (req, res) => {
    const schemeId =
      req.query.schemeId && VALID_SCHEMES.has(String(req.query.schemeId) as SchemeId)
        ? (String(req.query.schemeId) as SchemeId)
        : undefined;
    const rawBranch = req.query.branchCode
      ? String(req.query.branchCode).trim().toUpperCase()
      : '';
    const branchCode =
      rawBranch && getBranchByCode(db, rawBranch) ? (rawBranch as BranchCode) : undefined;
    const semRaw = req.query.semester ? Number(req.query.semester) : undefined;
    const semester =
      semRaw !== undefined && Number.isInteger(semRaw) && semRaw >= 1 && semRaw <= 8
        ? semRaw
        : undefined;
    const limit = req.query.limit ? Number(req.query.limit) : 120;

    res.json({
      history: queryVerificationHistory(db, {
        schemeId,
        branchCode,
        semester,
        limit,
      }),
    });
  });

  function appendOptionalSkillLabs(
    baseSubjects: ReturnType<typeof querySemesterSubjects>,
    schemeId: SchemeId,
    branchCode: BranchCode,
    semester: number,
    marks: Record<string, SubjectMarkInput>
  ) {
    if (schemeId !== 'VTU_2025' || semester > 6 || baseSubjects.length === 0) {
      return baseSubjects;
    }
    const extraSlots = new Set<number>();
    for (const key of Object.keys(marks)) {
      const slot = getAdditionalSkillLabSlotFromId(key);
      if (slot !== null) extraSlots.add(slot);
    }
    if (extraSlots.size === 0) return baseSubjects;
    const extras = Array.from(extraSlots)
      .sort((a, b) => a - b)
      .map((slot) => buildAdditionalSkillLabSubject(schemeId, branchCode, semester, slot));
    return [...baseSubjects, ...extras];
  }

  // --- Server-Side Calculation & Predictor API ---
  app.post('/api/calculate/semester', (req, res) => {
    const { schemeId, branchCode, semester, cycle: rawCycle, marks } = req.body ?? {};
    const normalizedBranch = String(branchCode ?? '').trim().toUpperCase();
    if (
      !VALID_SCHEMES.has(schemeId) ||
      !normalizedBranch ||
      !getBranchByCode(db, normalizedBranch) ||
      !Number.isInteger(semester) ||
      semester < 1 ||
      semester > 8
    ) {
      res.status(400).json({ error: 'Invalid scheme, branch, or semester.' });
      return;
    }
    const cycle = parseCycle(rawCycle, semester);
    const safeMarks = (marks && typeof marks === 'object' ? marks : {}) as Record<
      string,
      SubjectMarkInput
    >;
    const baseSubjects = querySemesterSubjects(db, schemeId, normalizedBranch, semester, cycle);
    const subjects = appendOptionalSkillLabs(baseSubjects, schemeId, normalizedBranch, semester, safeMarks);
    const validationErrors = validateMarksMap(subjects, safeMarks);
    if (validationErrors.length > 0) {
      res.status(400).json({ error: validationErrors[0], validationErrors });
      return;
    }
    const summary = calculateSemesterSgpa(subjects, safeMarks);
    logUsageEvent(db, 'CALCULATE_SGPA', { schemeId, branchCode: normalizedBranch, semester });
    res.json(summary);
  });

  app.post('/api/calculate/predict', (req, res) => {
    const { schemeId, branchCode, semester, cycle: rawCycle, marks, targetSgpa, lockEnteredSee } =
      req.body ?? {};
    const normalizedBranch = String(branchCode ?? '').trim().toUpperCase();
    if (
      !VALID_SCHEMES.has(schemeId) ||
      !normalizedBranch ||
      !getBranchByCode(db, normalizedBranch) ||
      !Number.isInteger(semester) ||
      semester < 1 ||
      semester > 8
    ) {
      res.status(400).json({ error: 'Invalid scheme, branch, or semester.' });
      return;
    }
    const parsedTarget = Number(targetSgpa);
    if (!Number.isFinite(parsedTarget) || parsedTarget < 0 || parsedTarget > 10) {
      res.status(400).json({ error: 'Target SGPA must be between 0.00 and 10.00.' });
      return;
    }
    const cycle = parseCycle(rawCycle, semester);
    const safeMarks = (marks && typeof marks === 'object' ? marks : {}) as Record<
      string,
      SubjectMarkInput
    >;
    const baseSubjects = querySemesterSubjects(db, schemeId, normalizedBranch, semester, cycle);
    const subjects = appendOptionalSkillLabs(baseSubjects, schemeId, normalizedBranch, semester, safeMarks);
    const validationErrors = validateMarksMap(subjects, safeMarks);
    if (validationErrors.length > 0) {
      res.status(400).json({ error: validationErrors[0], validationErrors });
      return;
    }
    const prediction = predictTargetSgpa(
      subjects,
      safeMarks,
      parsedTarget,
      lockEnteredSee !== false
    );
    logUsageEvent(db, 'PREDICT_TARGET', { schemeId, branchCode: normalizedBranch, semester });
    res.json(prediction);
  });

  // --- Student Authentication ---
  app.get('/api/auth/me', (req: AuthedRequest, res) => {
    res.json({ user: req.user ?? null });
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, email, usn, password, defaultScheme, defaultBranch } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      name.trim().length < 2 ||
      typeof email !== 'string' ||
      !email.includes('@') ||
      typeof password !== 'string' ||
      password.length < 8
    ) {
      res.status(400).json({
        error: 'Provide a valid name, email address, and password (at least 8 characters).',
      });
      return;
    }
    const usnClean = typeof usn === 'string' && usn.trim() ? usn.trim() : '1VT22CS000';
    const scheme: SchemeId = VALID_SCHEMES.has(defaultScheme) ? defaultScheme : 'VTU_2022';
    const branchCandidate = typeof defaultBranch === 'string' ? defaultBranch.trim().toUpperCase() : 'CSE';
    const branch: BranchCode = getBranchByCode(db, branchCandidate) ? branchCandidate : 'CSE';

    try {
      const user = createUser(db, {
        name,
        email,
        usn: usnClean,
        password,
        role: 'STUDENT',
        defaultScheme: scheme,
        defaultBranch: branch,
      });
      const token = createSession(db, user.id);
      setSessionCookie(req, res, token);
      logUsageEvent(db, 'USER_REGISTERED', { schemeId: scheme, branchCode: branch });
      res.status(201).json({ user, token });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE')) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      res.status(500).json({ error: 'Failed to create account.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const user = authenticateUser(db, email, password);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = createSession(db, user.id);
    setSessionCookie(req, res, token);
    logUsageEvent(db, 'USER_LOGIN', {
      schemeId: user.defaultScheme,
      branchCode: user.defaultBranch,
    });
    res.json({ user, token });
  });

  app.post('/api/auth/logout', (req: AuthedRequest, res) => {
    if (req.sessionToken) {
      deleteSession(db, req.sessionToken);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // --- Protected Student Records & CGPA ---
  app.get('/api/records', requireAuth, (req: AuthedRequest, res) => {
    const records = getStudentSemesterRecords(db, req.user!.id);
    const cgpaSummary = calculateCumulativeCgpa(records);
    res.json({ records, cgpaSummary });
  });

  app.post('/api/records', requireAuth, (req: AuthedRequest, res) => {
    const { schemeId, branchCode, semester, cycle: rawCycle, academicTermLabel, marks } = req.body ?? {};
    const normalizedBranch = String(branchCode ?? '').trim().toUpperCase();
    if (
      !VALID_SCHEMES.has(schemeId) ||
      !normalizedBranch ||
      !getBranchByCode(db, normalizedBranch) ||
      !Number.isInteger(semester) ||
      semester < 1 ||
      semester > 8
    ) {
      res.status(400).json({ error: 'Invalid scheme, branch, or semester.' });
      return;
    }
    const cycle = parseCycle(rawCycle, semester);
    const safeMarks = (marks && typeof marks === 'object' ? marks : {}) as Record<
      string,
      SubjectMarkInput
    >;
    const baseSubjects = querySemesterSubjects(db, schemeId, normalizedBranch, semester, cycle);
    if (baseSubjects.length === 0) {
      res.status(400).json({
        error: 'Cannot save marks for a semester with no verified subjects.',
      });
      return;
    }
    const subjects = appendOptionalSkillLabs(baseSubjects, schemeId, normalizedBranch, semester, safeMarks);
    const validationErrors = validateMarksMap(subjects, safeMarks);
    if (validationErrors.length > 0) {
      res.status(400).json({ error: validationErrors[0], validationErrors });
      return;
    }
    const summary = calculateSemesterSgpa(subjects, safeMarks);

    const validScheme = schemeId as SchemeId;
    const validBranch = normalizedBranch as BranchCode;
    const schemeMap = getSchemeMap(db);
    const cycleSuffix =
      semester <= 2
        ? cycle === 'CHEMISTRY'
          ? ' (Chemistry Cycle)'
          : ' (Physics Cycle)'
        : '';

    const saved = saveStudentSemesterRecord(db, {
      studentId: req.user!.id,
      schemeId: validScheme,
      branchCode: validBranch,
      semester,
      cycle,
      academicTermLabel:
        typeof academicTermLabel === 'string' && academicTermLabel.trim()
          ? academicTermLabel.trim().slice(0, 60)
          : `${schemeMap[validScheme].shortName} · Sem ${semester}${cycleSuffix}`,
      marks: safeMarks,
      sgpa: summary.sgpa,
      totalCredits: summary.totalApplicableCredits,
      totalWeightedPoints: summary.totalWeightedPoints,
      passedAll: summary.passedAll,
    });

    logUsageEvent(db, 'RECORD_SAVED', {
      schemeId: validScheme,
      branchCode: validBranch,
      semester,
    });

    const allRecords = getStudentSemesterRecords(db, req.user!.id);
    const cgpaSummary = calculateCumulativeCgpa(allRecords);
    res.status(201).json({ record: saved, summary, cgpaSummary });
  });

  app.delete('/api/records/:id', requireAuth, (req: AuthedRequest, res) => {
    const recordId = String(req.params.id ?? '');
    const deleted = deleteStudentSemesterRecord(db, recordId, req.user!.id);
    if (!deleted) {
      res.status(404).json({ error: 'Record not found or access denied.' });
      return;
    }
    const allRecords = getStudentSemesterRecords(db, req.user!.id);
    res.json({ ok: true, cgpaSummary: calculateCumulativeCgpa(allRecords) });
  });

  // --- Admin Auth, Catalog Management & Usage Analytics ---
  app.post('/api/admin/auth/setup', (req, res) => {
    const { name, email, password, usn, passcode } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      name.trim().length < 2 ||
      typeof email !== 'string' ||
      !email.includes('@') ||
      typeof password !== 'string' ||
      password.length < 8
    ) {
      res.status(400).json({
        error: 'Provide a valid administrator name, email, and password (at least 8 characters).',
      });
      return;
    }

    const envPasscode = (process.env.GRADEWISE_ADMIN_PASSCODE ?? '').trim();
    const adminExists = hasAnyAdminUser(db);

    if (envPasscode) {
      if (typeof passcode !== 'string') {
        res.status(403).json({ error: 'Server administrator setup passcode is required.' });
        return;
      }
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'Invalid administrator setup passcode.' });
        return;
      }
    } else if (adminExists) {
      res.status(403).json({
        error:
          'An administrator account already exists. Sign in on the Admin Login page or configure GRADEWISE_ADMIN_PASSCODE to authorize another admin.',
      });
      return;
    }

    const adminUsn =
      typeof usn === 'string' && usn.trim() ? usn.trim().toUpperCase().slice(0, 20) : 'ADMIN001';

    try {
      let user;
      try {
        user = createUser(db, {
          name,
          email,
          usn: adminUsn,
          password,
          role: 'ADMIN',
          defaultScheme: 'VTU_2025',
          defaultBranch: 'CSE',
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('UNIQUE') && !adminExists) {
          const normalizedEmail = email.trim().toLowerCase();
          const existingRow = db
            .prepare('SELECT id FROM users WHERE email = ?')
            .get(normalizedEmail) as { id: string } | undefined;
          if (existingRow) {
            promoteUserToAdmin(db, existingRow.id);
            const pwHash = hashPassword(password);
            db.prepare('UPDATE users SET password_hash = ?, name = ?, usn = ? WHERE id = ?').run(
              pwHash,
              name.trim(),
              adminUsn,
              existingRow.id
            );
            user = {
              id: existingRow.id,
              name: name.trim(),
              email: normalizedEmail,
              usn: adminUsn,
              role: 'ADMIN' as const,
              defaultScheme: 'VTU_2025' as SchemeId,
              defaultBranch: 'CSE' as BranchCode,
            };
          } else {
            throw err;
          }
        } else {
          throw err;
        }
      }

      const token = createSession(db, user.id);
      setSessionCookie(req, res, token);
      res.status(201).json({ user, token });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE')) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      res.status(500).json({ error: 'Failed to create administrator account.' });
    }
  });

  app.post('/api/admin/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Administrator email and password are required.' });
      return;
    }
    const user = authenticateUser(db, email, password);
    if (!user) {
      res.status(401).json({ error: 'Invalid administrator email or password.' });
      return;
    }
    if (user.role !== 'ADMIN') {
      res.status(403).json({
        error:
          'Access denied: this account is a normal student account and does not have administrator privileges.',
      });
      return;
    }
    const token = createSession(db, user.id);
    setSessionCookie(req, res, token);
    res.json({ user, token });
  });

  app.get('/api/admin/stats', requireAdmin, (_req, res) => {
    res.json({ stats: getAdminUsageStats(db) });
  });

  function buildValidatedSubject(
    body: Record<string, unknown>,
    existingId?: string
  ): { subject?: VtuSubject; error?: string } {
    const schemeId = String(body.schemeId ?? '') as SchemeId;
    const branchCode = String(body.branchCode ?? '').trim().toUpperCase();
    const semester = Number(body.semester);
    const rawCycle = String(body.cycle ?? 'ALL').toUpperCase();
    const subjectCode = String(body.subjectCode ?? '').trim().toUpperCase();
    const subjectName = String(body.subjectName ?? '').trim();
    const category = String(body.category ?? 'PCC').trim().toUpperCase() as CourseCategory;
    const credits = Number(body.credits);
    const courseType = String(body.courseType ?? 'Theory').trim() as VtuSubject['courseType'];
    const ciePattern = String(
      body.ciePattern ??
        (schemeId === 'VTU_2018' ? 'THEORY_40_60_2018' : 'THEORY_50_50_STANDARD')
    ).trim() as AssessmentPattern;

    if (!VALID_SCHEMES.has(schemeId)) {
      return { error: 'Invalid VTU scheme ID.' };
    }
    if (!branchCode || !getBranchByCode(db, branchCode)) {
      return { error: `Branch "${branchCode}" does not exist. Create or select a valid branch.` };
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 8) {
      return { error: 'Semester must be an integer between 1 and 8.' };
    }
    if (!/^[A-Z0-9-]{3,20}$/.test(subjectCode)) {
      return { error: 'Subject code must be 3–20 uppercase alphanumeric characters.' };
    }
    if (schemeId === 'VTU_2025' && !subjectCode.startsWith('1B')) {
      return {
        error:
          'VTU 2025 Scheme subject codes must start with "1B" (2022 Scheme codes like BCS are rejected).',
      };
    }
    if (subjectName.length < 2 || subjectName.length > 160) {
      return { error: 'Subject name must be between 2 and 160 characters.' };
    }
    if (!VALID_CATEGORIES.has(category)) {
      return { error: `Unsupported course category "${category}".` };
    }
    if (!Number.isInteger(credits) || credits < 0 || credits > 20) {
      return { error: 'Credits must be an integer between 0 and 20.' };
    }
    if (!VALID_COURSE_TYPES.has(courseType)) {
      return { error: `Unsupported course type "${courseType}".` };
    }
    if (!VALID_PATTERNS.has(ciePattern)) {
      return { error: `Unsupported assessment pattern "${ciePattern}".` };
    }

    const cycle: VtuSubject['cycle'] =
      semester <= 2 && (rawCycle === 'PHYSICS' || rawCycle === 'CHEMISTRY')
        ? rawCycle
        : 'ALL';

    const schemeMap = getSchemeMap(db);
    const scheme = schemeMap[schemeId] ?? VTU_SCHEMES[schemeId];
    const sourceUrlRaw = String(body.sourceUrl ?? '').trim() || scheme.officialPortalUrl;
    if (!isSafeHttpUrl(sourceUrlRaw)) {
      return { error: 'Source URL must be a valid http(s):// URL.' };
    }
    if (schemeId === 'VTU_2025' && !isOfficialVtuUrl(sourceUrlRaw)) {
      return {
        error: 'VTU 2025 Scheme subjects require an official https://vtu.ac.in source URL.',
      };
    }

    const is2018 = ciePattern === 'THEORY_40_60_2018' || ciePattern === 'LAB_40_60_2018';
    const isSplitTheory =
      ciePattern === 'THEORY_50_50_STANDARD' ||
      ciePattern === 'THEORY_50_50_MCQ' ||
      ciePattern === 'THEORY_40_60_2018';
    const isCieOnly = ciePattern === 'CIE_ONLY_100' || ciePattern === 'NCMC_ZERO_CREDIT';

    const defaultCieMax = isCieOnly ? 100 : is2018 ? 40 : 50;
    const defaultCie1Max = isSplitTheory ? (is2018 ? 30 : 50) : 0;
    const defaultCie2Max = isSplitTheory ? (is2018 ? 30 : 50) : 0;
    const defaultAssignMax = isSplitTheory ? (is2018 ? 10 : 25) : 0;
    const defaultSeeMax = isCieOnly ? 0 : is2018 ? 60 : 50;
    const defaultSeeRawMax = isCieOnly
      ? 0
      : ciePattern === 'THEORY_50_50_MCQ' ||
          ciePattern === 'SKILL_LAB_50_50' ||
          ciePattern === 'PROJECT_50_50'
        ? 50
        : 100;
    const defaultMinCie = isCieOnly ? 40 : is2018 ? 16 : 20;
    const defaultMinSeeRaw =
      defaultSeeRawMax === 0 ? 0 : defaultSeeRawMax === 50 ? 18 : 35;

    const cieMax =
      body.cieMax !== undefined && Number.isFinite(Number(body.cieMax))
        ? Number(body.cieMax)
        : defaultCieMax;
    const cie1Max =
      body.cie1Max !== undefined && Number.isFinite(Number(body.cie1Max))
        ? Number(body.cie1Max)
        : defaultCie1Max;
    const cie2Max =
      body.cie2Max !== undefined && Number.isFinite(Number(body.cie2Max))
        ? Number(body.cie2Max)
        : defaultCie2Max;
    const assignmentMax =
      body.assignmentMax !== undefined && Number.isFinite(Number(body.assignmentMax))
        ? Number(body.assignmentMax)
        : defaultAssignMax;
    const seeMax =
      body.seeMax !== undefined && Number.isFinite(Number(body.seeMax))
        ? Number(body.seeMax)
        : defaultSeeMax;
    const seeRawMax =
      body.seeRawMax !== undefined && Number.isFinite(Number(body.seeRawMax))
        ? Number(body.seeRawMax)
        : defaultSeeRawMax;
    const minCiePass =
      body.minCiePass !== undefined && Number.isFinite(Number(body.minCiePass))
        ? Number(body.minCiePass)
        : defaultMinCie;
    const minSeeRawPass =
      body.minSeeRawPass !== undefined && Number.isFinite(Number(body.minSeeRawPass))
        ? Number(body.minSeeRawPass)
        : defaultMinSeeRaw;
    const minTotalPass =
      body.minTotalPass !== undefined && Number.isFinite(Number(body.minTotalPass))
        ? Number(body.minTotalPass)
        : 40;

    for (const [label, val] of [
      ['cieMax', cieMax],
      ['cie1Max', cie1Max],
      ['cie2Max', cie2Max],
      ['assignmentMax', assignmentMax],
      ['seeMax', seeMax],
      ['seeRawMax', seeRawMax],
      ['minCiePass', minCiePass],
      ['minSeeRawPass', minSeeRawPass],
      ['minTotalPass', minTotalPass],
    ] as const) {
      if (!Number.isInteger(val) || val < 0 || val > 200) {
        return { error: `${label} must be an integer between 0 and 200.` };
      }
    }

    const seeScalingRule =
      String(body.seeScalingRule ?? '').trim() ||
      (seeRawMax === 0
        ? '100% Continuous Internal Evaluation'
        : seeRawMax === seeMax
          ? `Direct SEE (${seeRawMax} max, min ${minSeeRawPass})`
          : `Raw SEE (${seeRawMax}) scaled to ${seeMax}`);

    const regulationsNote =
      String(body.regulationsNote ?? '').trim() || scheme.passingRulesSummary;

    const cycleTag = semester <= 2 && cycle !== 'ALL' ? `_${cycle}` : '';
    const id =
      existingId ??
      `${schemeId}_${branchCode}_S${semester}${cycleTag}_${subjectCode}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const docId = `DOC_ADMIN_${schemeId}`;
    db.prepare(
      `INSERT OR IGNORE INTO source_documents (
        id, title, url, scheme_id, branch_code, academic_year_version, retrieved_date, verification_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'VERIFIED')`
    ).run(
      docId,
      `${scheme.shortName} Administrator Managed Syllabus`,
      sourceUrlRaw,
      schemeId,
      'COMMON',
      'Admin Managed',
      new Date().toISOString().slice(0, 10)
    );

    return {
      subject: {
        id,
        schemeId,
        branchCode,
        semester,
        cycle,
        subjectCode,
        subjectName,
        category,
        credits,
        courseType,
        cieMax,
        ciePattern,
        cie1Max,
        cie2Max,
        assignmentMax,
        seeMax,
        seeRawMax,
        seeScalingRule,
        minCiePass,
        minSeeRawPass,
        minTotalPass,
        regulationsNote,
        sourceDocId: String(body.sourceDocId ?? '').trim() || docId,
        sourceUrl: sourceUrlRaw,
        verificationStatus: 'VERIFIED',
      },
    };
  }

  app.get('/api/admin/subjects', requireAdmin, (req, res) => {
    const schemeId =
      req.query.schemeId && VALID_SCHEMES.has(String(req.query.schemeId) as SchemeId)
        ? (String(req.query.schemeId) as SchemeId)
        : undefined;
    const branchCode = req.query.branchCode
      ? String(req.query.branchCode).trim().toUpperCase()
      : undefined;
    const semRaw = req.query.semester ? Number(req.query.semester) : undefined;
    const semester =
      semRaw !== undefined && Number.isInteger(semRaw) && semRaw >= 1 && semRaw <= 8
        ? semRaw
        : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;
    res.json({
      subjects: queryAdminSubjects(db, { schemeId, branchCode, semester, search }),
    });
  });

  app.post('/api/admin/subjects', requireAdmin, (req, res) => {
    const built = buildValidatedSubject((req.body ?? {}) as Record<string, unknown>);
    if (built.error || !built.subject) {
      res.status(400).json({ error: built.error ?? 'Invalid subject data.' });
      return;
    }
    const s = built.subject;
    const dup = querySemesterSubjects(
      db,
      s.schemeId,
      s.branchCode,
      s.semester,
      s.cycle === 'CHEMISTRY' ? 'CHEMISTRY' : 'PHYSICS'
    ).find(
      (existing) =>
        existing.subjectCode.toUpperCase() === s.subjectCode.toUpperCase() &&
        (existing.cycle ?? 'ALL') === (s.cycle ?? 'ALL')
    );
    if (dup) {
      res.status(409).json({
        error: `Subject code ${s.subjectCode} already exists in ${s.schemeId} ${s.branchCode} Semester ${s.semester}. Edit the existing entry instead.`,
      });
      return;
    }
    const saved = upsertAdminSubject(db, s);
    res.status(201).json({ subject: saved });
  });

  app.put('/api/admin/subjects/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id ?? '');
    const existing = getSubjectById(db, id);
    if (!existing) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    const mergedBody = {
      ...existing,
      ...(req.body && typeof req.body === 'object' ? req.body : {}),
    } as Record<string, unknown>;
    const built = buildValidatedSubject(mergedBody, existing.id);
    if (built.error || !built.subject) {
      res.status(400).json({ error: built.error ?? 'Invalid subject update.' });
      return;
    }
    const s = built.subject;
    const conflict = queryAdminSubjects(db, {
      schemeId: s.schemeId,
      branchCode: s.branchCode,
      semester: s.semester,
    }).find(
      (other) =>
        other.id !== existing.id &&
        other.subjectCode.toUpperCase() === s.subjectCode.toUpperCase() &&
        (other.cycle ?? 'ALL') === (s.cycle ?? 'ALL')
    );
    if (conflict) {
      res.status(409).json({
        error: `Another subject with code ${s.subjectCode} already exists in ${s.schemeId} ${s.branchCode} Semester ${s.semester}.`,
      });
      return;
    }
    const saved = upsertAdminSubject(db, s);
    res.json({ subject: saved });
  });

  app.delete('/api/admin/subjects/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id ?? '');
    const deleted = deleteAdminSubject(db, id);
    if (!deleted) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.put('/api/admin/schemes/:id', requireAdmin, (req, res) => {
    const schemeId = String(req.params.id ?? '') as SchemeId;
    if (!VALID_SCHEMES.has(schemeId)) {
      res.status(400).json({ error: 'Invalid VTU scheme ID.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch: Record<string, string> = {};
    for (const field of [
      'name',
      'shortName',
      'academicYears',
      'description',
      'officialPortalUrl',
      'cgpaFormulaNote',
      'passingRulesSummary',
    ] as const) {
      if (body[field] !== undefined) {
        const val = String(body[field]).trim();
        if (!val || val.length > 600) {
          res.status(400).json({ error: `${field} must be between 1 and 600 characters.` });
          return;
        }
        if (field === 'officialPortalUrl' && !isSafeHttpUrl(val)) {
          res.status(400).json({ error: 'Official portal URL must use http:// or https://.' });
          return;
        }
        patch[field] = val;
      }
    }
    const updated = updateScheme(db, schemeId, patch);
    if (!updated) {
      res.status(404).json({ error: 'Scheme not found.' });
      return;
    }
    res.json({ scheme: updated });
  });

  app.post('/api/admin/branches', requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const code = String(body.code ?? '').trim().toUpperCase();
    const name = String(body.name ?? '').trim();
    const stream = String(body.stream ?? 'Engineering Stream').trim();
    const rawSchemes = Array.isArray(body.schemesSupported) ? body.schemesSupported : [];
    const schemesSupported = rawSchemes
      .map((s) => String(s) as SchemeId)
      .filter((s) => VALID_SCHEMES.has(s));

    if (!/^[A-Z0-9]{2,10}$/.test(code)) {
      res.status(400).json({ error: 'Branch code must be 2–10 uppercase letters or digits.' });
      return;
    }
    if (name.length < 3 || name.length > 120) {
      res.status(400).json({ error: 'Branch name must be 3–120 characters.' });
      return;
    }
    if (stream.length < 2 || stream.length > 80) {
      res.status(400).json({ error: 'Stream name must be 2–80 characters.' });
      return;
    }
    if (schemesSupported.length === 0) {
      res.status(400).json({ error: 'Select at least one supported VTU scheme.' });
      return;
    }
    const branch = upsertBranch(db, { code, name, stream, schemesSupported });
    res.status(201).json({ branch });
  });

  app.put('/api/admin/branches/:code', requireAdmin, (req, res) => {
    const code = String(req.params.code ?? '').trim().toUpperCase();
    const existing = getBranchByCode(db, code);
    if (!existing) {
      res.status(404).json({ error: 'Branch not found.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = body.name !== undefined ? String(body.name).trim() : existing.name;
    const stream = body.stream !== undefined ? String(body.stream).trim() : existing.stream;
    const schemesSupported = Array.isArray(body.schemesSupported)
      ? body.schemesSupported
          .map((s) => String(s) as SchemeId)
          .filter((s) => VALID_SCHEMES.has(s))
      : existing.schemesSupported;

    if (name.length < 3 || name.length > 120) {
      res.status(400).json({ error: 'Branch name must be 3–120 characters.' });
      return;
    }
    if (schemesSupported.length === 0) {
      res.status(400).json({ error: 'Select at least one supported VTU scheme.' });
      return;
    }
    const branch = upsertBranch(db, { code, name, stream, schemesSupported });
    res.json({ branch });
  });

  app.delete('/api/admin/branches/:code', requireAdmin, (req, res) => {
    const code = String(req.params.code ?? '').trim().toUpperCase();
    const all = queryBranches(db);
    if (all.length <= 1) {
      res.status(400).json({ error: 'Cannot delete the last remaining engineering branch.' });
      return;
    }
    const deleted = deleteBranch(db, code);
    if (!deleted) {
      res.status(404).json({ error: 'Branch not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/documents', requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const id =
      String(body.id ?? '').trim() ||
      `DOC_ADMIN_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const title = String(body.title ?? '').trim();
    const url = String(body.url ?? '').trim();
    const schemeId = String(body.schemeId ?? 'VTU_2025') as SchemeId;
    const branchRaw = String(body.branchCode ?? 'COMMON').trim().toUpperCase();
    const academicYearVersion = String(body.academicYearVersion ?? 'Admin Updated').trim();
    const retrievedDate =
      String(body.retrievedDate ?? '').trim() || new Date().toISOString().slice(0, 10);
    const verificationStatus = String(
      body.verificationStatus ?? 'VERIFIED'
    ) as VerificationStatus;

    if (!VALID_SCHEMES.has(schemeId)) {
      res.status(400).json({ error: 'Invalid VTU scheme ID.' });
      return;
    }
    if (branchRaw !== 'COMMON' && !getBranchByCode(db, branchRaw)) {
      res.status(400).json({ error: 'Invalid branch code for document.' });
      return;
    }
    if (title.length < 3 || title.length > 200) {
      res.status(400).json({ error: 'Document title must be 3–200 characters.' });
      return;
    }
    if (!isSafeHttpUrl(url)) {
      res.status(400).json({ error: 'Valid http(s):// URL required.' });
      return;
    }
    if (schemeId === 'VTU_2025' && !isOfficialVtuUrl(url)) {
      res.status(400).json({
        error: 'VTU 2025 Scheme documents require an official https://vtu.ac.in URL.',
      });
      return;
    }
    if (!VALID_VERIFICATION_STATUSES.has(verificationStatus)) {
      res.status(400).json({ error: 'Invalid verification status.' });
      return;
    }

    const doc: SourceDocument = upsertSourceDocument(db, {
      id,
      title,
      url,
      schemeId,
      branchCode: branchRaw as BranchCode | 'COMMON',
      academicYearVersion,
      retrievedDate,
      verificationStatus,
    });
    res.status(201).json({ document: doc });
  });

  app.delete('/api/admin/documents/:id', requireAdmin, (req, res) => {
    const id = String(req.params.id ?? '');
    const deleted = deleteSourceDocument(db, id);
    if (!deleted) {
      res.status(404).json({ error: 'Source document not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.put('/api/admin/verification', requireAdmin, (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const schemeId = String(body.schemeId ?? '') as SchemeId;
    const branchCode = String(body.branchCode ?? '').trim().toUpperCase();
    const semester = Number(body.semester);
    const status = String(body.status ?? '') as VerificationStatus;
    const officialPdfUrlRaw = body.officialPdfUrl ? String(body.officialPdfUrl).trim() : '';
    const officialNoticeUrlRaw = body.officialNoticeUrl
      ? String(body.officialNoticeUrl).trim()
      : '';
    const officialSourcePageUrl =
      String(body.officialSourcePageUrl ?? '').trim() || VTU_OFFICIAL_SOURCE_PAGE;
    const verificationReason = String(body.verificationReason ?? '').trim();

    if (
      !VALID_SCHEMES.has(schemeId) ||
      !branchCode ||
      !getBranchByCode(db, branchCode) ||
      !Number.isInteger(semester) ||
      semester < 1 ||
      semester > 8
    ) {
      res.status(400).json({ error: 'Invalid scheme, branch, or semester.' });
      return;
    }
    if (!VALID_VERIFICATION_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid verification status.' });
      return;
    }
    if (!isSafeHttpUrl(officialSourcePageUrl)) {
      res.status(400).json({ error: 'Official source page URL must be a valid URL.' });
      return;
    }
    if (officialPdfUrlRaw && !isSafeHttpUrl(officialPdfUrlRaw)) {
      res.status(400).json({ error: 'Official PDF URL must be a valid URL.' });
      return;
    }
    if (officialNoticeUrlRaw && !isSafeHttpUrl(officialNoticeUrlRaw)) {
      res.status(400).json({ error: 'Official Notice URL must be a valid URL.' });
      return;
    }
    if (schemeId === 'VTU_2025' && status === 'VERIFIED') {
      if (!officialPdfUrlRaw || !isOfficialVtuUrl(officialPdfUrlRaw)) {
        res.status(400).json({
          error:
            'VTU 2025 VERIFIED status strictly requires an official https://vtu.ac.in detailed syllabus PDF URL.',
        });
        return;
      }
    }
    if (verificationReason.length < 5 || verificationReason.length > 500) {
      res.status(400).json({ error: 'Verification reason / academic note must be 5–500 characters.' });
      return;
    }

    const record: VerificationRecord = {
      schemeId,
      schemeYear: `${schemeId.replace('VTU_', '')} Scheme`,
      branchCode,
      semester,
      status,
      officialPdfUrl: status === 'VERIFIED' ? officialPdfUrlRaw || officialSourcePageUrl : null,
      officialSourcePageUrl,
      officialNoticeUrl: officialNoticeUrlRaw || null,
      lastCheckedAt: new Date().toISOString(),
      verificationReason,
      checksPassed:
        status === 'VERIFIED'
          ? ['Administrator verified against official VTU source', `Checked ${branchCode} Semester ${semester}`]
          : ['Administrator reviewed official VTU source'],
      checksFailed: status === 'VERIFIED' ? [] : [verificationReason],
    };
    recordVerificationResult(db, record, 'MANUAL_RECHECK');
    res.json({ record });
  });

  // --- Admin Syllabus Ingestion & Verification Workflow ---
  app.get('/api/admin/status', (req: AuthedRequest, res) => {
    const envPasscodeConfigured = Boolean(
      process.env.GRADEWISE_ADMIN_PASSCODE && process.env.GRADEWISE_ADMIN_PASSCODE.trim()
    );
    const adminExists = hasAnyAdminUser(db);
    res.json({
      adminConfigured: adminExists || envPasscodeConfigured,
      envPasscodeConfigured,
      canClaimInitialAdmin: !adminExists && !envPasscodeConfigured,
      isAdmin: req.user?.role === 'ADMIN',
    });
  });

  app.post('/api/admin/claim', requireAuth, (req: AuthedRequest, res) => {
    const envPasscode = (process.env.GRADEWISE_ADMIN_PASSCODE ?? '').trim();
    const adminExists = hasAnyAdminUser(db);
    const { passcode } = req.body ?? {};

    if (envPasscode) {
      if (typeof passcode !== 'string') {
        res.status(403).json({ error: 'Admin passcode required.' });
        return;
      }
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'Invalid admin passcode.' });
        return;
      }
      promoteUserToAdmin(db, req.user!.id);
      res.json({ ok: true, role: 'ADMIN' });
      return;
    }

    if (adminExists && req.user!.role !== 'ADMIN') {
      res.status(403).json({
        error: 'An administrator is already configured. Set GRADEWISE_ADMIN_PASSCODE to promote additional accounts.',
      });
      return;
    }

    promoteUserToAdmin(db, req.user!.id);
    res.json({ ok: true, role: 'ADMIN' });
  });

  app.get('/api/admin/drafts', requireAdmin, (_req, res) => {
    res.json({ drafts: queryDrafts(db) });
  });

  app.post('/api/admin/ingest', requireAdmin, (req, res) => {
    const { schemeId, branchCode, semester, sourceTitle, sourceUrl, rawContent } =
      req.body ?? {};
    const normalizedBranch = String(branchCode ?? '').trim().toUpperCase();

    if (
      !VALID_SCHEMES.has(schemeId) ||
      !normalizedBranch ||
      !getBranchByCode(db, normalizedBranch) ||
      !Number.isInteger(semester) ||
      semester < 1 ||
      semester > 8
    ) {
      res.status(400).json({ error: 'Invalid scheme, branch, or semester.' });
      return;
    }

    if (typeof sourceTitle !== 'string' || !sourceTitle.trim()) {
      res.status(400).json({ error: 'Official source document title is required.' });
      return;
    }

    if (typeof sourceUrl !== 'string' || !isSafeHttpUrl(sourceUrl.trim())) {
      res.status(400).json({ error: 'Valid https:// official source URL is required.' });
      return;
    }

    if (schemeId === 'VTU_2025' && !isOfficialVtuUrl(sourceUrl.trim())) {
      res.status(400).json({
        error:
          'VTU 2025 Scheme syllabus ingestion strictly requires an official https://vtu.ac.in PDF URL. Third-party domains and 2022 Scheme copies are rejected.',
      });
      return;
    }

    if (typeof rawContent !== 'string' || !rawContent.trim()) {
      res.status(400).json({ error: 'Provide syllabus rows (CSV or pipe-delimited text).' });
      return;
    }

    const existingSubjects = querySemesterSubjects(db, schemeId, normalizedBranch, semester);
    const existingByCode = new Map(
      existingSubjects.map((s) => [s.subjectCode.toUpperCase(), s.id])
    );

    const lines = rawContent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'));

    const insertedDrafts: SyllabusDraftItem[] = [];
    const insertStmt = db.prepare(`
      INSERT INTO syllabus_drafts (
        id, scheme_id, branch_code, semester, subject_code, subject_name,
        category, credits, cie_pattern, source_title, source_url,
        duplicate_of_id, validation_errors_json, review_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)
    `);

    const now = new Date().toISOString();
    for (const line of lines) {
      // Supports either "CODE | NAME | CREDITS | CATEGORY | PATTERN" or CSV "CODE,NAME,CREDITS,CATEGORY,PATTERN"
      const cols = line.includes('|')
        ? line.split('|').map((c) => c.trim())
        : line.split(',').map((c) => c.trim());

      const subjectCode = (cols[0] ?? '').toUpperCase();
      const subjectName = cols[1] ?? '';
      const creditsNum = Number(cols[2] ?? 3);
      const categoryRaw = (cols[3] ?? 'PCC').toUpperCase() as CourseCategory;
      const patternRaw = (cols[4] ??
        (schemeId === 'VTU_2018'
          ? 'THEORY_40_60_2018'
          : 'THEORY_50_50_STANDARD')) as AssessmentPattern;

      const validationErrors: string[] = [];
      if (!subjectCode || subjectCode.length < 4) {
        validationErrors.push('Invalid subject code');
      }
      if (schemeId === 'VTU_2025' && !subjectCode.startsWith('1B')) {
        validationErrors.push(
          'VTU 2025 Scheme course codes must start with "1B" (2022 Scheme codes like BCS/BES rejected)'
        );
      }
      if (!subjectName || subjectName.length < 3) {
        validationErrors.push('Missing official subject name');
      }
      if (!Number.isInteger(creditsNum) || creditsNum < 0 || creditsNum > 20) {
        validationErrors.push('Credits must be an integer between 0 and 20');
      }
      if (!VALID_CATEGORIES.has(categoryRaw)) {
        validationErrors.push(`Unsupported category "${categoryRaw}"`);
      }
      if (!VALID_PATTERNS.has(patternRaw)) {
        validationErrors.push(`Unsupported assessment pattern "${patternRaw}"`);
      }

      const duplicateOfId = existingByCode.get(subjectCode) ?? null;
      if (duplicateOfId) {
        validationErrors.push(`Duplicate of verified subject ${duplicateOfId}`);
      }

      const id = crypto.randomUUID();
      insertStmt.run(
        id,
        schemeId,
        normalizedBranch,
        semester,
        subjectCode,
        subjectName,
        VALID_CATEGORIES.has(categoryRaw) ? categoryRaw : 'PCC',
        Number.isFinite(creditsNum) ? creditsNum : 3,
        VALID_PATTERNS.has(patternRaw) ? patternRaw : 'THEORY_50_50_STANDARD',
        sourceTitle.trim(),
        sourceUrl.trim(),
        duplicateOfId,
        JSON.stringify(validationErrors),
        now
      );

      insertedDrafts.push({
        id,
        schemeId,
        branchCode: normalizedBranch,
        semester,
        subjectCode,
        subjectName,
        category: VALID_CATEGORIES.has(categoryRaw) ? categoryRaw : 'PCC',
        credits: Number.isFinite(creditsNum) ? creditsNum : 3,
        ciePattern: VALID_PATTERNS.has(patternRaw) ? patternRaw : 'THEORY_50_50_STANDARD',
        sourceTitle: sourceTitle.trim(),
        sourceUrl: sourceUrl.trim(),
        duplicateOfId,
        validationErrors,
        reviewStatus: 'PENDING',
        createdAt: now,
      });
    }

    res.status(201).json({ drafts: insertedDrafts });
  });

  app.post('/api/admin/drafts/:id/approve', requireAdmin, (req, res) => {
    const id = String(req.params.id ?? '');
    const row = db
      .prepare('SELECT * FROM syllabus_drafts WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Draft not found.' });
      return;
    }

    const errors = JSON.parse(String(row.validation_errors_json)) as string[];
    const nonDuplicateErrors = errors.filter((e) => !e.startsWith('Duplicate'));
    if (nonDuplicateErrors.length > 0) {
      res.status(400).json({
        error: `Cannot publish draft with validation errors: ${nonDuplicateErrors.join('; ')}`,
      });
      return;
    }

    const schemeId = String(row.scheme_id) as SchemeId;
    const branchCode = String(row.branch_code) as BranchCode;
    const semester = Number(row.semester);
    const subjectCode = String(row.subject_code);
    const subjectName = String(row.subject_name);
    const category = String(row.category) as CourseCategory;
    const credits = Number(row.credits);
    const pattern = String(row.cie_pattern) as AssessmentPattern;
    const sourceTitle = String(row.source_title);
    const sourceUrl = String(row.source_url);

    if (schemeId === 'VTU_2025' && (!isOfficialVtuUrl(sourceUrl) || !subjectCode.startsWith('1B'))) {
      res.status(400).json({
        error:
          'VTU 2025 Scheme draft rejected: requires an official https://vtu.ac.in URL and 2025-Scheme "1B*" course code.',
      });
      return;
    }

    const docId = `DOC_INGEST_${schemeId}_${branchCode}_S${semester}`;
    upsertSourceDocument(db, {
      id: docId,
      title: sourceTitle,
      url: sourceUrl,
      schemeId,
      branchCode,
      academicYearVersion: 'Admin Verified Import',
      retrievedDate: new Date().toISOString().slice(0, 10),
      verificationStatus: 'VERIFIED',
    });

    const subjId = `${schemeId}_${branchCode}_S${semester}_${subjectCode}`;
    const is2018 = pattern === 'THEORY_40_60_2018' || pattern === 'LAB_40_60_2018';
    const cieMax = pattern === 'CIE_ONLY_100' || pattern === 'NCMC_ZERO_CREDIT' ? 100 : is2018 ? 40 : 50;
    const seeMax = pattern === 'CIE_ONLY_100' || pattern === 'NCMC_ZERO_CREDIT' ? 0 : is2018 ? 60 : 50;
    const seeRawMax =
      pattern === 'CIE_ONLY_100' || pattern === 'NCMC_ZERO_CREDIT'
        ? 0
        : pattern === 'THEORY_50_50_MCQ' ||
            pattern === 'PROJECT_50_50' ||
            pattern === 'SKILL_LAB_50_50'
          ? 50
          : 100;
    const dynamicSchemes = getSchemeMap(db);
    const regulationsNote =
      dynamicSchemes[schemeId]?.passingRulesSummary ?? VTU_SCHEMES[schemeId].passingRulesSummary;

    upsertAdminSubject(db, {
      id: subjId,
      schemeId,
      branchCode,
      semester,
      cycle: semester <= 2 ? 'ALL' : 'ALL',
      subjectCode,
      subjectName,
      category,
      credits,
      courseType:
        category === 'PCCL'
          ? 'Laboratory'
          : category === 'IPCC'
            ? 'Integrated (IPCC)'
            : pattern === 'SKILL_LAB_50_50'
              ? 'Ability Enhancement'
              : 'Theory',
      cieMax,
      ciePattern: pattern,
      cie1Max: pattern.startsWith('THEORY_50_50')
        ? 50
        : is2018 && pattern === 'THEORY_40_60_2018'
          ? 30
          : 0,
      cie2Max: pattern.startsWith('THEORY_50_50')
        ? 50
        : is2018 && pattern === 'THEORY_40_60_2018'
          ? 30
          : 0,
      assignmentMax: pattern.startsWith('THEORY_50_50')
        ? 25
        : is2018 && pattern === 'THEORY_40_60_2018'
          ? 10
          : 0,
      seeMax,
      seeRawMax,
      seeScalingRule:
        seeRawMax === 0
          ? '100% Continuous Internal Evaluation'
          : `Raw SEE (${seeRawMax}) scaled to ${seeMax}`,
      minCiePass: is2018 ? 16 : pattern === 'CIE_ONLY_100' || pattern === 'NCMC_ZERO_CREDIT' ? 40 : 20,
      minSeeRawPass: seeRawMax === 0 ? 0 : seeRawMax === 50 ? 18 : 35,
      minTotalPass: 40,
      regulationsNote,
      sourceDocId: docId,
      sourceUrl,
      verificationStatus: 'VERIFIED',
    });

    db.prepare("UPDATE syllabus_drafts SET review_status = 'APPROVED' WHERE id = ?").run(id);
    res.json({ ok: true, subjectId: subjId });
  });

  app.post('/api/admin/drafts/:id/reject', requireAdmin, (req, res) => {
    const id = String(req.params.id ?? '');
    db.prepare("UPDATE syllabus_drafts SET review_status = 'REJECTED' WHERE id = ?").run(id);
    res.json({ ok: true });
  });

  let isLiveAuditRunning = false;
  app.post('/api/admin/verify-vtu2025', requireAdmin, async (_req, res) => {
    if (isLiveAuditRunning) {
      res.status(409).json({
        error: 'A live VTU 2025 portal audit is already in progress. Please wait a few seconds.',
      });
      return;
    }
    isLiveAuditRunning = true;
    try {
      const auditResult = await runVtu2025VerificationAudit(db, {
        fetchRemote: true,
        triggerType: 'MANUAL_RECHECK',
      });
      res.json({
        ok: true,
        checkedAt: auditResult.checkedAt,
        portalReachable: auditResult.portalReachable,
        counts: auditResult.counts,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Live VTU portal verification failed.';
      res.status(502).json({ error: msg });
    } finally {
      isLiveAuditRunning = false;
    }
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('API Error:', err);
    if (!res.headersSent) {
      const msg = err instanceof Error ? err.message : 'Internal Server Error';
      res.status(500).json({ error: msg });
    }
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT ?? 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd && fs.existsSync(path.resolve(process.cwd(), 'vite.config.ts'))) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`GradeWise server listening on http://0.0.0.0:${port}`);

    // Periodic automatic recheck against official https://vtu.ac.in/en/b-e-scheme-syllabus/
    if (process.env.DISABLE_AUTO_VTU_RECHECK !== '1') {
      let scheduledRunning = false;
      const runScheduledCheck = async () => {
        if (scheduledRunning) return;
        scheduledRunning = true;
        try {
          const db = getDb();
          await runVtu2025VerificationAudit(db, {
            fetchRemote: true,
            triggerType: 'SCHEDULED_RECHECK',
          });
        } catch {
          // Non-fatal background audit failure; keeps prior state & retries next cycle
        } finally {
          scheduledRunning = false;
        }
      };

      // Initial background live check 5s after boot, then every 6 hours
      setTimeout(() => {
        void runScheduledCheck();
      }, 5000).unref();
      setInterval(() => {
        void runScheduledCheck();
      }, 6 * 60 * 60 * 1000).unref();
    }
  });
}

// Only auto-start when run directly as entry point
const isMainModule =
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith('server.ts');

if (isMainModule) {
  startServer().catch((err) => {
    console.error('Failed to start GradeWise server:', err);
    process.exit(1);
  });
}
