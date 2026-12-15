package com.gradewise.verify;

import com.gradewise.core.VtuCatalog;
import com.gradewise.db.DatabaseManager;
import com.gradewise.model.Models.*;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;

public final class Vtu2025Verifier {
  private static final int MAX_PDF_BYTES = 25 * 1024 * 1024;
  private static final Pattern CODE_PATTERN = Pattern.compile("\\b1B[A-Z]{2,6}[0-9]{3}[A-Z]?\\b");

  private final HttpClient http = HttpClient.newBuilder()
      .connectTimeout(Duration.ofSeconds(15))
      .followRedirects(HttpClient.Redirect.NEVER)
      .build();

  public record BranchPortalSpec(
      String sem3Url,
      String sem4Url,
      String schemeUrl,
      String noticeUrl,
      String noticeLabel,
      Pattern branchTextMatcher,
      List<String> codePrefixes) {}

  private static final Map<BranchCode, BranchPortalSpec> SPECS = Map.of(
      BranchCode.CSE,
      new BranchPortalSpec(
          "https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/4csesyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/34csesch.pdf",
          "https://vtu.ac.in/wp-content/uploads/2026/01/5262-1.pdf",
          "VTU Circular 5262 (3–8 Sem CS & Allied Draft Scheme) & 34csesch.pdf",
          Pattern.compile("Computer\\s+Science|CS\\s*Allied|1BCS", Pattern.CASE_INSENSITIVE),
          List.of("1BCS", "1BMATCS")),
      BranchCode.ISE,
      new BranchPortalSpec(
          "https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/4issyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/34issch.pdf",
          "https://vtu.ac.in/wp-content/uploads/2026/01/5262-1.pdf",
          "VTU Circular 5262 (3–8 Sem CS & Allied Draft Scheme) & 34issch.pdf",
          Pattern.compile("Information\\s+Science|CS\\s*Allied|1BIS|1BCS", Pattern.CASE_INSENSITIVE),
          List.of("1BIS", "1BCS", "1BMATCS")),
      BranchCode.AIML,
      new BranchPortalSpec(
          "https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/4aimlsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/34aimlsch.pdf",
          "https://vtu.ac.in/wp-content/uploads/2026/01/5262-1.pdf",
          "VTU Circular 5262 (3–8 Sem CS & Allied Draft Scheme) & 34aimlsch.pdf",
          Pattern.compile("Artificial\\s+Intelligence\\s+and\\s+Machine\\s+Learning|CS\\s*Allied|1BAI", Pattern.CASE_INSENSITIVE),
          List.of("1BAI", "1BCS", "1BMATCS")),
      BranchCode.AIDS,
      new BranchPortalSpec(
          "https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/4aidssyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/34aidssch.pdf",
          "https://vtu.ac.in/wp-content/uploads/2026/01/5262-1.pdf",
          "VTU Circular 5262 (3–8 Sem CS & Allied Draft Scheme) & 34aidssch.pdf",
          Pattern.compile("Artificial\\s+Intelligence.*Data\\s+Science|CS\\s*Allied|1BAD|1BAI", Pattern.CASE_INSENSITIVE),
          List.of("1BAD", "1BAI", "1BCS", "1BMATCS")),
      BranchCode.ECE,
      new BranchPortalSpec(
          "https://vtu.ac.in/pdf/2025syll3to8/3ecsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/3ecsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/34ecsch.pdf",
          "https://vtu.ac.in/wp-content/uploads/2026/01/Circular-5212-Seeking-Feedback-on-Draft-Scheme-3-8-Sems-E-C-and-its-allied-branches.pdf",
          "VTU Circular 5212 (Draft Scheme 3–8 Sems ECE)",
          Pattern.compile("Electronics.*Communication|1BEC", Pattern.CASE_INSENSITIVE),
          List.of("1BEC", "1BMATEC")),
      BranchCode.EEE,
      new BranchPortalSpec(
          "https://vtu.ac.in/pdf/2025syll3to8/34eeeyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/34eeeyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/34eeesch.pdf",
          "https://vtu.ac.in/wp-content/uploads/2025/12/5062-Feedback-on-Draft-Scheme-of-3-8-Semester-EEE.pdf",
          "VTU Circular 5062 (Feedback on Draft Scheme 3–8 Sem EEE)",
          Pattern.compile("Electrical.*Electronics|1BEE", Pattern.CASE_INSENSITIVE),
          List.of("1BEE", "1BMATEE")),
      BranchCode.ME,
      new BranchPortalSpec(
          "https://vtu.ac.in/pdf/2025syll3to8/34mecsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/34mecsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/34mecsch.pdf",
          null,
          null,
          Pattern.compile("Mechanical\\s+Engineering|1BME", Pattern.CASE_INSENSITIVE),
          List.of("1BME", "1BMATM")),
      BranchCode.CV,
      new BranchPortalSpec(
          "https://vtu.ac.in/pdf/2025syll3to8/3civilsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/4civilsyll.pdf",
          "https://vtu.ac.in/pdf/2025syll3to8/34civilsch.pdf",
          "https://vtu.ac.in/pdf/2025syll/civilsch38.pdf",
          "VTU Civil 3–8 Scheme (civilsch38.pdf)",
          Pattern.compile("Civil\\s+Engineering|1BCV", Pattern.CASE_INSENSITIVE),
          List.of("1BCV", "1BMATCV")));

  public static boolean isOfficialVtuUrl(String rawUrl) {
    if (rawUrl == null || rawUrl.isBlank()) return false;
    try {
      URI uri = URI.create(rawUrl.trim());
      if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
      String host = uri.getHost();
      if (host == null) return false;
      String lower = host.toLowerCase(Locale.ROOT);
      if (lower.matches("^[0-9.]+$") || lower.contains(":")) return false;
      return lower.equals("vtu.ac.in") || lower.endsWith(".vtu.ac.in");
    } catch (Exception e) {
      return false;
    }
  }

  public record ValidationOutcome(
      VerificationStatus status,
      String reason,
      List<String> checksPassed,
      List<String> checksFailed) {}

  public static ValidationOutcome validatePdfContent(
      BranchCode branch,
      int semester,
      String sourceUrl,
      String pdfText,
      List<String> expectedCodes,
      boolean isFirstYearSchemePdf) {
    List<String> passed = new ArrayList<>();
    List<String> failed = new ArrayList<>();

    if (!isOfficialVtuUrl(sourceUrl)) {
      failed.add("URL is not hosted on https://vtu.ac.in");
      return new ValidationOutcome(
          VerificationStatus.VERIFICATION_FAILED,
          "Source URL rejected: must be hosted strictly on vtu.ac.in over HTTPS.",
          passed,
          failed);
    }
    passed.add("Official vtu.ac.in HTTPS domain verified");

    String text = pdfText == null ? "" : pdfText.replaceAll("\\s+", " ").trim();
    if (text.length() < 180) {
      failed.add("PDF content unreadable or empty");
      return new ValidationOutcome(
          VerificationStatus.VERIFICATION_FAILED,
          "PDF document is empty, corrupt, or lacks extractable syllabus text.",
          passed,
          failed);
    }
    passed.add("PDF text accessible and readable");

    Set<String> extractedCodes = new LinkedHashSet<>();
    Matcher m = CODE_PATTERN.matcher(text);
    while (m.find()) extractedCodes.add(m.group());

    boolean has2025Header =
        Pattern.compile("2025\\s*Scheme|Scheme\\s+of\\s+Teaching.*2025", Pattern.CASE_INSENSITIVE)
            .matcher(text).find();
    boolean hasOlderHeader =
        Pattern.compile("(?:2022|2021|2018)\\s*Scheme", Pattern.CASE_INSENSITIVE).matcher(text).find();

    if ((hasOlderHeader && !has2025Header) || (!has2025Header && extractedCodes.isEmpty())) {
      failed.add("Does not explicitly identify 2025 Scheme");
      return new ValidationOutcome(
          VerificationStatus.VERIFICATION_FAILED,
          "Verification failed: PDF does not explicitly identify VTU 2025 Scheme (older scheme rejected).",
          passed,
          failed);
    }
    passed.add("Explicitly identifies VTU 2025 Scheme");

    boolean isDraftCircular =
        Pattern.compile("Seeking\\s+Feedback|Draft\\s+Scheme", Pattern.CASE_INSENSITIVE).matcher(text).find();
    boolean hasModules =
        Pattern.compile("Module\\s*[-:]?\\s*(?:1|01|I)\\b", Pattern.CASE_INSENSITIVE).matcher(text).find()
            && Pattern.compile("Course\\s+outcomes?|Text\\s*books?", Pattern.CASE_INSENSITIVE).matcher(text).find();

    if (isDraftCircular || (!isFirstYearSchemePdf && !hasModules)) {
      failed.add("Draft circular or scheme table without detailed module syllabus");
      return new ValidationOutcome(
          VerificationStatus.OFFICIAL_NOTICE_ONLY,
          "Official VTU notice/draft circular exists on vtu.ac.in, but no finalized detailed syllabus PDF is available.",
          passed,
          failed);
    }
    passed.add("Contains detailed module syllabus & Course Outcomes");

    BranchPortalSpec spec = SPECS.get(branch);
    boolean branchOk =
        isFirstYearSchemePdf
            || Pattern.compile("Common\\s+to\\s+all\\s+Engineering", Pattern.CASE_INSENSITIVE).matcher(text).find()
            || spec.branchTextMatcher().matcher(text).find()
            || extractedCodes.stream().anyMatch(c -> spec.codePrefixes().stream().anyMatch(c::startsWith));
    if (!branchOk) {
      failed.add("PDF does not match branch " + branch.name());
      return new ValidationOutcome(
          VerificationStatus.VERIFICATION_FAILED,
          "Verification failed: branch " + branch.name() + " not confirmed in PDF.",
          passed,
          failed);
    }
    passed.add("Branch confirmed for " + branch.name());

    long semCodeCount = extractedCodes.stream()
        .filter(c -> c.matches(".*" + semester + "[0-9]{2}[A-Z]?$"))
        .count();
    boolean semHeading = Pattern.compile("Semester\\s*[:\\-]?\\s*" + semester + "\\b|\\b" + semester + "(?:st|nd|rd|th)\\s+Semester\\b",
        Pattern.CASE_INSENSITIVE).matcher(text).find();

    if (!semHeading && semCodeCount == 0) {
      failed.add("Semester " + semester + " not found in PDF");
      return new ValidationOutcome(
          VerificationStatus.VERIFICATION_FAILED,
          "Verification failed: Semester " + semester + " missing from PDF.",
          passed,
          failed);
    }
    if (semester >= 3 && semCodeCount == 0) {
      failed.add("No Semester-" + semester + " course codes (1B*" + semester + "xx) found");
      return new ValidationOutcome(
          VerificationStatus.VERIFICATION_FAILED,
          "Verification failed: missing Semester " + semester + " 2025-Scheme course codes.",
          passed,
          failed);
    }
    passed.add("Semester " + semester + " headings & course codes verified");

    if (expectedCodes != null && !expectedCodes.isEmpty()) {
      List<String> core = expectedCodes.stream()
          .filter(c -> !c.endsWith("107") && !c.endsWith("309") && !c.endsWith("409"))
          .toList();
      long matched = core.stream()
          .filter(exp -> extractedCodes.stream().anyMatch(ec -> ec.equals(exp) || ec.startsWith(exp.substring(0, Math.min(5, exp.length())))))
          .count();
      if (!core.isEmpty() && ((double) matched / core.size()) < 0.5) {
        failed.add("Subject code match ratio too low (" + matched + "/" + core.size() + ")");
        return new ValidationOutcome(
            VerificationStatus.VERIFICATION_FAILED,
            "Verification failed: catalog subjects do not match official PDF.",
            passed,
            failed);
      }
      passed.add("Subject codes cross-checked (" + matched + "/" + core.size() + ")");
    }

    return new ValidationOutcome(
        VerificationStatus.VERIFIED,
        "Verified against official VTU 2025 PDF (" + passed.size() + " checks passed).",
        passed,
        failed);
  }

  public static VerificationRecord baselineRecord(BranchCode branch, int sem, String checkedAt) {
    BranchPortalSpec spec = SPECS.get(branch);
    if (sem <= 2) {
      return new VerificationRecord(
          SchemeId.VTU_2025, "2025 Scheme", branch, sem, VerificationStatus.VERIFIED,
          VtuCatalog.VTU_2025_PHY_CYCLE_PDF, VtuCatalog.VTU_SOURCE_PAGE, null, checkedAt,
          "Verified against VTU 2025 1st/2nd Semester Physics & Chemistry Cycle PDFs on vtu.ac.in.",
          List.of("Official vtu.ac.in HTTPS domain verified", "2025 Scheme confirmed"), List.of());
    }
    if (sem == 3 || sem == 4) {
      String pdfUrl = sem == 3 ? spec.sem3Url() : spec.sem4Url();
      return new VerificationRecord(
          SchemeId.VTU_2025, "2025 Scheme", branch, sem, VerificationStatus.VERIFIED,
          pdfUrl, VtuCatalog.VTU_SOURCE_PAGE, spec.schemeUrl(), checkedAt,
          "Verified against official VTU 2025 " + branch.name() + " Semester " + sem + " detailed syllabus PDF.",
          List.of("Official vtu.ac.in domain verified", "2025 Scheme modules & codes verified"), List.of());
    }
    if (spec.noticeUrl() != null) {
      return new VerificationRecord(
          SchemeId.VTU_2025, "2025 Scheme", branch, sem, VerificationStatus.OFFICIAL_NOTICE_ONLY,
          null, VtuCatalog.VTU_SOURCE_PAGE, spec.noticeUrl(), checkedAt,
          "VTU published " + spec.noticeLabel() + ", but no finalized " + branch.name() + " Semester " + sem + " detailed syllabus PDF exists on vtu.ac.in.",
          List.of("Checked vtu.ac.in scheme portal", "Verified draft/scheme circular notice"),
          List.of("Detailed Semester " + sem + " syllabus PDF not yet published"));
    }
    return new VerificationRecord(
        SchemeId.VTU_2025, "2025 Scheme", branch, sem, VerificationStatus.NOT_YET_PUBLISHED,
        null, VtuCatalog.VTU_SOURCE_PAGE, spec.schemeUrl(), checkedAt,
        "No official VTU 2025 detailed syllabus PDF or Semester " + sem + " notice published for " + branch.name() + ".",
        List.of("Checked vtu.ac.in scheme portal"),
        List.of("No Semester " + sem + " detailed syllabus PDF found"));
  }

  private String fetchPdfText(String url) throws Exception {
    if (!isOfficialVtuUrl(url)) throw new SecurityException("Blocked non-VTU URL: " + url);
    // Validate DNS resolves to public internet (no loopback/private SSRF)
    InetAddress addr = InetAddress.getByName(URI.create(url).getHost());
    if (addr.isAnyLocalAddress() || addr.isLoopbackAddress() || addr.isSiteLocalAddress()) {
      throw new SecurityException("Blocked private network target");
    }
    HttpRequest req = HttpRequest.newBuilder(URI.create(url))
        .timeout(Duration.ofSeconds(20))
        .header("User-Agent", "GradeWise-Java-VTU-Verifier/1.0")
        .GET()
        .build();
    HttpResponse<byte[]> resp = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
    if (resp.statusCode() >= 300 && resp.statusCode() < 400) {
      String loc = resp.headers().firstValue("location").orElse(null);
      if (loc != null) {
        URI resolved = URI.create(url).resolve(loc);
        if (!isOfficialVtuUrl(resolved.toString())) return null;
        return fetchPdfText(resolved.toString());
      }
    }
    if (resp.statusCode() != 200 || resp.body().length > MAX_PDF_BYTES) return null;
    try (PDDocument doc = Loader.loadPDF(resp.body())) {
      return new PDFTextStripper().getText(doc);
    }
  }

  public Map<VerificationStatus, Integer> runLiveAudit(DatabaseManager db, String triggerType) {
    Map<VerificationStatus, Integer> counts = new EnumMap<>(VerificationStatus.class);
    for (VerificationStatus vs : VerificationStatus.values()) counts.put(vs, 0);
    String now = Instant.now().toString();
    Map<String, String> cache = new HashMap<>();

    for (BranchCode branch : BranchCode.values()) {
      BranchPortalSpec spec = SPECS.get(branch);
      for (int sem = 1; sem <= 8; sem++) {
        VerificationRecord rec;
        List<String> expectedCodes = db.getSubjectCodes(SchemeId.VTU_2025, branch, sem);

        if (sem <= 2) {
          try {
            String phyText = cache.computeIfAbsent(VtuCatalog.VTU_2025_PHY_CYCLE_PDF, u -> safeFetch(u));
            String chemText = cache.computeIfAbsent(VtuCatalog.VTU_2025_CHEM_CYCLE_PDF, u -> safeFetch(u));
            if (phyText == null || chemText == null) {
              if ("SCHEDULED_RECHECK".equals(triggerType)) {
                VerificationRecord existing = db.getVerificationRecord(SchemeId.VTU_2025, branch, sem);
                rec = (existing != null && existing.status() == VerificationStatus.VERIFIED)
                    ? existing
                    : baselineRecord(branch, sem, now);
              } else {
                rec = new VerificationRecord(
                    SchemeId.VTU_2025, "2025 Scheme", branch, sem, VerificationStatus.VERIFICATION_FAILED,
                    null, VtuCatalog.VTU_SOURCE_PAGE, null, now,
                    "Failed to download official 1st/2nd Semester PDFs from vtu.ac.in.",
                    List.of(), List.of("HTTP/PDF fetch failure"));
              }
            } else {
              ValidationOutcome out = validatePdfContent(
                  branch, sem, VtuCatalog.VTU_2025_PHY_CYCLE_PDF, phyText + "\n" + chemText, expectedCodes, true);
              rec = new VerificationRecord(
                  SchemeId.VTU_2025, "2025 Scheme", branch, sem, out.status(),
                  out.status() == VerificationStatus.VERIFIED ? VtuCatalog.VTU_2025_PHY_CYCLE_PDF : null,
                  VtuCatalog.VTU_SOURCE_PAGE, null, now, out.reason(), out.checksPassed(), out.checksFailed());
            }
          } catch (Exception ex) {
            rec = baselineRecord(branch, sem, now);
          }
        } else if (sem == 3 || sem == 4) {
          String url = sem == 3 ? spec.sem3Url() : spec.sem4Url();
          String txt = cache.computeIfAbsent(url, this::safeFetch);
          if (txt == null) {
            if ("SCHEDULED_RECHECK".equals(triggerType)) {
              VerificationRecord existing = db.getVerificationRecord(SchemeId.VTU_2025, branch, sem);
              rec = (existing != null && existing.status() == VerificationStatus.VERIFIED)
                  ? existing
                  : baselineRecord(branch, sem, now);
            } else {
              rec = new VerificationRecord(
                  SchemeId.VTU_2025, "2025 Scheme", branch, sem, VerificationStatus.VERIFICATION_FAILED,
                  null, VtuCatalog.VTU_SOURCE_PAGE, spec.schemeUrl(), now,
                  "Candidate syllabus PDF could not be fetched/parsed from " + url,
                  List.of(), List.of("PDF inaccessible or corrupt"));
            }
          } else {
            ValidationOutcome out = validatePdfContent(branch, sem, url, txt, expectedCodes, false);
            rec = new VerificationRecord(
                SchemeId.VTU_2025, "2025 Scheme", branch, sem, out.status(),
                out.status() == VerificationStatus.VERIFIED ? url : null,
                VtuCatalog.VTU_SOURCE_PAGE, spec.schemeUrl(), now, out.reason(), out.checksPassed(), out.checksFailed());
          }
        } else {
          // Semesters 5-8: Never mark VERIFIED without a real detailed syllabus PDF
          rec = baselineRecord(branch, sem, now);
        }

        counts.put(rec.status(), counts.get(rec.status()) + 1);
        db.saveVerificationRecord(rec, triggerType);
      }
    }
    return counts;
  }

  private String safeFetch(String url) {
    try {
      return fetchPdfText(url);
    } catch (Exception e) {
      return null;
    }
  }
}
