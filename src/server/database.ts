import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminUsageStats,
  AssessmentPattern,
  BranchCode,
  CourseCategory,
  FirstYearCycle,
  GradeBoundary,
  SavedSemesterRecord,
  SchemeId,
  SourceDocument,
  StudentUser,
  SubjectMarkInput,
  SyllabusDraftItem,
  VerificationHistoryEntry,
  VerificationRecord,
  VerificationStatus,
  VtuBranch,
  VtuScheme,
  VtuSubject,
} from '../shared/types.ts';
import {
  buildVerifiedVtuCatalog,
  OFFICIAL_SOURCE_DOCUMENTS,
} from './vtuCatalog.ts';
import { VTU_BRANCHES, VTU_SCHEMES } from '../shared/vtuSchemes.ts';
import { seedInitialVtu2025Verification } from './vtuVerifier.ts';

let dbInstance: DatabaseSync | null = null;

function isDatabaseHealthy(db: DatabaseSync): boolean {
  try {
    const rows = db.prepare('PRAGMA integrity_check(10)').all() as Array<{
      integrity_check?: string;
    }>;
    return rows.length === 1 && rows[0]?.integrity_check === 'ok';
  } catch {
    return false;
  }
}

function trySalvageRows(corruptDb: DatabaseSync, table: string): Record<string, unknown>[] {
  try {
    return corruptDb.prepare(`SELECT * FROM "${table}"`).all() as Record<string, unknown>[];
  } catch {
    return [];
  }
}

function openOrRepairDatabase(resolved: string): DatabaseSync {
  let db = new DatabaseSync(resolved);
  db.exec('PRAGMA busy_timeout = 5000;');

  if (!isDatabaseHealthy(db)) {
    try {
      db.exec('REINDEX;');
    } catch {
      // Ignore REINDEX error and rebuild cleanly below
    }

    if (!isDatabaseHealthy(db) && resolved !== ':memory:') {
      const salvagedUsers = trySalvageRows(db, 'users');
      const salvagedRecords = trySalvageRows(db, 'student_semester_records');
      const salvagedAdminCfg = trySalvageRows(db, 'admin_config');
      const salvagedSchemes = trySalvageRows(db, 'vtu_schemes');
      const salvagedBranches = trySalvageRows(db, 'vtu_branches');
      const salvagedSubjOverrides = trySalvageRows(db, 'subject_overrides');
      const salvagedDocOverrides = trySalvageRows(db, 'doc_overrides');
      const salvagedDrafts = trySalvageRows(db, 'syllabus_drafts');

      try {
        db.close();
      } catch {
        // Ignore close error on malformed file
      }

      for (const suffix of ['', '-wal', '-shm', '-journal']) {
        const target = `${resolved}${suffix}`;
        if (fs.existsSync(target)) {
          fs.rmSync(target, { force: true });
        }
      }

      db = new DatabaseSync(resolved);
      db.exec('PRAGMA busy_timeout = 5000;');
      db.exec('PRAGMA journal_mode = DELETE;');
      db.exec('PRAGMA foreign_keys = ON;');
      initializeSchema(db);

      const copyRows = (table: string, rows: Record<string, unknown>[]) => {
        if (rows.length === 0) return;
        const cols = Object.keys(rows[0]);
        if (cols.length === 0) return;
        const placeholders = cols.map(() => '?').join(', ');
        const stmt = db.prepare(
          `INSERT OR IGNORE INTO "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${placeholders})`
        );
        for (const r of rows) {
          try {
            stmt.run(...cols.map((c) => r[c] as string | number | null));
          } catch {
            // Skip invalid salvaged rows
          }
        }
      };

      copyRows('admin_config', salvagedAdminCfg);
      copyRows('users', salvagedUsers);
      copyRows('student_semester_records', salvagedRecords);
      copyRows('vtu_schemes', salvagedSchemes);
      copyRows('vtu_branches', salvagedBranches);
      copyRows('subject_overrides', salvagedSubjOverrides);
      copyRows('doc_overrides', salvagedDocOverrides);
      copyRows('syllabus_drafts', salvagedDrafts);
      return db;
    }
  }

  // Switch from WAL to atomic DELETE journal mode to prevent sidecar corruption across restarts
  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  } catch {
    // Ignore if not currently in WAL mode
  }
  db.exec('PRAGMA journal_mode = DELETE;');
  db.exec('PRAGMA foreign_keys = ON;');
  return db;
}

export function getDb(dbPath?: string): DatabaseSync {
  if (dbInstance) return dbInstance;
  const resolved = dbPath ?? path.resolve(process.cwd(), 'gradewise.db');
  const db = openOrRepairDatabase(resolved);
  initializeSchema(db);
  seedCatalogIfEmpty(db);
  dbInstance = db;
  return db;
}

export function resetDbForTests(db: DatabaseSync) {
  dbInstance = db;
  db.exec('PRAGMA foreign_keys = ON;');
  initializeSchema(db);
  seedCatalogIfEmpty(db);
}

function initializeSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS source_documents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      scheme_id TEXT NOT NULL,
      branch_code TEXT NOT NULL,
      academic_year_version TEXT NOT NULL,
      retrieved_date TEXT NOT NULL,
      verification_status TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vtu_subjects (
      id TEXT PRIMARY KEY,
      scheme_id TEXT NOT NULL,
      branch_code TEXT NOT NULL,
      semester INTEGER NOT NULL,
      cycle TEXT NOT NULL DEFAULT 'ALL',
      subject_code TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      category TEXT NOT NULL,
      credits INTEGER NOT NULL,
      course_type TEXT NOT NULL,
      cie_max INTEGER NOT NULL,
      cie_pattern TEXT NOT NULL,
      cie1_max INTEGER NOT NULL,
      cie2_max INTEGER NOT NULL,
      assignment_max INTEGER NOT NULL,
      see_max INTEGER NOT NULL,
      see_raw_max INTEGER NOT NULL,
      see_scaling_rule TEXT NOT NULL,
      min_cie_pass INTEGER NOT NULL,
      min_see_raw_pass INTEGER NOT NULL,
      min_total_pass INTEGER NOT NULL,
      regulations_note TEXT NOT NULL,
      source_doc_id TEXT NOT NULL,
      source_url TEXT NOT NULL,
      verification_status TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_subjects_lookup
      ON vtu_subjects (scheme_id, branch_code, semester);

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      usn TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'STUDENT',
      default_scheme TEXT NOT NULL DEFAULT 'VTU_2022',
      default_branch TEXT NOT NULL DEFAULT 'CSE',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS student_semester_records (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      scheme_id TEXT NOT NULL,
      branch_code TEXT NOT NULL,
      semester INTEGER NOT NULL,
      cycle TEXT,
      academic_term_label TEXT NOT NULL,
      marks_json TEXT NOT NULL,
      sgpa REAL NOT NULL,
      total_credits INTEGER NOT NULL,
      total_weighted_points INTEGER NOT NULL,
      passed_all INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(student_id, scheme_id, branch_code, semester),
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS syllabus_drafts (
      id TEXT PRIMARY KEY,
      scheme_id TEXT NOT NULL,
      branch_code TEXT NOT NULL,
      semester INTEGER NOT NULL,
      subject_code TEXT NOT NULL,
      subject_name TEXT NOT NULL,
      category TEXT NOT NULL,
      credits INTEGER NOT NULL,
      cie_pattern TEXT NOT NULL,
      source_title TEXT NOT NULL,
      source_url TEXT NOT NULL,
      duplicate_of_id TEXT,
      validation_errors_json TEXT NOT NULL,
      review_status TEXT NOT NULL DEFAULT 'PENDING',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS syllabus_verification (
      scheme_id TEXT NOT NULL,
      scheme_year TEXT NOT NULL,
      branch_code TEXT NOT NULL,
      semester INTEGER NOT NULL,
      status TEXT NOT NULL,
      official_pdf_url TEXT,
      official_source_page_url TEXT NOT NULL,
      official_notice_url TEXT,
      last_checked_at TEXT NOT NULL,
      verification_reason TEXT NOT NULL,
      checks_passed_json TEXT NOT NULL,
      checks_failed_json TEXT NOT NULL,
      PRIMARY KEY (scheme_id, branch_code, semester)
    );

    CREATE TABLE IF NOT EXISTS verification_history (
      id TEXT PRIMARY KEY,
      scheme_id TEXT NOT NULL,
      branch_code TEXT NOT NULL,
      semester INTEGER NOT NULL,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      official_pdf_url TEXT,
      official_source_page_url TEXT NOT NULL,
      checked_at TEXT NOT NULL,
      reason TEXT NOT NULL,
      trigger_type TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_verif_history_lookup
      ON verification_history (scheme_id, branch_code, semester, checked_at DESC);

    CREATE TABLE IF NOT EXISTS vtu_schemes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      academic_years TEXT NOT NULL,
      description TEXT NOT NULL,
      official_portal_url TEXT NOT NULL,
      cgpa_formula_note TEXT NOT NULL,
      passing_rules_summary TEXT NOT NULL,
      grade_scale_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS vtu_branches (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      stream TEXT NOT NULL,
      schemes_supported_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subject_overrides (
      subject_id TEXT PRIMARY KEY,
      override_type TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS doc_overrides (
      doc_id TEXT PRIMARY KEY,
      override_type TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS usage_events (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      scheme_id TEXT,
      branch_code TEXT,
      semester INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_usage_events_type_time
      ON usage_events (event_type, created_at DESC);
  `);

  // Safe schema migrations for existing gradewise.db databases
  const subjCols = db
    .prepare('PRAGMA table_info(vtu_subjects)')
    .all() as Array<{ name: string }>;
  if (!subjCols.some((c) => c.name === 'cycle')) {
    db.exec("ALTER TABLE vtu_subjects ADD COLUMN cycle TEXT NOT NULL DEFAULT 'ALL';");
  }

  const recCols = db
    .prepare('PRAGMA table_info(student_semester_records)')
    .all() as Array<{ name: string }>;
  if (!recCols.some((c) => c.name === 'cycle')) {
    db.exec('ALTER TABLE student_semester_records ADD COLUMN cycle TEXT;');
  }
}

function seedCatalogIfEmpty(db: DatabaseSync) {
  const now = new Date().toISOString();
  const insertScheme = db.prepare(`
    INSERT OR IGNORE INTO vtu_schemes (
      id, name, short_name, academic_years, description, official_portal_url,
      cgpa_formula_note, passing_rules_summary, grade_scale_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertBranch = db.prepare(`
    INSERT OR IGNORE INTO vtu_branches (
      code, name, stream, schemes_supported_json, updated_at
    ) VALUES (?, ?, ?, ?, ?)
  `);

  const insertDoc = db.prepare(`
    INSERT OR REPLACE INTO source_documents (
      id, title, url, scheme_id, branch_code, academic_year_version, retrieved_date, verification_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertSubj = db.prepare(`
    INSERT OR REPLACE INTO vtu_subjects (
      id, scheme_id, branch_code, semester, cycle, subject_code, subject_name,
      category, credits, course_type, cie_max, cie_pattern, cie1_max, cie2_max,
      assignment_max, see_max, see_raw_max, see_scaling_rule, min_cie_pass,
      min_see_raw_pass, min_total_pass, regulations_note, source_doc_id,
      source_url, verification_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const catalog = buildVerifiedVtuCatalog();
  db.exec('BEGIN');
  try {
    // Seed VTU schemes (INSERT OR IGNORE preserves admin edits)
    for (const sch of Object.values(VTU_SCHEMES)) {
      insertScheme.run(
        sch.id,
        sch.name,
        sch.shortName,
        sch.academicYears,
        sch.description,
        sch.officialPortalUrl,
        sch.cgpaFormulaNote,
        sch.passingRulesSummary,
        JSON.stringify(sch.gradeScale),
        now
      );
    }

    // Seed VTU branches once per DB so admin-deleted branches remain deleted
    const branchesSeeded = db
      .prepare("SELECT value FROM admin_config WHERE key = 'branches_seeded_v1'")
      .get() as { value: string } | undefined;
    if (!branchesSeeded) {
      for (const br of VTU_BRANCHES) {
        insertBranch.run(
          br.code,
          br.name,
          br.stream,
          JSON.stringify(br.schemesSupported),
          now
        );
      }
      db.prepare(
        "INSERT OR REPLACE INTO admin_config (key, value) VALUES ('branches_seeded_v1', '1')"
      ).run();
    }

    // Remove stale/unverified seeded VTU 2025 subjects, any Sem >= 5 pre-audit rows,
    // and any 2022-style non-1B course codes mistakenly stored under VTU_2025.
    db.exec(
      "DELETE FROM vtu_subjects WHERE scheme_id = 'VTU_2025' AND (source_doc_id NOT LIKE 'DOC_INGEST_%' AND source_doc_id NOT LIKE 'DOC_ADMIN_%') AND (subject_code NOT LIKE '1B%' OR semester >= 5)"
    );
    db.exec(
      "DELETE FROM source_documents WHERE scheme_id = 'VTU_2025' AND id NOT LIKE 'DOC_INGEST_%' AND id NOT LIKE 'DOC_ADMIN_%'"
    );
    // Clean up any pre-cycle Sem 1/2 catalog rows so switching to explicit P/C cycles never duplicates
    db.exec(
      "DELETE FROM vtu_subjects WHERE semester <= 2 AND cycle = 'ALL' AND source_doc_id NOT LIKE 'DOC_INGEST_%' AND source_doc_id NOT LIKE 'DOC_ADMIN_%'"
    );
    // Purge NSS mandatory non-credit courses from calculator catalog
    db.exec(
      "DELETE FROM vtu_subjects WHERE (subject_code LIKE '%NSS%' OR subject_code LIKE '%NSK%' OR subject_name LIKE '%National Service Scheme%') AND source_doc_id NOT LIKE 'DOC_INGEST_%' AND source_doc_id NOT LIKE 'DOC_ADMIN_%'"
    );

    const docOverrideRows = db
      .prepare('SELECT doc_id FROM doc_overrides')
      .all() as Array<{ doc_id: string }>;
    const overriddenDocs = new Set(docOverrideRows.map((r) => String(r.doc_id)));

    for (const doc of OFFICIAL_SOURCE_DOCUMENTS) {
      if (overriddenDocs.has(doc.id)) continue;
      insertDoc.run(
        doc.id,
        doc.title,
        doc.url,
        doc.schemeId,
        doc.branchCode,
        doc.academicYearVersion,
        doc.retrievedDate,
        doc.verificationStatus
      );
    }

    const subjOverrideRows = db
      .prepare('SELECT subject_id FROM subject_overrides')
      .all() as Array<{ subject_id: string }>;
    const overriddenSubjects = new Set(subjOverrideRows.map((r) => String(r.subject_id)));

    for (const s of catalog) {
      if (overriddenSubjects.has(s.id)) continue;
      insertSubj.run(
        s.id,
        s.schemeId,
        s.branchCode,
        s.semester,
        s.cycle ?? 'ALL',
        s.subjectCode,
        s.subjectName,
        s.category,
        s.credits,
        s.courseType,
        s.cieMax,
        s.ciePattern,
        s.cie1Max,
        s.cie2Max,
        s.assignmentMax,
        s.seeMax,
        s.seeRawMax,
        s.seeScalingRule,
        s.minCiePass,
        s.minSeeRawPass,
        s.minTotalPass,
        s.regulationsNote,
        s.sourceDocId,
        s.sourceUrl,
        s.verificationStatus
      );
    }

    seedInitialVtu2025Verification(db);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function mapSubjectRow(row: Record<string, unknown>): VtuSubject {
  const rawCycle = row.cycle ? String(row.cycle) : 'ALL';
  const cycle: VtuSubject['cycle'] =
    rawCycle === 'PHYSICS' || rawCycle === 'CHEMISTRY' ? rawCycle : 'ALL';
  return {
    id: String(row.id),
    schemeId: String(row.scheme_id) as SchemeId,
    branchCode: String(row.branch_code) as BranchCode,
    semester: Number(row.semester),
    cycle,
    subjectCode: String(row.subject_code),
    subjectName: String(row.subject_name),
    category: String(row.category) as CourseCategory,
    credits: Number(row.credits),
    courseType: String(row.course_type) as VtuSubject['courseType'],
    cieMax: Number(row.cie_max),
    ciePattern: String(row.cie_pattern) as AssessmentPattern,
    cie1Max: Number(row.cie1_max),
    cie2Max: Number(row.cie2_max),
    assignmentMax: Number(row.assignment_max),
    seeMax: Number(row.see_max),
    seeRawMax: Number(row.see_raw_max),
    seeScalingRule: String(row.see_scaling_rule),
    minCiePass: Number(row.min_cie_pass),
    minSeeRawPass: Number(row.min_see_raw_pass),
    minTotalPass: Number(row.min_total_pass),
    regulationsNote: String(row.regulations_note),
    sourceDocId: String(row.source_doc_id),
    sourceUrl: String(row.source_url),
    verificationStatus: String(row.verification_status) as VerificationStatus,
  };
}

export function queryAllSubjects(db: DatabaseSync): VtuSubject[] {
  const rows = db
    .prepare('SELECT * FROM vtu_subjects ORDER BY scheme_id, branch_code, semester, id')
    .all() as Record<string, unknown>[];
  return rows.map(mapSubjectRow);
}

export function querySemesterSubjects(
  db: DatabaseSync,
  schemeId: SchemeId,
  branchCode: BranchCode,
  semester: number,
  cycle?: FirstYearCycle | null
): VtuSubject[] {
  if (semester <= 2) {
    const targetCycle: FirstYearCycle =
      cycle === 'CHEMISTRY' ? 'CHEMISTRY' : 'PHYSICS';
    const rows = db
      .prepare(
        "SELECT * FROM vtu_subjects WHERE scheme_id = ? AND branch_code = ? AND semester = ? AND (cycle = ? OR cycle = 'ALL') ORDER BY id"
      )
      .all(schemeId, branchCode, semester, targetCycle) as Record<string, unknown>[];
    return rows.map(mapSubjectRow);
  }
  const rows = db
    .prepare(
      'SELECT * FROM vtu_subjects WHERE scheme_id = ? AND branch_code = ? AND semester = ? ORDER BY id'
    )
    .all(schemeId, branchCode, semester) as Record<string, unknown>[];
  return rows.map(mapSubjectRow);
}

export function querySourceDocuments(db: DatabaseSync): SourceDocument[] {
  const rows = db
    .prepare('SELECT * FROM source_documents ORDER BY scheme_id, id')
    .all() as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    url: String(r.url),
    schemeId: String(r.scheme_id) as SchemeId,
    branchCode: String(r.branch_code) as BranchCode | 'COMMON',
    academicYearVersion: String(r.academic_year_version),
    retrievedDate: String(r.retrieved_date),
    verificationStatus: String(r.verification_status) as VerificationStatus,
  }));
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const keyBuf = Buffer.from(key, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createUser(
  db: DatabaseSync,
  params: {
    name: string;
    email: string;
    usn: string;
    password: string;
    role?: 'STUDENT' | 'ADMIN';
    defaultScheme?: SchemeId;
    defaultBranch?: BranchCode;
  }
): StudentUser {
  const id = crypto.randomUUID();
  const normalizedEmail = params.email.trim().toLowerCase();
  const now = new Date().toISOString();
  const pwHash = hashPassword(params.password);
  const role = params.role ?? 'STUDENT';
  const defaultScheme = params.defaultScheme ?? 'VTU_2022';
  const defaultBranch = params.defaultBranch ?? 'CSE';

  db.prepare(`
    INSERT INTO users (id, name, email, usn, password_hash, role, default_scheme, default_branch, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.name.trim(),
    normalizedEmail,
    params.usn.trim().toUpperCase(),
    pwHash,
    role,
    defaultScheme,
    defaultBranch,
    now
  );

  return {
    id,
    name: params.name.trim(),
    email: normalizedEmail,
    usn: params.usn.trim().toUpperCase(),
    role,
    defaultScheme,
    defaultBranch,
  };
}

export function authenticateUser(
  db: DatabaseSync,
  email: string,
  password: string
): StudentUser | null {
  const normalized = email.trim().toLowerCase();
  const row = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(normalized) as Record<string, unknown> | undefined;
  if (!row) return null;
  if (!verifyPassword(password, String(row.password_hash))) return null;

  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    usn: String(row.usn),
    role: String(row.role) as 'STUDENT' | 'ADMIN',
    defaultScheme: String(row.default_scheme) as SchemeId,
    defaultBranch: String(row.default_branch) as BranchCode,
  };
}

export function createSession(db: DatabaseSync, userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, expires.toISOString(), now.toISOString());
  return rawToken;
}

export function getUserBySessionToken(
  db: DatabaseSync,
  rawToken: string
): StudentUser | null {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.*, s.expires_at FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as Record<string, unknown> | undefined;
  if (!row) return null;
  if (new Date(String(row.expires_at)).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    usn: String(row.usn),
    role: String(row.role) as 'STUDENT' | 'ADMIN',
    defaultScheme: String(row.default_scheme) as SchemeId,
    defaultBranch: String(row.default_branch) as BranchCode,
  };
}

export function deleteSession(db: DatabaseSync, rawToken: string) {
  if (!rawToken) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
}

export function saveStudentSemesterRecord(
  db: DatabaseSync,
  record: Omit<SavedSemesterRecord, 'id' | 'updatedAt'>
): SavedSemesterRecord {
  const now = new Date().toISOString();
  const existing = db
    .prepare(
      `SELECT id FROM student_semester_records
       WHERE student_id = ? AND scheme_id = ? AND branch_code = ? AND semester = ?`
    )
    .get(
      record.studentId,
      record.schemeId,
      record.branchCode,
      record.semester
    ) as { id: string } | undefined;

  const id = existing?.id ?? crypto.randomUUID();
  const normalizedCycle =
    record.semester <= 2
      ? record.cycle === 'CHEMISTRY'
        ? 'CHEMISTRY'
        : 'PHYSICS'
      : null;

  db.prepare(`
    INSERT INTO student_semester_records (
      id, student_id, scheme_id, branch_code, semester, cycle, academic_term_label,
      marks_json, sgpa, total_credits, total_weighted_points, passed_all, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(student_id, scheme_id, branch_code, semester)
    DO UPDATE SET
      cycle = excluded.cycle,
      academic_term_label = excluded.academic_term_label,
      marks_json = excluded.marks_json,
      sgpa = excluded.sgpa,
      total_credits = excluded.total_credits,
      total_weighted_points = excluded.total_weighted_points,
      passed_all = excluded.passed_all,
      updated_at = excluded.updated_at
  `).run(
    id,
    record.studentId,
    record.schemeId,
    record.branchCode,
    record.semester,
    normalizedCycle,
    record.academicTermLabel,
    JSON.stringify(record.marks),
    record.sgpa,
    record.totalCredits,
    record.totalWeightedPoints,
    record.passedAll ? 1 : 0,
    now
  );

  return { ...record, cycle: normalizedCycle, id, updatedAt: now };
}

export function getStudentSemesterRecords(
  db: DatabaseSync,
  studentId: string
): SavedSemesterRecord[] {
  const rows = db
    .prepare(
      `SELECT * FROM student_semester_records WHERE student_id = ?
       ORDER BY semester ASC, updated_at DESC`
    )
    .all(studentId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    studentId: String(r.student_id),
    schemeId: String(r.scheme_id) as SchemeId,
    branchCode: String(r.branch_code) as BranchCode,
    semester: Number(r.semester),
    cycle:
      r.cycle === 'PHYSICS' || r.cycle === 'CHEMISTRY'
        ? (r.cycle as FirstYearCycle)
        : null,
    academicTermLabel: String(r.academic_term_label),
    marks: JSON.parse(String(r.marks_json)) as Record<string, SubjectMarkInput>,
    sgpa: Number(r.sgpa),
    totalCredits: Number(r.total_credits),
    totalWeightedPoints: Number(r.total_weighted_points),
    passedAll: Number(r.passed_all) === 1,
    updatedAt: String(r.updated_at),
  }));
}

export function deleteStudentSemesterRecord(
  db: DatabaseSync,
  recordId: string,
  studentId: string
): boolean {
  const res = db
    .prepare('DELETE FROM student_semester_records WHERE id = ? AND student_id = ?')
    .run(recordId, studentId);
  return res.changes > 0;
}

export function hasAnyAdminUser(db: DatabaseSync): boolean {
  const row = db
    .prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'ADMIN'")
    .get() as { cnt: number };
  return row.cnt > 0;
}

export function promoteUserToAdmin(db: DatabaseSync, userId: string) {
  db.prepare("UPDATE users SET role = 'ADMIN' WHERE id = ?").run(userId);
}

export function queryDrafts(db: DatabaseSync): SyllabusDraftItem[] {
  const rows = db
    .prepare('SELECT * FROM syllabus_drafts ORDER BY created_at DESC')
    .all() as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    schemeId: String(r.scheme_id) as SchemeId,
    branchCode: String(r.branch_code) as BranchCode,
    semester: Number(r.semester),
    subjectCode: String(r.subject_code),
    subjectName: String(r.subject_name),
    category: String(r.category) as CourseCategory,
    credits: Number(r.credits),
    ciePattern: String(r.cie_pattern) as AssessmentPattern,
    sourceTitle: String(r.source_title),
    sourceUrl: String(r.source_url),
    duplicateOfId: r.duplicate_of_id ? String(r.duplicate_of_id) : null,
    validationErrors: JSON.parse(String(r.validation_errors_json)) as string[],
    reviewStatus: String(r.review_status) as 'PENDING' | 'APPROVED' | 'REJECTED',
    createdAt: String(r.created_at),
  }));
}

function mapVerificationRow(r: Record<string, unknown>): VerificationRecord {
  const status = String(r.status) as VerificationStatus;
  return {
    schemeId: String(r.scheme_id) as SchemeId,
    schemeYear: String(r.scheme_year),
    branchCode: String(r.branch_code) as BranchCode,
    semester: Number(r.semester),
    status,
    officialPdfUrl:
      status === 'VERIFIED' && r.official_pdf_url ? String(r.official_pdf_url) : null,
    officialSourcePageUrl: String(r.official_source_page_url),
    officialNoticeUrl: r.official_notice_url ? String(r.official_notice_url) : null,
    lastCheckedAt: String(r.last_checked_at),
    verificationReason: String(r.verification_reason),
    checksPassed: JSON.parse(String(r.checks_passed_json)) as string[],
    checksFailed: JSON.parse(String(r.checks_failed_json)) as string[],
  };
}

export function queryVerificationRecords(
  db: DatabaseSync,
  schemeId?: SchemeId
): VerificationRecord[] {
  const rows = schemeId
    ? (db
        .prepare(
          'SELECT * FROM syllabus_verification WHERE scheme_id = ? ORDER BY branch_code, semester'
        )
        .all(schemeId) as Record<string, unknown>[])
    : (db
        .prepare(
          'SELECT * FROM syllabus_verification ORDER BY scheme_id, branch_code, semester'
        )
        .all() as Record<string, unknown>[]);
  return rows.map(mapVerificationRow);
}

export function getVerificationRecord(
  db: DatabaseSync,
  schemeId: SchemeId,
  branchCode: BranchCode,
  semester: number
): VerificationRecord | null {
  const row = db
    .prepare(
      'SELECT * FROM syllabus_verification WHERE scheme_id = ? AND branch_code = ? AND semester = ?'
    )
    .get(schemeId, branchCode, semester) as Record<string, unknown> | undefined;
  return row ? mapVerificationRow(row) : null;
}

export function queryVerificationHistory(
  db: DatabaseSync,
  filters?: {
    schemeId?: SchemeId;
    branchCode?: BranchCode;
    semester?: number;
    limit?: number;
  }
): VerificationHistoryEntry[] {
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (filters?.schemeId) {
    clauses.push('scheme_id = ?');
    params.push(filters.schemeId);
  }
  if (filters?.branchCode) {
    clauses.push('branch_code = ?');
    params.push(filters.branchCode);
  }
  if (typeof filters?.semester === 'number') {
    clauses.push('semester = ?');
    params.push(filters.semester);
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(500, Math.max(1, Number(filters?.limit ?? 120)));
  params.push(limit);

  const rows = db
    .prepare(
      `SELECT * FROM verification_history ${whereSql} ORDER BY checked_at DESC, rowid DESC LIMIT ?`
    )
    .all(...params) as Record<string, unknown>[];

  return rows.map((r) => ({
    id: String(r.id),
    schemeId: String(r.scheme_id) as SchemeId,
    branchCode: String(r.branch_code) as BranchCode,
    semester: Number(r.semester),
    previousStatus: r.previous_status
      ? (String(r.previous_status) as VerificationStatus)
      : null,
    newStatus: String(r.new_status) as VerificationStatus,
    officialPdfUrl: r.official_pdf_url ? String(r.official_pdf_url) : null,
    officialSourcePageUrl: String(r.official_source_page_url),
    checkedAt: String(r.checked_at),
    reason: String(r.reason),
    triggerType: String(r.trigger_type) as VerificationHistoryEntry['triggerType'],
  }));
}

// --- Dynamic Schemes, Branches, Admin Subject/Doc CRUD & Usage Analytics ---

const SCHEME_DISPLAY_ORDER: Record<SchemeId, number> = {
  VTU_2025: 1,
  VTU_2022: 2,
  VTU_2021: 3,
  VTU_2018: 4,
};

function mapSchemeRow(r: Record<string, unknown>): VtuScheme {
  return {
    id: String(r.id) as SchemeId,
    name: String(r.name),
    shortName: String(r.short_name),
    academicYears: String(r.academic_years),
    description: String(r.description),
    officialPortalUrl: String(r.official_portal_url),
    cgpaFormulaNote: String(r.cgpa_formula_note),
    passingRulesSummary: String(r.passing_rules_summary),
    gradeScale: JSON.parse(String(r.grade_scale_json)) as GradeBoundary[],
  };
}

export function querySchemes(db: DatabaseSync): VtuScheme[] {
  const rows = db.prepare('SELECT * FROM vtu_schemes').all() as Record<string, unknown>[];
  return rows
    .map(mapSchemeRow)
    .sort(
      (a, b) =>
        (SCHEME_DISPLAY_ORDER[a.id] ?? 99) - (SCHEME_DISPLAY_ORDER[b.id] ?? 99)
    );
}

export function getSchemeMap(db: DatabaseSync): Record<SchemeId, VtuScheme> {
  const list = querySchemes(db);
  const out: Record<SchemeId, VtuScheme> = { ...VTU_SCHEMES };
  for (const sch of list) {
    out[sch.id] = sch;
  }
  return out;
}

export function updateScheme(
  db: DatabaseSync,
  schemeId: SchemeId,
  patch: Partial<
    Pick<
      VtuScheme,
      | 'name'
      | 'shortName'
      | 'academicYears'
      | 'description'
      | 'officialPortalUrl'
      | 'cgpaFormulaNote'
      | 'passingRulesSummary'
    >
  >
): VtuScheme | null {
  const existingRow = db
    .prepare('SELECT * FROM vtu_schemes WHERE id = ?')
    .get(schemeId) as Record<string, unknown> | undefined;
  if (!existingRow) return null;
  const existing = mapSchemeRow(existingRow);
  const updated: VtuScheme = {
    ...existing,
    name: patch.name !== undefined ? patch.name : existing.name,
    shortName: patch.shortName !== undefined ? patch.shortName : existing.shortName,
    academicYears:
      patch.academicYears !== undefined ? patch.academicYears : existing.academicYears,
    description: patch.description !== undefined ? patch.description : existing.description,
    officialPortalUrl:
      patch.officialPortalUrl !== undefined
        ? patch.officialPortalUrl
        : existing.officialPortalUrl,
    cgpaFormulaNote:
      patch.cgpaFormulaNote !== undefined
        ? patch.cgpaFormulaNote
        : existing.cgpaFormulaNote,
    passingRulesSummary:
      patch.passingRulesSummary !== undefined
        ? patch.passingRulesSummary
        : existing.passingRulesSummary,
  };
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE vtu_schemes SET
      name = ?,
      short_name = ?,
      academic_years = ?,
      description = ?,
      official_portal_url = ?,
      cgpa_formula_note = ?,
      passing_rules_summary = ?,
      updated_at = ?
    WHERE id = ?
  `).run(
    updated.name,
    updated.shortName,
    updated.academicYears,
    updated.description,
    updated.officialPortalUrl,
    updated.cgpaFormulaNote,
    updated.passingRulesSummary,
    now,
    schemeId
  );
  return updated;
}

export function queryBranches(db: DatabaseSync): VtuBranch[] {
  const rows = db
    .prepare('SELECT * FROM vtu_branches ORDER BY rowid ASC')
    .all() as Record<string, unknown>[];
  return rows.map((r) => ({
    code: String(r.code),
    name: String(r.name),
    stream: String(r.stream),
    schemesSupported: JSON.parse(String(r.schemes_supported_json)) as SchemeId[],
  }));
}

export function getBranchByCode(db: DatabaseSync, code: string): VtuBranch | null {
  const normalized = code.trim().toUpperCase();
  const row = db
    .prepare('SELECT * FROM vtu_branches WHERE code = ?')
    .get(normalized) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    code: String(row.code),
    name: String(row.name),
    stream: String(row.stream),
    schemesSupported: JSON.parse(String(row.schemes_supported_json)) as SchemeId[],
  };
}

export function upsertBranch(db: DatabaseSync, branch: VtuBranch): VtuBranch {
  const normalizedCode = branch.code.trim().toUpperCase();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO vtu_branches (code, name, stream, schemes_supported_json, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(code) DO UPDATE SET
      name = excluded.name,
      stream = excluded.stream,
      schemes_supported_json = excluded.schemes_supported_json,
      updated_at = excluded.updated_at
  `).run(
    normalizedCode,
    branch.name.trim(),
    branch.stream.trim(),
    JSON.stringify(branch.schemesSupported),
    now
  );
  return {
    code: normalizedCode,
    name: branch.name.trim(),
    stream: branch.stream.trim(),
    schemesSupported: branch.schemesSupported,
  };
}

export function deleteBranch(db: DatabaseSync, code: string): boolean {
  const normalized = code.trim().toUpperCase();
  const res = db.prepare('DELETE FROM vtu_branches WHERE code = ?').run(normalized);
  return res.changes > 0;
}

export function queryAdminSubjects(
  db: DatabaseSync,
  filters?: {
    schemeId?: SchemeId;
    branchCode?: string;
    semester?: number;
    search?: string;
  }
): VtuSubject[] {
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (filters?.schemeId) {
    clauses.push('scheme_id = ?');
    params.push(filters.schemeId);
  }
  if (filters?.branchCode) {
    clauses.push('branch_code = ?');
    params.push(filters.branchCode.toUpperCase());
  }
  if (typeof filters?.semester === 'number') {
    clauses.push('semester = ?');
    params.push(filters.semester);
  }
  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim().toLowerCase()}%`;
    clauses.push('(LOWER(subject_code) LIKE ? OR LOWER(subject_name) LIKE ?)');
    params.push(q, q);
  }
  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT * FROM vtu_subjects ${whereSql} ORDER BY scheme_id, branch_code, semester, subject_code`
    )
    .all(...params) as Record<string, unknown>[];
  return rows.map(mapSubjectRow);
}

export function getSubjectById(db: DatabaseSync, id: string): VtuSubject | null {
  const row = db
    .prepare('SELECT * FROM vtu_subjects WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapSubjectRow(row) : null;
}

export function upsertAdminSubject(db: DatabaseSync, s: VtuSubject): VtuSubject {
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT OR REPLACE INTO vtu_subjects (
        id, scheme_id, branch_code, semester, cycle, subject_code, subject_name,
        category, credits, course_type, cie_max, cie_pattern, cie1_max, cie2_max,
        assignment_max, see_max, see_raw_max, see_scaling_rule, min_cie_pass,
        min_see_raw_pass, min_total_pass, regulations_note, source_doc_id,
        source_url, verification_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      s.id,
      s.schemeId,
      s.branchCode,
      s.semester,
      s.cycle ?? 'ALL',
      s.subjectCode,
      s.subjectName,
      s.category,
      s.credits,
      s.courseType,
      s.cieMax,
      s.ciePattern,
      s.cie1Max,
      s.cie2Max,
      s.assignmentMax,
      s.seeMax,
      s.seeRawMax,
      s.seeScalingRule,
      s.minCiePass,
      s.minSeeRawPass,
      s.minTotalPass,
      s.regulationsNote,
      s.sourceDocId,
      s.sourceUrl,
      s.verificationStatus
    );

    db.prepare(`
      INSERT INTO subject_overrides (subject_id, override_type, updated_at)
      VALUES (?, 'EDITED', ?)
      ON CONFLICT(subject_id) DO UPDATE SET
        override_type = 'EDITED',
        updated_at = excluded.updated_at
    `).run(s.id, now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return s;
}

export function deleteAdminSubject(db: DatabaseSync, subjectId: string): boolean {
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    const res = db.prepare('DELETE FROM vtu_subjects WHERE id = ?').run(subjectId);
    if (res.changes === 0) {
      db.exec('ROLLBACK');
      return false;
    }
    db.prepare(`
      INSERT INTO subject_overrides (subject_id, override_type, updated_at)
      VALUES (?, 'DELETED', ?)
      ON CONFLICT(subject_id) DO UPDATE SET
        override_type = 'DELETED',
        updated_at = excluded.updated_at
    `).run(subjectId, now);
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function upsertSourceDocument(
  db: DatabaseSync,
  doc: SourceDocument
): SourceDocument {
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT OR REPLACE INTO source_documents (
        id, title, url, scheme_id, branch_code, academic_year_version, retrieved_date, verification_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      doc.id,
      doc.title,
      doc.url,
      doc.schemeId,
      doc.branchCode,
      doc.academicYearVersion,
      doc.retrievedDate,
      doc.verificationStatus
    );
    db.prepare(`
      INSERT INTO doc_overrides (doc_id, override_type, updated_at)
      VALUES (?, 'EDITED', ?)
      ON CONFLICT(doc_id) DO UPDATE SET
        override_type = 'EDITED',
        updated_at = excluded.updated_at
    `).run(doc.id, now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return doc;
}

export function deleteSourceDocument(db: DatabaseSync, docId: string): boolean {
  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    const res = db.prepare('DELETE FROM source_documents WHERE id = ?').run(docId);
    if (res.changes === 0) {
      db.exec('ROLLBACK');
      return false;
    }
    db.prepare(`
      INSERT INTO doc_overrides (doc_id, override_type, updated_at)
      VALUES (?, 'DELETED', ?)
      ON CONFLICT(doc_id) DO UPDATE SET
        override_type = 'DELETED',
        updated_at = excluded.updated_at
    `).run(docId, now);
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function logUsageEvent(
  db: DatabaseSync,
  eventType:
    | 'CALCULATE_SGPA'
    | 'PREDICT_TARGET'
    | 'SUBJECT_LOOKUP'
    | 'RECORD_SAVED'
    | 'USER_REGISTERED'
    | 'USER_LOGIN',
  meta?: { schemeId?: string; branchCode?: string; semester?: number }
) {
  try {
    db.prepare(
      `INSERT INTO usage_events (id, event_type, scheme_id, branch_code, semester, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      eventType,
      meta?.schemeId ?? null,
      meta?.branchCode ?? null,
      typeof meta?.semester === 'number' ? meta.semester : null,
      new Date().toISOString()
    );
  } catch {
    // Non-fatal analytics write
  }
}

export function getAdminUsageStats(db: DatabaseSync): AdminUsageStats {
  const userCounts = db
    .prepare(
      `SELECT
        COUNT(*) AS total_users,
        SUM(CASE WHEN role = 'STUDENT' THEN 1 ELSE 0 END) AS total_students,
        SUM(CASE WHEN role = 'ADMIN' THEN 1 ELSE 0 END) AS total_admins
       FROM users`
    )
    .get() as { total_users: number; total_students: number; total_admins: number };

  const nowIso = new Date().toISOString();
  const activeSessionsRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM sessions WHERE expires_at > ?')
    .get(nowIso) as { cnt: number };

  const recordsRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM student_semester_records')
    .get() as { cnt: number };

  const subjectsRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM vtu_subjects')
    .get() as { cnt: number };

  const schemesRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM vtu_schemes')
    .get() as { cnt: number };

  const branchesRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM vtu_branches')
    .get() as { cnt: number };

  const docsRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM source_documents')
    .get() as { cnt: number };

  const draftsRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM syllabus_drafts WHERE review_status = 'PENDING'")
    .get() as { cnt: number };

  const yesterdayIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const calc24hRow = db
    .prepare(
      "SELECT COUNT(*) AS cnt FROM usage_events WHERE event_type IN ('CALCULATE_SGPA', 'PREDICT_TARGET') AND created_at >= ?"
    )
    .get(yesterdayIso) as { cnt: number };

  const eventTotals = db
    .prepare(
      `SELECT event_type, COUNT(*) AS cnt FROM usage_events GROUP BY event_type`
    )
    .all() as Array<{ event_type: string; cnt: number }>;

  const totalsMap = new Map(eventTotals.map((r) => [r.event_type, Number(r.cnt)]));

  const popularSchemes = db
    .prepare(
      `SELECT scheme_id, COUNT(*) AS cnt FROM usage_events
       WHERE scheme_id IS NOT NULL
       GROUP BY scheme_id
       ORDER BY cnt DESC
       LIMIT 6`
    )
    .all() as Array<{ scheme_id: string; cnt: number }>;

  const popularBranches = db
    .prepare(
      `SELECT branch_code, COUNT(*) AS cnt FROM usage_events
       WHERE branch_code IS NOT NULL
       GROUP BY branch_code
       ORDER BY cnt DESC
       LIMIT 8`
    )
    .all() as Array<{ branch_code: string; cnt: number }>;

  const recentUsersRows = db
    .prepare(
      `SELECT id, name, email, usn, role, default_scheme, default_branch, created_at
       FROM users
       ORDER BY created_at DESC
       LIMIT 15`
    )
    .all() as Array<Record<string, unknown>>;

  return {
    totalUsers: Number(userCounts.total_users ?? 0),
    totalStudents: Number(userCounts.total_students ?? 0),
    totalAdmins: Number(userCounts.total_admins ?? 0),
    activeSessions: Number(activeSessionsRow.cnt ?? 0),
    totalSavedRecords: Number(recordsRow.cnt ?? 0),
    totalSubjects: Number(subjectsRow.cnt ?? 0),
    totalSchemes: Number(schemesRow.cnt ?? 0),
    totalBranches: Number(branchesRow.cnt ?? 0),
    totalSourceDocuments: Number(docsRow.cnt ?? 0),
    pendingDrafts: Number(draftsRow.cnt ?? 0),
    calculationsLast24h: Number(calc24hRow.cnt ?? 0),
    calculationsTotal: totalsMap.get('CALCULATE_SGPA') ?? 0,
    predictionsTotal: totalsMap.get('PREDICT_TARGET') ?? 0,
    subjectLookupsTotal: totalsMap.get('SUBJECT_LOOKUP') ?? 0,
    recordsSavedEventsTotal: totalsMap.get('RECORD_SAVED') ?? 0,
    popularSchemes: popularSchemes.map((r) => ({
      schemeId: String(r.scheme_id),
      count: Number(r.cnt),
    })),
    popularBranches: popularBranches.map((r) => ({
      branchCode: String(r.branch_code),
      count: Number(r.cnt),
    })),
    recentUsers: recentUsersRows.map((u) => ({
      id: String(u.id),
      name: String(u.name),
      email: String(u.email),
      usn: String(u.usn),
      role: String(u.role) as 'STUDENT' | 'ADMIN',
      defaultScheme: String(u.default_scheme),
      defaultBranch: String(u.default_branch),
      createdAt: String(u.created_at),
    })),
  };
}

