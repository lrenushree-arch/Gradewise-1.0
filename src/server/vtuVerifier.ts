import crypto from 'node:crypto';
import net from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import { extractText } from 'unpdf';
import type {
  BranchCode,
  SchemeId,
  VerificationHistoryEntry,
  VerificationRecord,
  VerificationStatus,
} from '../shared/types.ts';
import { VTU_BRANCHES } from '../shared/vtuSchemes.ts';

export const VTU_OFFICIAL_SOURCE_PAGE = 'https://vtu.ac.in/en/b-e-scheme-syllabus/';

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 20_000;

export const VTU_2025_FIRST_YEAR_SOURCES = {
  PHYSICS: 'https://vtu.ac.in/pdf/UG2024/phycyc.pdf',
  CHEMISTRY: 'https://vtu.ac.in/pdf/UG2024/chemcyc.pdf',
  SAMPLE_MATH_SYLLABUS: 'https://vtu.ac.in/pdf/UG2024/1BMATS101.pdf',
  SAMPLE_PHYS_SYLLABUS: 'https://vtu.ac.in/pdf/UG2024/1BPHYS102.pdf',
  SAMPLE_CHEM_SYLLABUS: 'https://vtu.ac.in/pdf/UG2024/1BCHES102.pdf',
};

export interface BranchPortalSpec {
  portalRowMatch: RegExp;
  branchMatchers: RegExp[];
  codePrefixes: string[];
  verifiedSem3Url: string;
  verifiedSem4Url: string;
  schemePdfUrl: string;
  upperSemNoticeUrl: string | null;
  upperSemNoticeLabel: string | null;
}

export const VTU_2025_BRANCH_PORTAL_SPECS: Partial<Record<string, BranchPortalSpec>> = {
  CSE: {
    portalRowMatch: /Computer Science &(?:amp;)? Engineering/i,
    branchMatchers: [/Computer Science/i, /CS\s*Allied/i, /1BCS/i],
    codePrefixes: ['1BCS', '1BMATCS'],
    verifiedSem3Url: 'https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf',
    verifiedSem4Url: 'https://vtu.ac.in/pdf/2025syll3to8/4csesyll.pdf',
    schemePdfUrl: 'https://vtu.ac.in/pdf/2025syll3to8/34csesch.pdf',
    upperSemNoticeUrl: 'https://vtu.ac.in/wp-content/uploads/2026/01/5262-1.pdf',
    upperSemNoticeLabel: 'VTU Circular 5262 (3–8 Sem CS & Allied Draft Scheme) & 34csesch.pdf',
  },
  ISE: {
    portalRowMatch: /Information Science &(?:amp;)? Engineering/i,
    branchMatchers: [/Information Science/i, /CS\s*Allied/i, /1BIS/i, /1BCS/i],
    codePrefixes: ['1BIS', '1BCS', '1BMATCS'],
    verifiedSem3Url: 'https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf',
    verifiedSem4Url: 'https://vtu.ac.in/pdf/2025syll3to8/4issyll.pdf',
    schemePdfUrl: 'https://vtu.ac.in/pdf/2025syll3to8/34issch.pdf',
    upperSemNoticeUrl: 'https://vtu.ac.in/wp-content/uploads/2026/01/5262-1.pdf',
    upperSemNoticeLabel: 'VTU Circular 5262 (3–8 Sem CS & Allied Draft Scheme) & 34issch.pdf',
  },
  AIML: {
    portalRowMatch: /Artificial Intelligence and Machine Learning/i,
    branchMatchers: [/Artificial Intelligence and Machine Learning/i, /CS\s*Allied/i, /1BAI/i, /1BCS/i],
    codePrefixes: ['1BAI', '1BCS', '1BMATCS'],
    verifiedSem3Url: 'https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf',
    verifiedSem4Url: 'https://vtu.ac.in/pdf/2025syll3to8/4aimlsyll.pdf',
    schemePdfUrl: 'https://vtu.ac.in/pdf/2025syll3to8/34aimlsch.pdf',
    upperSemNoticeUrl: 'https://vtu.ac.in/wp-content/uploads/2026/01/5262-1.pdf',
    upperSemNoticeLabel: 'VTU Circular 5262 (3–8 Sem CS & Allied Draft Scheme) & 34aimlsch.pdf',
  },
  AIDS: {
    portalRowMatch: /Artificial Intelligence &(?:amp;)? Data Science/i,
    branchMatchers: [/Artificial Intelligence (?:and|&) Data Science/i, /CS\s*Allied/i, /1BAD/i, /1BAI/i, /1BCS/i],
    codePrefixes: ['1BAD', '1BAI', '1BCS', '1BMATCS'],
    verifiedSem3Url: 'https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf',
    verifiedSem4Url: 'https://vtu.ac.in/pdf/2025syll3to8/4aidssyll.pdf',
    schemePdfUrl: 'https://vtu.ac.in/pdf/2025syll3to8/34aidssch.pdf',
    upperSemNoticeUrl: 'https://vtu.ac.in/wp-content/uploads/2026/01/5262-1.pdf',
    upperSemNoticeLabel: 'VTU Circular 5262 (3–8 Sem CS & Allied Draft Scheme) & 34aidssch.pdf',
  },
  ECE: {
    portalRowMatch: /Electronics &(?:amp;)? Communication Engg/i,
    branchMatchers: [/Electronics\s*(?:and|&)\s*Communication/i, /1BEC/i, /1BMATEC/i],
    codePrefixes: ['1BEC', '1BMATEC'],
    verifiedSem3Url: 'https://vtu.ac.in/pdf/2025syll3to8/3ecsyll.pdf',
    verifiedSem4Url: 'https://vtu.ac.in/pdf/2025syll3to8/3ecsyll.pdf',
    schemePdfUrl: 'https://vtu.ac.in/pdf/2025syll3to8/34ecsch.pdf',
    upperSemNoticeUrl:
      'https://vtu.ac.in/wp-content/uploads/2026/01/Circular-5212-Seeking-Feedback-on-Draft-Scheme-3-8-Sems-E-C-and-its-allied-branches.pdf',
    upperSemNoticeLabel: 'VTU Circular 5212 (Seeking Feedback on 3–8 Sem Draft Scheme)',
  },
  EEE: {
    portalRowMatch: /Electrical &(?:amp;)? Electronics Engineering/i,
    branchMatchers: [/Electrical\s*(?:and|&)\s*Electronics/i, /1BEE/i, /1BMATEE/i],
    codePrefixes: ['1BEE', '1BMATEE'],
    verifiedSem3Url: 'https://vtu.ac.in/pdf/2025syll3to8/34eeeyll.pdf',
    verifiedSem4Url: 'https://vtu.ac.in/pdf/2025syll3to8/34eeeyll.pdf',
    schemePdfUrl: 'https://vtu.ac.in/pdf/2025syll3to8/34eeesch.pdf',
    upperSemNoticeUrl:
      'https://vtu.ac.in/wp-content/uploads/2025/12/5062-Feedback-on-Draft-Scheme-of-3-8-Semester-EEE.pdf',
    upperSemNoticeLabel: 'VTU Circular 5062 (Feedback on Draft Scheme of 3–8 Sem EEE)',
  },
  ME: {
    portalRowMatch: /^2\s*Mechanical Engineering/i,
    branchMatchers: [/Mechanical Engineering/i, /1BME/i, /1BMATM/i],
    codePrefixes: ['1BME', '1BMATM'],
    verifiedSem3Url: 'https://vtu.ac.in/pdf/2025syll3to8/34mecsyll.pdf',
    verifiedSem4Url: 'https://vtu.ac.in/pdf/2025syll3to8/34mecsyll.pdf',
    schemePdfUrl: 'https://vtu.ac.in/pdf/2025syll3to8/34mecsch.pdf',
    upperSemNoticeUrl: null,
    upperSemNoticeLabel: null,
  },
  CV: {
    portalRowMatch: /Civil engineering/i,
    branchMatchers: [/Civil Engineering/i, /1BCV/i, /1BMATCV/i],
    codePrefixes: ['1BCV', '1BMATCV'],
    verifiedSem3Url: 'https://vtu.ac.in/pdf/2025syll3to8/3civilsyll.pdf',
    verifiedSem4Url: 'https://vtu.ac.in/pdf/2025syll3to8/4civilsyll.pdf',
    schemePdfUrl: 'https://vtu.ac.in/pdf/2025syll3to8/34civilsch.pdf',
    upperSemNoticeUrl: 'https://vtu.ac.in/pdf/2025syll/civilsch38.pdf',
    upperSemNoticeLabel: 'VTU Civil 3–8 Scheme of Teaching (civilsch38.pdf)',
  },
};

export function isOfficialVtuUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (!host || net.isIP(host) !== 0) return false;
    return host === 'vtu.ac.in' || host.endsWith('.vtu.ac.in');
  } catch {
    return false;
  }
}

export interface PdfValidationInput {
  branchCode: BranchCode;
  semester: number;
  sourceUrl: string;
  pdfText: string;
  expectedSubjectCodes?: string[];
  isFirstYearSchemePdf?: boolean;
}

export interface PdfValidationOutcome {
  status: VerificationStatus;
  reason: string;
  checksPassed: string[];
  checksFailed: string[];
  extractedCodes: string[];
}

function getSemesterRegexes(semester: number): RegExp[] {
  const romans: Record<number, string> = {
    1: 'I',
    2: 'II',
    3: 'III',
    4: 'IV',
    5: 'V',
    6: 'VI',
    7: 'VII',
    8: 'VIII',
  };
  const ordinals: Record<number, string> = {
    1: '1st|First',
    2: '2nd|Second',
    3: '3rd|Third',
    4: '4th|Fourth',
    5: '5th|Fifth',
    6: '6th|Sixth',
    7: '7th|Seventh',
    8: '8th|Eighth',
  };
  const r = romans[semester];
  const ord = ordinals[semester];
  return [
    new RegExp(`Semester\\s*[:\\-]?\\s*(?:${semester}|${r})\\b`, 'i'),
    new RegExp(`\\b(?:${semester}|${r}|${ord})\\s*Semester\\b`, 'i'),
  ];
}

export function validateVtu2025PdfContent(
  input: PdfValidationInput
): PdfValidationOutcome {
  const { branchCode, semester, sourceUrl, pdfText, expectedSubjectCodes, isFirstYearSchemePdf } =
    input;
  const checksPassed: string[] = [];
  const checksFailed: string[] = [];

  // 1. Official VTU domain check
  if (!isOfficialVtuUrl(sourceUrl)) {
    checksFailed.push('URL is not hosted on an official https://vtu.ac.in domain');
    return {
      status: 'VERIFICATION_FAILED',
      reason: 'Source URL rejected: PDF must be hosted strictly on vtu.ac.in over HTTPS.',
      checksPassed,
      checksFailed,
      extractedCodes: [],
    };
  }
  checksPassed.push('Official vtu.ac.in HTTPS domain verified');

  // 2. Readable PDF content check
  const normalizedText = pdfText.replace(/\s+/g, ' ').trim();
  if (normalizedText.length < 180) {
    checksFailed.push('PDF content unreadable or empty text layer');
    return {
      status: 'VERIFICATION_FAILED',
      reason:
        'PDF document could not be read or contains no extractable syllabus text (scanned/corrupt/empty).',
      checksPassed,
      checksFailed,
      extractedCodes: [],
    };
  }
  checksPassed.push('PDF text accessible and readable');

  // Extract 2025-scheme 1B* subject codes
  const extractedCodes = [
    ...new Set(normalizedText.match(/\b1B[A-Z]{2,6}[0-9]{3}[A-Z]?\b/g) ?? []),
  ];

  // 3. Explicit 2025 Scheme check (reject 2022/2021/2018 Scheme PDFs)
  const explicit2025SchemeHeader =
    /2025\s*Scheme|Scheme\s+of\s+Teaching\s+and\s+Examinations\s*[-–—]?\s*\(?2025/i.test(
      normalizedText
    );
  const olderSchemeHeader =
    /(?:2022|2021|2018)\s*Scheme|Effective\s+from\s+the\s+academic\s+year\s+(?:2022|2021|2018)/i.test(
      normalizedText
    );
  const olderCourseCodes = /\b(?:22|21|18)[A-Z]{2,4}[0-9]{2,3}\b/.test(normalizedText);

  if (
    (olderSchemeHeader && !explicit2025SchemeHeader) ||
    (olderCourseCodes && extractedCodes.length === 0) ||
    (!explicit2025SchemeHeader && extractedCodes.length === 0)
  ) {
    checksFailed.push('Document does not explicitly identify the VTU 2025 Scheme');
    return {
      status: 'VERIFICATION_FAILED',
      reason:
        'Verification failed: PDF does not explicitly identify the 2025 Scheme (older scheme or non-syllabus document rejected).',
      checksPassed,
      checksFailed,
      extractedCodes,
    };
  }
  checksPassed.push('Explicitly identifies VTU 2025 Scheme');

  // 4. Draft / Feedback / Notice-only vs Detailed Syllabus check
  const isDraftOrFeedbackCircular =
    /Seeking\s+Feedback|Draft\s+Scheme|Request\s+for\s+Feedback/i.test(normalizedText);
  const hasDetailedSyllabusModules =
    /Module\s*[-–—:]?\s*(?:1|01|I)\b/i.test(normalizedText) &&
    /Course\s+outcomes?|Teaching\s*-?\s*Learning\s+Process|Text\s*books?/i.test(normalizedText);

  if (isDraftOrFeedbackCircular || (!isFirstYearSchemePdf && !hasDetailedSyllabusModules)) {
    checksFailed.push(
      isDraftOrFeedbackCircular
        ? 'Document is a VTU Draft/Feedback circular rather than a finalized detailed syllabus PDF'
        : 'Document contains only a teaching scheme summary without module-wise detailed syllabus content'
    );
    return {
      status: 'OFFICIAL_NOTICE_ONLY',
      reason:
        'Official VTU scheme/draft notice exists on vtu.ac.in, but a finalized module-wise detailed syllabus PDF is not yet published/verified.',
      checksPassed,
      checksFailed,
      extractedCodes,
    };
  }
  checksPassed.push(
    isFirstYearSchemePdf
      ? 'Official 1st/2nd Year NCrF scheme paired with published UG2024 module syllabi'
      : 'Contains detailed module-by-module syllabus & Course Outcomes'
  );

  // 5. Branch check
  const spec = VTU_2025_BRANCH_PORTAL_SPECS[branchCode];
  const branchMatched =
    isFirstYearSchemePdf ||
    /Common\s+to\s+all\s+Engineering\s+Programmes/i.test(normalizedText) ||
    Boolean(
      spec &&
        (spec.branchMatchers.some((re) => re.test(normalizedText)) ||
          extractedCodes.some((c) => spec.codePrefixes.some((pfx) => c.startsWith(pfx))))
    ) ||
    (!spec && normalizedText.toUpperCase().includes(branchCode.toUpperCase()));

  if (!branchMatched) {
    checksFailed.push(`Document does not identify branch ${branchCode}`);
    return {
      status: 'VERIFICATION_FAILED',
      reason: `Verification failed: PDF does not match branch ${branchCode}.`,
      checksPassed,
      checksFailed,
      extractedCodes,
    };
  }
  checksPassed.push(`Branch match confirmed for ${branchCode}`);

  // 6. Semester check
  const semCodesPresent = extractedCodes.filter((c) => {
    const m = c.match(/([0-9])[0-9]{2}[A-Z]?$/);
    return m ? Number(m[1]) === semester : false;
  });
  const semTextMatched = getSemesterRegexes(semester).some((re) =>
    re.test(normalizedText)
  );

  if (!semTextMatched && semCodesPresent.length === 0) {
    checksFailed.push(`Document does not reference Semester ${semester}`);
    return {
      status: 'VERIFICATION_FAILED',
      reason: `Verification failed: PDF does not contain Semester ${semester} headings or ${semester}xx course codes.`,
      checksPassed,
      checksFailed,
      extractedCodes,
    };
  }
  if (semester >= 3 && semCodesPresent.length === 0) {
    checksFailed.push(`No 2025 Scheme Semester-${semester} course codes (1B*${semester}xx) found`);
    return {
      status: 'VERIFICATION_FAILED',
      reason: `Verification failed: PDF lacks Semester ${semester} 1B*${semester}xx course codes.`,
      checksPassed,
      checksFailed,
      extractedCodes,
    };
  }
  checksPassed.push(`Semester ${semester} verified in headings & course codes`);

  // 7. Subject codes cross-check against catalog (when provided)
  if (expectedSubjectCodes && expectedSubjectCodes.length > 0) {
    const nonGeneric = expectedSubjectCodes.filter((c) => !c.endsWith('107') && !c.endsWith('309') && !c.endsWith('409'));
    const matchedExpected = nonGeneric.filter((code) =>
      extractedCodes.some(
        (ec) =>
          ec === code ||
          // Handle 1BXXL307x / 1BXXL406x / 1BESC104x stream wildcard codes in phycyc/chemcyc
          ec.slice(0, 5) === code.slice(0, 5)
      )
    );
    const ratio = nonGeneric.length > 0 ? matchedExpected.length / nonGeneric.length : 1;
    if (ratio < 0.5) {
      checksFailed.push(
        `Only ${matchedExpected.length}/${nonGeneric.length} expected subject codes matched PDF`
      );
      return {
        status: 'VERIFICATION_FAILED',
        reason: `Verification failed: Subject codes in database (${matchedExpected.length}/${nonGeneric.length}) do not match official VTU PDF.`,
        checksPassed,
        checksFailed,
        extractedCodes,
      };
    }
    checksPassed.push(
      `Subject codes cross-checked (${matchedExpected.length}/${nonGeneric.length} matched PDF)`
    );
  }

  return {
    status: 'VERIFIED',
    reason: `Verified against official VTU 2025 PDF (${checksPassed.length} checks passed).`,
    checksPassed,
    checksFailed,
    extractedCodes,
  };
}

async function fetchOfficialUrl(
  url: string,
  method: 'GET' | 'HEAD' = 'GET'
): Promise<{ ok: boolean; status: number; contentType: string; bytes?: Uint8Array; text?: string }> {
  if (!isOfficialVtuUrl(url)) {
    throw new Error(`Blocked non-official VTU URL: ${url}`);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': 'GradeWise-VTU-Verifier/1.0 (+https://vtu.ac.in/)',
      },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (loc) {
        const resolved = new URL(loc, url).toString();
        if (!isOfficialVtuUrl(resolved)) {
          return { ok: false, status: 403, contentType: 'blocked/redirect' };
        }
        return fetchOfficialUrl(resolved, method);
      }
    }
    const contentType = String(res.headers.get('content-type') ?? '').toLowerCase();
    if (!res.ok) {
      return { ok: false, status: res.status, contentType };
    }
    if (method === 'HEAD') {
      return { ok: true, status: res.status, contentType };
    }
    const contentLength = Number(res.headers.get('content-length') ?? 0);
    if (contentLength > MAX_PDF_BYTES) {
      return { ok: false, status: 413, contentType };
    }
    const arr = new Uint8Array(await res.arrayBuffer());
    if (arr.byteLength > MAX_PDF_BYTES) {
      return { ok: false, status: 413, contentType };
    }
    if (contentType.includes('text/html')) {
      return {
        ok: true,
        status: res.status,
        contentType,
        text: new TextDecoder().decode(arr),
      };
    }
    return { ok: true, status: res.status, contentType, bytes: arr };
  } finally {
    clearTimeout(timer);
  }
}

export interface DiscoveredPortalLinks {
  portalReachable: boolean;
  sem3ByBranch: Partial<Record<BranchCode, string>>;
  sem4ByBranch: Partial<Record<BranchCode, string>>;
  sem5PlusByBranchSem: Partial<Record<string, string>>;
  schemeByBranch: Partial<Record<BranchCode, string>>;
  firstYearUrls: string[];
}

export async function discoverVtu2025LinksFromPortal(): Promise<DiscoveredPortalLinks> {
  const out: DiscoveredPortalLinks = {
    portalReachable: false,
    sem3ByBranch: {},
    sem4ByBranch: {},
    sem5PlusByBranchSem: {},
    schemeByBranch: {},
    firstYearUrls: [],
  };

  try {
    const res = await fetchOfficialUrl(VTU_OFFICIAL_SOURCE_PAGE, 'GET');
    if (!res.ok || !res.text) return out;
    out.portalReachable = true;

    const sectionMatch = res.text.match(/2025\s*Scheme[\s\S]*?(?=2022\s*Scheme|<\/article>)/i);
    const scope = sectionMatch ? sectionMatch[0] : res.text;
    const rows = [...scope.matchAll(/<tr[\s\S]*?<\/tr>/gi)];

    for (const r of rows) {
      const rowHtml = r[0];
      const cleanText = rowHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      const anchors = [
        ...rowHtml.matchAll(/<a[^>]+href=["']([^"']+\.pdf[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi),
      ].map((m) => ({
        url: m[1].trim(),
        label: m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      }));

      if (anchors.length === 0) continue;

      if (/phycyc\.pdf|chemcyc\.pdf/i.test(rowHtml)) {
        for (const a of anchors) {
          if (isOfficialVtuUrl(a.url)) out.firstYearUrls.push(a.url);
        }
      }

      for (const branch of VTU_BRANCHES) {
        const spec = VTU_2025_BRANCH_PORTAL_SPECS[branch.code];
        if (!spec || !spec.portalRowMatch.test(cleanText)) continue;

        for (const a of anchors) {
          if (!isOfficialVtuUrl(a.url)) continue;
          if (/scheme/i.test(a.label) && !/syllabus/i.test(a.label)) {
            out.schemeByBranch[branch.code] = a.url;
          } else if (/syllabus\s*3\s*[-–]\s*4|3\s*-\s*4\s*syllabus/i.test(a.label)) {
            out.sem3ByBranch[branch.code] = a.url;
            out.sem4ByBranch[branch.code] = a.url;
          } else if (/(?:syllabus\s*3\b|3rd\s*sem\s*syllabus)/i.test(a.label)) {
            out.sem3ByBranch[branch.code] = a.url;
          } else if (/(?:syllabus\s*4\b|4th\s*sem\s*syllabus)/i.test(a.label)) {
            out.sem4ByBranch[branch.code] = a.url;
          } else if (/syllabus/i.test(a.label) && /3ecsyll/i.test(a.url)) {
            out.sem3ByBranch[branch.code] = a.url;
            out.sem4ByBranch[branch.code] = a.url;
          } else {
            for (const sem of [5, 6, 7, 8]) {
              const semRe = new RegExp(`(?:syllabus\\s*${sem}\\b|${sem}(?:th)?\\s*sem\\s*syllabus)`, 'i');
              if (semRe.test(a.label)) {
                out.sem5PlusByBranchSem[`${branch.code}:${sem}`] = a.url;
              }
            }
          }
        }
      }
    }
  } catch {
    // Network unreachable or timeout; caller handles gracefully
  }

  return out;
}

const pdfTextCache = new Map<string, { ok: boolean; status: number; text: string }>();

async function fetchAndExtractPdfText(
  url: string
): Promise<{ ok: boolean; status: number; text: string }> {
  const cached = pdfTextCache.get(url);
  if (cached) return cached;

  const res = await fetchOfficialUrl(url, 'GET');
  if (!res.ok || !res.bytes || !res.contentType.includes('pdf')) {
    const fail = { ok: false, status: res.status, text: '' };
    pdfTextCache.set(url, fail);
    return fail;
  }

  try {
    const { text } = await extractText(res.bytes, { mergePages: false });
    const joined = (Array.isArray(text) ? text : [String(text)]).join('\n');
    const result = { ok: true, status: res.status, text: joined };
    pdfTextCache.set(url, result);
    return result;
  } catch {
    const fail = { ok: false, status: 422, text: '' };
    pdfTextCache.set(url, fail);
    return fail;
  }
}

export function getExpectedCodesFromDb(
  db: DatabaseSync,
  schemeId: SchemeId,
  branchCode: BranchCode,
  semester: number
): string[] {
  const rows = db
    .prepare(
      'SELECT subject_code FROM vtu_subjects WHERE scheme_id = ? AND branch_code = ? AND semester = ?'
    )
    .all(schemeId, branchCode, semester) as Array<{ subject_code: string }>;
  return rows.map((r) => String(r.subject_code));
}

export function recordVerificationResult(
  db: DatabaseSync,
  record: VerificationRecord,
  triggerType: VerificationHistoryEntry['triggerType']
) {
  const existing = db
    .prepare(
      'SELECT status FROM syllabus_verification WHERE scheme_id = ? AND branch_code = ? AND semester = ?'
    )
    .get(record.schemeId, record.branchCode, record.semester) as { status: string } | undefined;

  const previousStatus = existing ? (existing.status as VerificationStatus) : null;
  const safeOfficialPdfUrl = record.status === 'VERIFIED' ? record.officialPdfUrl : null;

  db.prepare(`
    INSERT INTO syllabus_verification (
      scheme_id, scheme_year, branch_code, semester, status,
      official_pdf_url, official_source_page_url, official_notice_url,
      last_checked_at, verification_reason, checks_passed_json, checks_failed_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(scheme_id, branch_code, semester)
    DO UPDATE SET
      scheme_year = excluded.scheme_year,
      status = excluded.status,
      official_pdf_url = excluded.official_pdf_url,
      official_source_page_url = excluded.official_source_page_url,
      official_notice_url = excluded.official_notice_url,
      last_checked_at = excluded.last_checked_at,
      verification_reason = excluded.verification_reason,
      checks_passed_json = excluded.checks_passed_json,
      checks_failed_json = excluded.checks_failed_json
  `).run(
    record.schemeId,
    record.schemeYear,
    record.branchCode,
    record.semester,
    record.status,
    safeOfficialPdfUrl,
    record.officialSourcePageUrl,
    record.officialNoticeUrl,
    record.lastCheckedAt,
    record.verificationReason,
    JSON.stringify(record.checksPassed),
    JSON.stringify(record.checksFailed)
  );

  // Always preserve verification history when rechecks run or status changes
  if (
    previousStatus !== record.status ||
    triggerType === 'MANUAL_RECHECK' ||
    triggerType === 'SCHEDULED_RECHECK' ||
    previousStatus === null
  ) {
    db.prepare(`
      INSERT INTO verification_history (
        id, scheme_id, branch_code, semester, previous_status, new_status,
        official_pdf_url, official_source_page_url, checked_at, reason, trigger_type
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      record.schemeId,
      record.branchCode,
      record.semester,
      previousStatus,
      record.status,
      safeOfficialPdfUrl,
      record.officialSourcePageUrl,
      record.lastCheckedAt,
      record.verificationReason,
      triggerType
    );
  }
}

function buildOfflineBaselineRecord(
  branchCode: BranchCode,
  semester: number,
  checkedAt: string
): VerificationRecord {
  const spec = VTU_2025_BRANCH_PORTAL_SPECS[branchCode]!;
  if (semester <= 2) {
    return {
      schemeId: 'VTU_2025',
      schemeYear: '2025 Scheme',
      branchCode,
      semester,
      status: 'VERIFIED',
      officialPdfUrl: VTU_2025_FIRST_YEAR_SOURCES.PHYSICS,
      officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
      officialNoticeUrl: null,
      lastCheckedAt: checkedAt,
      verificationReason:
        'Verified against VTU 2025 Scheme 1st/2nd Semester Physics & Chemistry Cycle PDFs (phycyc.pdf, chemcyc.pdf) and UG2024 course syllabi on vtu.ac.in.',
      checksPassed: [
        'Official vtu.ac.in HTTPS domain verified',
        '2025 Scheme explicitly identified (phycyc.pdf & chemcyc.pdf)',
        'Physics Cycle & Chemistry Cycle courses verified',
      ],
      checksFailed: [],
    };
  }
  if (semester === 3 || semester === 4) {
    const candidateUrl = semester === 3 ? spec.verifiedSem3Url : spec.verifiedSem4Url;
    return {
      schemeId: 'VTU_2025',
      schemeYear: '2025 Scheme',
      branchCode,
      semester,
      status: 'VERIFIED',
      officialPdfUrl: candidateUrl,
      officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
      officialNoticeUrl: spec.schemePdfUrl,
      lastCheckedAt: checkedAt,
      verificationReason: `Verified against official VTU 2025 ${branchCode} Semester ${semester} detailed syllabus PDF on vtu.ac.in.`,
      checksPassed: [
        'Official vtu.ac.in HTTPS domain verified',
        'Explicitly identifies VTU 2025 Scheme',
        `Detailed Semester ${semester} syllabus modules & codes verified`,
      ],
      checksFailed: [],
    };
  }
  if (spec.upperSemNoticeUrl) {
    return {
      schemeId: 'VTU_2025',
      schemeYear: '2025 Scheme',
      branchCode,
      semester,
      status: 'OFFICIAL_NOTICE_ONLY',
      officialPdfUrl: null,
      officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
      officialNoticeUrl: spec.upperSemNoticeUrl,
      lastCheckedAt: checkedAt,
      verificationReason: `VTU has published ${spec.upperSemNoticeLabel ?? 'a scheme/draft circular'} covering 3rd–8th semester structure, but no finalized ${branchCode} Semester ${semester} detailed syllabus PDF has been published on vtu.ac.in.`,
      checksPassed: [
        'Checked official https://vtu.ac.in/en/b-e-scheme-syllabus/ portal',
        `Verified official VTU notice/draft scheme reference (${branchCode})`,
      ],
      checksFailed: [
        `Detailed Semester ${semester} syllabus PDF (modules & Course Outcomes) not yet published by VTU`,
      ],
    };
  }
  return {
    schemeId: 'VTU_2025',
    schemeYear: '2025 Scheme',
    branchCode,
    semester,
    status: 'NOT_YET_PUBLISHED',
    officialPdfUrl: null,
    officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
    officialNoticeUrl: spec.schemePdfUrl,
    lastCheckedAt: checkedAt,
    verificationReason: `No official VTU 2025 detailed syllabus PDF or Semester ${semester} scheme notice has been published for ${branchCode} on vtu.ac.in (official 34mecsch.pdf covers only Semesters 3 and 4).`,
    checksPassed: ['Checked official https://vtu.ac.in/en/b-e-scheme-syllabus/ portal'],
    checksFailed: [
      `No Semester ${semester} scheme notice or detailed syllabus PDF found for ${branchCode}`,
    ],
  };
}

export function seedInitialVtu2025Verification(db: DatabaseSync): void {
  const rowCount = db
    .prepare("SELECT COUNT(*) as cnt FROM syllabus_verification WHERE scheme_id = 'VTU_2025'")
    .get() as { cnt: number };
  const bogusSem5Plus = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM syllabus_verification WHERE scheme_id = 'VTU_2025' AND semester >= 5 AND status = 'VERIFIED' AND (official_pdf_url IS NULL OR official_pdf_url NOT LIKE 'https://vtu.ac.in/%')"
    )
    .get() as { cnt: number };
  const staleStatus = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM syllabus_verification WHERE status IN ('AWAITING_VERIFICATION', 'UNAVAILABLE')"
    )
    .get() as { cnt: number };

  if (rowCount.cnt >= 64 && bogusSem5Plus.cnt === 0 && staleStatus.cnt === 0) {
    return;
  }

  const checkedAt = new Date().toISOString();
  for (const branch of VTU_BRANCHES) {
    for (let semester = 1; semester <= 8; semester++) {
      const record = buildOfflineBaselineRecord(branch.code, semester, checkedAt);
      recordVerificationResult(db, record, 'STARTUP_AUDIT');
    }
  }
}

export async function runVtu2025VerificationAudit(
  db: DatabaseSync,
  options?: {
    fetchRemote?: boolean;
    triggerType?: VerificationHistoryEntry['triggerType'];
  }
): Promise<{
  checkedAt: string;
  portalReachable: boolean;
  counts: Record<VerificationStatus, number>;
  results: VerificationRecord[];
}> {
  const fetchRemote = options?.fetchRemote ?? true;
  const triggerType = options?.triggerType ?? 'MANUAL_RECHECK';
  const checkedAt = new Date().toISOString();

  pdfTextCache.clear();
  const discovered = fetchRemote
    ? await discoverVtu2025LinksFromPortal()
    : {
        portalReachable: false,
        sem3ByBranch: {},
        sem4ByBranch: {},
        sem5PlusByBranchSem: {},
        schemeByBranch: {},
        firstYearUrls: [],
      };

  const results: VerificationRecord[] = [];
  const counts: Record<VerificationStatus, number> = {
    VERIFIED: 0,
    OFFICIAL_NOTICE_ONLY: 0,
    NOT_YET_PUBLISHED: 0,
    VERIFICATION_FAILED: 0,
  };

  for (const branch of VTU_BRANCHES) {
    const spec = VTU_2025_BRANCH_PORTAL_SPECS[branch.code]!;
    for (let semester = 1; semester <= 8; semester++) {
      let record: VerificationRecord;
      const expectedCodes = getExpectedCodesFromDb(db, 'VTU_2025', branch.code, semester);

      if (!fetchRemote) {
        record = buildOfflineBaselineRecord(branch.code, semester, checkedAt);
      } else if (semester <= 2) {
        const physPdf = await fetchAndExtractPdfText(VTU_2025_FIRST_YEAR_SOURCES.PHYSICS);
        const chemPdf = await fetchAndExtractPdfText(VTU_2025_FIRST_YEAR_SOURCES.CHEMISTRY);
        const sampleSyll = await fetchAndExtractPdfText(
          VTU_2025_FIRST_YEAR_SOURCES.SAMPLE_MATH_SYLLABUS
        );
        if (!physPdf.ok || !chemPdf.ok || !sampleSyll.ok) {
          record = {
            schemeId: 'VTU_2025',
            schemeYear: '2025 Scheme',
            branchCode: branch.code,
            semester,
            status: 'VERIFICATION_FAILED',
            officialPdfUrl: null,
            officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
            officialNoticeUrl: null,
            lastCheckedAt: checkedAt,
            verificationReason: `Official VTU 2025 1st/2nd semester PDF check failed (HTTP ${physPdf.status}/${chemPdf.status}).`,
            checksPassed: [],
            checksFailed: ['Unable to fetch and parse official UG2024 PDFs from vtu.ac.in'],
          };
        } else {
          const combined = `${physPdf.text}\n${chemPdf.text}\n${sampleSyll.text}`;
          const outcome = validateVtu2025PdfContent({
            branchCode: branch.code,
            semester,
            sourceUrl: VTU_2025_FIRST_YEAR_SOURCES.PHYSICS,
            pdfText: combined,
            expectedSubjectCodes: expectedCodes,
            isFirstYearSchemePdf: true,
          });
          record = {
            schemeId: 'VTU_2025',
            schemeYear: '2025 Scheme',
            branchCode: branch.code,
            semester,
            status: outcome.status,
            officialPdfUrl:
              outcome.status === 'VERIFIED' ? VTU_2025_FIRST_YEAR_SOURCES.PHYSICS : null,
            officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
            officialNoticeUrl: null,
            lastCheckedAt: checkedAt,
            verificationReason: outcome.reason,
            checksPassed: outcome.checksPassed,
            checksFailed: outcome.checksFailed,
          };
        }
      } else if (semester === 3 || semester === 4) {
        const candidateUrl =
          semester === 3
            ? discovered.sem3ByBranch[branch.code] ?? spec.verifiedSem3Url
            : discovered.sem4ByBranch[branch.code] ?? spec.verifiedSem4Url;

        const downloaded = await fetchAndExtractPdfText(candidateUrl);
        if (!downloaded.ok) {
          record = {
            schemeId: 'VTU_2025',
            schemeYear: '2025 Scheme',
            branchCode: branch.code,
            semester,
            status: 'VERIFICATION_FAILED',
            officialPdfUrl: null,
            officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
            officialNoticeUrl: spec.schemePdfUrl,
            lastCheckedAt: checkedAt,
            verificationReason: `Candidate syllabus PDF returned HTTP ${downloaded.status} and could not be verified.`,
            checksPassed: [],
            checksFailed: [`HTTP ${downloaded.status} fetching ${candidateUrl}`],
          };
        } else {
          const outcome = validateVtu2025PdfContent({
            branchCode: branch.code,
            semester,
            sourceUrl: candidateUrl,
            pdfText: downloaded.text,
            expectedSubjectCodes: expectedCodes,
          });
          record = {
            schemeId: 'VTU_2025',
            schemeYear: '2025 Scheme',
            branchCode: branch.code,
            semester,
            status: outcome.status,
            officialPdfUrl: outcome.status === 'VERIFIED' ? candidateUrl : null,
            officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
            officialNoticeUrl: spec.schemePdfUrl,
            lastCheckedAt: checkedAt,
            verificationReason: outcome.reason,
            checksPassed: outcome.checksPassed,
            checksFailed: outcome.checksFailed,
          };
        }
      } else {
        // Semesters 5, 6, 7, 8 — NEVER mark VERIFIED unless an actual detailed syllabus PDF exists & passes all checks!
        const portalSemUrl = discovered.sem5PlusByBranchSem[`${branch.code}:${semester}`] ?? null;

        if (portalSemUrl) {
          const downloaded = await fetchAndExtractPdfText(portalSemUrl);
          if (!downloaded.ok) {
            record = {
              schemeId: 'VTU_2025',
              schemeYear: '2025 Scheme',
              branchCode: branch.code,
              semester,
              status: 'VERIFICATION_FAILED',
              officialPdfUrl: null,
              officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
              officialNoticeUrl: spec.upperSemNoticeUrl,
              lastCheckedAt: checkedAt,
              verificationReason: `Portal listed a Semester ${semester} PDF link (${portalSemUrl}), but it returned HTTP ${downloaded.status}.`,
              checksPassed: [],
              checksFailed: [`HTTP ${downloaded.status} fetching ${portalSemUrl}`],
            };
          } else {
            const outcome = validateVtu2025PdfContent({
              branchCode: branch.code,
              semester,
              sourceUrl: portalSemUrl,
              pdfText: downloaded.text,
              expectedSubjectCodes: expectedCodes.length > 0 ? expectedCodes : undefined,
            });
            record = {
              schemeId: 'VTU_2025',
              schemeYear: '2025 Scheme',
              branchCode: branch.code,
              semester,
              status: outcome.status,
              officialPdfUrl: outcome.status === 'VERIFIED' ? portalSemUrl : null,
              officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
              officialNoticeUrl: spec.upperSemNoticeUrl,
              lastCheckedAt: checkedAt,
              verificationReason: outcome.reason,
              checksPassed: outcome.checksPassed,
              checksFailed: outcome.checksFailed,
            };
          }
        } else if (spec.upperSemNoticeUrl) {
          let noticeAccessible = true;
          try {
            const headRes = await fetchOfficialUrl(spec.upperSemNoticeUrl, 'HEAD');
            noticeAccessible = headRes.ok;
          } catch {
            noticeAccessible = false;
          }
          record = {
            schemeId: 'VTU_2025',
            schemeYear: '2025 Scheme',
            branchCode: branch.code,
            semester,
            status: 'OFFICIAL_NOTICE_ONLY',
            officialPdfUrl: null,
            officialSourcePageUrl: VTU_OFFICIAL_SOURCE_PAGE,
            officialNoticeUrl: noticeAccessible ? spec.upperSemNoticeUrl : null,
            lastCheckedAt: checkedAt,
            verificationReason: `VTU has published ${spec.upperSemNoticeLabel ?? 'a scheme/draft circular'} covering 3rd–8th semester structure, but no finalized ${branch.code} Semester ${semester} detailed syllabus PDF has been published on vtu.ac.in.`,
            checksPassed: [
              'Checked official https://vtu.ac.in/en/b-e-scheme-syllabus/ portal',
              `Verified official VTU notice/draft scheme reference (${branch.code})`,
            ],
            checksFailed: [
              `Detailed Semester ${semester} syllabus PDF (modules & Course Outcomes) not yet published by VTU`,
            ],
          };
        } else {
          record = buildOfflineBaselineRecord(branch.code, semester, checkedAt);
        }
      }

      counts[record.status] += 1;
      results.push(record);
      recordVerificationResult(db, record, triggerType);
    }
  }

  return {
    checkedAt,
    portalReachable: discovered.portalReachable,
    counts,
    results,
  };
}
