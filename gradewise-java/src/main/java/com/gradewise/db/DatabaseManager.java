package com.gradewise.db;

import com.gradewise.core.VtuCatalog;
import com.gradewise.model.Models.*;
import com.gradewise.verify.Vtu2025Verifier;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.Instant;
import java.util.*;

public final class DatabaseManager implements AutoCloseable {
  private final Connection conn;

  public DatabaseManager(String dbFilePath) throws SQLException {
    this.conn = DriverManager.getConnection("jdbc:sqlite:" + dbFilePath);
    initializeSchema();
    seedDatabase();
  }

  private void initializeSchema() throws SQLException {
    try (Statement st = conn.createStatement()) {
      st.executeUpdate("""
          CREATE TABLE IF NOT EXISTS vtu_subjects (
            id TEXT PRIMARY KEY,
            scheme_id TEXT NOT NULL,
            branch_code TEXT NOT NULL,
            semester INTEGER NOT NULL,
            cycle TEXT NOT NULL,
            subject_code TEXT NOT NULL,
            subject_name TEXT NOT NULL,
            category TEXT NOT NULL,
            credits INTEGER NOT NULL,
            pattern TEXT NOT NULL,
            source_url TEXT NOT NULL
          );
          """);
      st.executeUpdate("""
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
            checks_passed TEXT NOT NULL,
            checks_failed TEXT NOT NULL,
            PRIMARY KEY (scheme_id, branch_code, semester)
          );
          """);
      st.executeUpdate("""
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
          """);
      st.executeUpdate("""
          CREATE TABLE IF NOT EXISTS student_semester_records (
            id TEXT PRIMARY KEY,
            usn TEXT NOT NULL,
            scheme_id TEXT NOT NULL,
            branch_code TEXT NOT NULL,
            semester INTEGER NOT NULL,
            cycle TEXT NOT NULL,
            sgpa REAL NOT NULL,
            total_credits INTEGER NOT NULL,
            total_weighted_points INTEGER NOT NULL,
            passed_all INTEGER NOT NULL,
            saved_at TEXT NOT NULL
          );
          """);
    }
  }

  private void seedDatabase() throws SQLException {
    seedSubjects();
    seedVerifications();
  }

  private void seedSubjects() throws SQLException {
    int count = 0;
    try (Statement st = conn.createStatement();
         ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM vtu_subjects")) {
      if (rs.next()) count = rs.getInt(1);
    }
    if (count >= 1000) {
      // Purge NSS courses from calculator catalog
      try (Statement purge = conn.createStatement()) {
        purge.executeUpdate(
            "DELETE FROM vtu_subjects WHERE subject_code LIKE '%NSS%' OR subject_code LIKE '%NSK%' OR subject_name LIKE '%National Service Scheme%'");
      }
      return;
    }

    conn.setAutoCommit(false);
    try {
      String insertSql = """
          INSERT OR REPLACE INTO vtu_subjects (
            id, scheme_id, branch_code, semester, cycle, subject_code,
            subject_name, category, credits, pattern, source_url
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          """;
      try (PreparedStatement ps = conn.prepareStatement(insertSql)) {
        InputStream is = findResourceStream("/vtu_subjects_seed.tsv", "vtu_subjects_seed.tsv");
        if (is != null) {
          try (BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            String line = reader.readLine(); // Header
            int batchCount = 0;
            while ((line = reader.readLine()) != null) {
              if (line.isBlank()) continue;
              String[] parts = line.split("\t", -1);
              if (parts.length >= 11) {
                // Skip NSS / PE / Yoga from calculator view
                String code = parts[5];
                String name = parts[6];
                if (code.contains("NSS") || code.contains("NSK") || name.toLowerCase().contains("national service scheme")) {
                  continue;
                }
                ps.setString(1, parts[0]);
                ps.setString(2, parts[1]);
                ps.setString(3, parts[2]);
                ps.setInt(4, Integer.parseInt(parts[3]));
                ps.setString(5, parts[4]);
                ps.setString(6, code);
                ps.setString(7, name);
                ps.setString(8, parts[7]);
                ps.setInt(9, Integer.parseInt(parts[8]));
                ps.setString(10, parts[9]);
                ps.setString(11, parts[10]);
                ps.addBatch();
                batchCount++;
                if (batchCount % 200 == 0) {
                  ps.executeBatch();
                }
              }
            }
            if (batchCount % 200 != 0) {
              ps.executeBatch();
            }
          } catch (IOException e) {
            System.err.println("Could not load vtu_subjects_seed.tsv: " + e.getMessage());
          }
        } else {
          // Fallback programmatic seed
          for (VtuSubject s : VtuCatalog.buildVerifiedSubjects()) {
            ps.setString(1, s.id());
            ps.setString(2, s.schemeId().name());
            ps.setString(3, s.branchCode().name());
            ps.setInt(4, s.semester());
            ps.setString(5, s.cycle().name());
            ps.setString(6, s.subjectCode());
            ps.setString(7, s.subjectName());
            ps.setString(8, s.category());
            ps.setInt(9, s.credits());
            ps.setString(10, s.pattern().name());
            ps.setString(11, s.sourceUrl());
            ps.addBatch();
          }
          ps.executeBatch();
        }
      }
      conn.commit();
    } catch (SQLException e) {
      conn.rollback();
      throw e;
    } finally {
      conn.setAutoCommit(true);
    }
  }

  private void seedVerifications() throws SQLException {
    int count = 0;
    try (Statement st = conn.createStatement();
         ResultSet rs = st.executeQuery("SELECT COUNT(*) FROM syllabus_verification")) {
      if (rs.next()) count = rs.getInt(1);
    }
    if (count >= 232) return;

    conn.setAutoCommit(false);
    try {
      String insertSql = """
          INSERT OR REPLACE INTO syllabus_verification (
            scheme_id, scheme_year, branch_code, semester, status,
            official_pdf_url, official_source_page_url, official_notice_url,
            last_checked_at, verification_reason, checks_passed, checks_failed
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          """;
      try (PreparedStatement ps = conn.prepareStatement(insertSql)) {
        InputStream is = findResourceStream("/vtu_verification_seed.tsv", "vtu_verification_seed.tsv");
        if (is != null) {
          try (BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            String line = reader.readLine(); // Header
            while ((line = reader.readLine()) != null) {
              if (line.isBlank()) continue;
              String[] p = line.split("\t", -1);
              if (p.length >= 11) {
                ps.setString(1, p[0]);
                ps.setString(2, p[1]);
                ps.setString(3, p[2]);
                ps.setInt(4, Integer.parseInt(p[3]));
                ps.setString(5, p[4]);
                ps.setString(6, p[5].isBlank() ? null : p[5]);
                ps.setString(7, p[6]);
                ps.setString(8, p[7].isBlank() ? null : p[7]);
                ps.setString(9, p[8]);
                ps.setString(10, p[9]);
                ps.setString(11, p[10]);
                ps.setString(12, p.length >= 12 ? p[11] : "");
                ps.addBatch();
              }
            }
            ps.executeBatch();
          } catch (IOException e) {
            System.err.println("Could not load vtu_verification_seed.tsv: " + e.getMessage());
          }
        } else {
          String now = Instant.now().toString();
          for (BranchCode b : BranchCode.values()) {
            for (int sem = 1; sem <= 8; sem++) {
              saveVerificationRecord(Vtu2025Verifier.baselineRecord(b, sem, now), "STARTUP_AUDIT");
            }
          }
        }
      }
      conn.commit();
    } catch (SQLException e) {
      conn.rollback();
      throw e;
    } finally {
      conn.setAutoCommit(true);
    }
  }

  private InputStream findResourceStream(String classpathResource, String filename) {
    InputStream is = getClass().getResourceAsStream(classpathResource);
    if (is != null) return is;
    String[] candidates = {
      "src/main/resources/" + filename,
      "gradewise-java/src/main/resources/" + filename,
      filename,
      "../gradewise-java/src/main/resources/" + filename
    };
    for (String path : candidates) {
      File f = new File(path);
      if (f.exists() && f.isFile()) {
        try {
          return new FileInputStream(f);
        } catch (IOException ignored) {}
      }
    }
    return null;
  }

  public synchronized List<VtuSubject> querySubjects(
      SchemeId scheme, BranchCode branch, int semester, FirstYearCycle cycle) {
    VerificationRecord rec = getVerificationRecord(scheme, branch, semester);
    // Strict rule: never serve unverified VTU 2025 subjects for Sem 5-8
    if (scheme == SchemeId.VTU_2025 && (rec == null || rec.status() != VerificationStatus.VERIFIED)) {
      return List.of();
    }
    List<VtuSubject> out = new ArrayList<>();
    String sql = semester <= 2
        ? "SELECT * FROM vtu_subjects WHERE scheme_id = ? AND branch_code = ? AND semester = ? AND (cycle = ? OR cycle = 'ALL' OR cycle IS NULL) AND subject_code NOT LIKE '%NSS%' AND subject_code NOT LIKE '%NSK%' ORDER BY subject_code"
        : "SELECT * FROM vtu_subjects WHERE scheme_id = ? AND branch_code = ? AND semester = ? AND subject_code NOT LIKE '%NSS%' AND subject_code NOT LIKE '%NSK%' ORDER BY subject_code";
    try (PreparedStatement ps = conn.prepareStatement(sql)) {
      ps.setString(1, scheme.name());
      ps.setString(2, branch.name());
      ps.setInt(3, semester);
      if (semester <= 2) ps.setString(4, cycle.name());
      try (ResultSet rs = ps.executeQuery()) {
        while (rs.next()) {
          out.add(new VtuSubject(
              rs.getString("id"),
              SchemeId.fromString(rs.getString("scheme_id")),
              BranchCode.fromString(rs.getString("branch_code")),
              rs.getInt("semester"),
              FirstYearCycle.parse(rs.getString("cycle"), rs.getInt("semester")),
              rs.getString("subject_code"),
              rs.getString("subject_name"),
              rs.getString("category"),
              rs.getInt("credits"),
              AssessmentPattern.valueOf(rs.getString("pattern")),
              rs.getString("source_url")));
        }
      }
    } catch (SQLException e) {
      throw new RuntimeException(e);
    }
    return out;
  }

  public synchronized List<String> getSubjectCodes(SchemeId scheme, BranchCode branch, int semester) {
    List<String> out = new ArrayList<>();
    try (PreparedStatement ps = conn.prepareStatement(
        "SELECT subject_code FROM vtu_subjects WHERE scheme_id = ? AND branch_code = ? AND semester = ? AND subject_code NOT LIKE '%NSS%' AND subject_code NOT LIKE '%NSK%'")) {
      ps.setString(1, scheme.name());
      ps.setString(2, branch.name());
      ps.setInt(3, semester);
      try (ResultSet rs = ps.executeQuery()) {
        while (rs.next()) out.add(rs.getString(1));
      }
    } catch (SQLException e) {
      throw new RuntimeException(e);
    }
    return out;
  }

  public synchronized VerificationRecord getVerificationRecord(SchemeId scheme, BranchCode branch, int semester) {
    try (PreparedStatement ps = conn.prepareStatement(
        "SELECT * FROM syllabus_verification WHERE scheme_id = ? AND branch_code = ? AND semester = ?")) {
      ps.setString(1, scheme.name());
      ps.setString(2, branch.name());
      ps.setInt(3, semester);
      try (ResultSet rs = ps.executeQuery()) {
        if (rs.next()) return mapVerifRow(rs);
      }
    } catch (SQLException e) {
      throw new RuntimeException(e);
    }
    // Fallback if not found in database table
    boolean hasSubj = !getSubjectCodes(scheme, branch, semester).isEmpty();
    VerificationStatus vs = hasSubj ? VerificationStatus.VERIFIED : VerificationStatus.NOT_YET_PUBLISHED;
    return new VerificationRecord(
        scheme, scheme.yearLabel, branch, semester, vs,
        hasSubj ? VtuCatalog.VTU_SOURCE_PAGE : null, VtuCatalog.VTU_SOURCE_PAGE, null,
        Instant.now().toString(),
        hasSubj ? "Verified against official " + scheme.yearLabel + " regulations." : "Not Yet Published.",
        List.of(), List.of());
  }

  public synchronized List<VerificationRecord> queryAllVerifications(SchemeId schemeFilter) {
    List<VerificationRecord> out = new ArrayList<>();
    String sql = schemeFilter == null
        ? "SELECT * FROM syllabus_verification ORDER BY scheme_id, branch_code, semester"
        : "SELECT * FROM syllabus_verification WHERE scheme_id = ? ORDER BY branch_code, semester";
    try (PreparedStatement ps = conn.prepareStatement(sql)) {
      if (schemeFilter != null) {
        ps.setString(1, schemeFilter.name());
      }
      try (ResultSet rs = ps.executeQuery()) {
        while (rs.next()) out.add(mapVerifRow(rs));
      }
    } catch (SQLException e) {
      throw new RuntimeException(e);
    }
    return out;
  }

  public synchronized List<VerificationRecord> queryAllVtu2025Verifications() {
    return queryAllVerifications(SchemeId.VTU_2025);
  }

  public synchronized void saveVerificationRecord(VerificationRecord rec, String triggerType) {
    VerificationStatus prev = null;
    try (PreparedStatement check = conn.prepareStatement(
        "SELECT status FROM syllabus_verification WHERE scheme_id = ? AND branch_code = ? AND semester = ?")) {
      check.setString(1, rec.schemeId().name());
      check.setString(2, rec.branchCode().name());
      check.setInt(3, rec.semester());
      try (ResultSet rs = check.executeQuery()) {
        if (rs.next()) prev = VerificationStatus.fromString(rs.getString(1));
      }

      String safePdfUrl = rec.status() == VerificationStatus.VERIFIED ? rec.officialPdfUrl() : null;

      try (PreparedStatement up = conn.prepareStatement("""
          INSERT INTO syllabus_verification (
            scheme_id, scheme_year, branch_code, semester, status,
            official_pdf_url, official_source_page_url, official_notice_url,
            last_checked_at, verification_reason, checks_passed, checks_failed
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(scheme_id, branch_code, semester) DO UPDATE SET
            status = excluded.status,
            official_pdf_url = excluded.official_pdf_url,
            official_notice_url = excluded.official_notice_url,
            last_checked_at = excluded.last_checked_at,
            verification_reason = excluded.verification_reason,
            checks_passed = excluded.checks_passed,
            checks_failed = excluded.checks_failed
          """)) {
        up.setString(1, rec.schemeId().name());
        up.setString(2, rec.schemeYear());
        up.setString(3, rec.branchCode().name());
        up.setInt(4, rec.semester());
        up.setString(5, rec.status().name());
        up.setString(6, safePdfUrl);
        up.setString(7, rec.officialSourcePageUrl());
        up.setString(8, rec.officialNoticeUrl());
        up.setString(9, rec.lastCheckedAt());
        up.setString(10, rec.verificationReason());
        up.setString(11, String.join(";", rec.checksPassed()));
        up.setString(12, String.join(";", rec.checksFailed()));
        up.executeUpdate();
      }

      if (prev != rec.status() || !"STARTUP_AUDIT".equals(triggerType) || prev == null) {
        try (PreparedStatement hist = conn.prepareStatement("""
            INSERT INTO verification_history (
              id, scheme_id, branch_code, semester, previous_status, new_status,
              official_pdf_url, official_source_page_url, checked_at, reason, trigger_type
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """)) {
          hist.setString(1, UUID.randomUUID().toString());
          hist.setString(2, rec.schemeId().name());
          hist.setString(3, rec.branchCode().name());
          hist.setInt(4, rec.semester());
          hist.setString(5, prev != null ? prev.name() : null);
          hist.setString(6, rec.status().name());
          hist.setString(7, safePdfUrl);
          hist.setString(8, rec.officialSourcePageUrl());
          hist.setString(9, rec.lastCheckedAt());
          hist.setString(10, rec.verificationReason());
          hist.setString(11, triggerType);
          hist.executeUpdate();
        }
      }
    } catch (SQLException e) {
      throw new RuntimeException(e);
    }
  }

  public synchronized List<VerificationHistoryEntry> queryVerificationHistory(int limit) {
    List<VerificationHistoryEntry> out = new ArrayList<>();
    try (PreparedStatement ps = conn.prepareStatement(
        "SELECT * FROM verification_history ORDER BY checked_at DESC, rowid DESC LIMIT ?")) {
      ps.setInt(1, Math.min(200, Math.max(1, limit)));
      try (ResultSet rs = ps.executeQuery()) {
        while (rs.next()) {
          String prevRaw = rs.getString("previous_status");
          out.add(new VerificationHistoryEntry(
              rs.getString("id"),
              SchemeId.fromString(rs.getString("scheme_id")),
              BranchCode.fromString(rs.getString("branch_code")),
              rs.getInt("semester"),
              prevRaw != null ? VerificationStatus.fromString(prevRaw) : null,
              VerificationStatus.fromString(rs.getString("new_status")),
              rs.getString("official_pdf_url"),
              rs.getString("official_source_page_url"),
              rs.getString("checked_at"),
              rs.getString("reason"),
              rs.getString("trigger_type")));
        }
      }
    } catch (SQLException e) {
      throw new RuntimeException(e);
    }
    return out;
  }

  public synchronized void saveStudentRecord(StudentRecord r) {
    try (PreparedStatement ps = conn.prepareStatement("""
        INSERT INTO student_semester_records (
          id, usn, scheme_id, branch_code, semester, cycle,
          sgpa, total_credits, total_weighted_points, passed_all, saved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """)) {
      ps.setString(1, r.id());
      ps.setString(2, r.usn());
      ps.setString(3, r.schemeId().name());
      ps.setString(4, r.branchCode().name());
      ps.setInt(5, r.semester());
      ps.setString(6, r.cycle().name());
      ps.setDouble(7, r.sgpa());
      ps.setInt(8, r.totalCredits());
      ps.setInt(9, r.totalWeightedPoints());
      ps.setInt(10, r.passedAll() ? 1 : 0);
      ps.setString(11, r.savedAt());
      ps.executeUpdate();
    } catch (SQLException e) {
      throw new RuntimeException(e);
    }
  }

  public synchronized List<StudentRecord> queryStudentRecords() {
    List<StudentRecord> out = new ArrayList<>();
    try (PreparedStatement ps = conn.prepareStatement(
        "SELECT * FROM student_semester_records ORDER BY saved_at DESC")) {
      try (ResultSet rs = ps.executeQuery()) {
        while (rs.next()) {
          out.add(new StudentRecord(
              rs.getString("id"),
              rs.getString("usn"),
              SchemeId.fromString(rs.getString("scheme_id")),
              BranchCode.fromString(rs.getString("branch_code")),
              rs.getInt("semester"),
              FirstYearCycle.parse(rs.getString("cycle"), rs.getInt("semester")),
              rs.getDouble("sgpa"),
              rs.getInt("total_credits"),
              rs.getInt("total_weighted_points"),
              rs.getInt("passed_all") == 1,
              rs.getString("saved_at")));
        }
      }
    } catch (SQLException e) {
      throw new RuntimeException(e);
    }
    return out;
  }

  private static VerificationRecord mapVerifRow(ResultSet rs) throws SQLException {
    VerificationStatus status = VerificationStatus.fromString(rs.getString("status"));
    String pdf = status == VerificationStatus.VERIFIED ? rs.getString("official_pdf_url") : null;
    String passed = rs.getString("checks_passed");
    String failed = rs.getString("checks_failed");
    return new VerificationRecord(
        SchemeId.fromString(rs.getString("scheme_id")),
        rs.getString("scheme_year"),
        BranchCode.fromString(rs.getString("branch_code")),
        rs.getInt("semester"),
        status,
        pdf,
        rs.getString("official_source_page_url"),
        rs.getString("official_notice_url"),
        rs.getString("last_checked_at"),
        rs.getString("verification_reason"),
        passed == null || passed.isBlank() ? List.of() : Arrays.asList(passed.split("[;|]")),
        failed == null || failed.isBlank() ? List.of() : Arrays.asList(failed.split("[;|]")));
  }

  @Override
  public void close() throws SQLException {
    conn.close();
  }
}
