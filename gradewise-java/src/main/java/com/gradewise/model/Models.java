package com.gradewise.model;

import java.util.List;

public final class Models {
  private Models() {}

  public enum SchemeId {
    VTU_2025("2025 Scheme", "VTU 2025 Scheme (NCrF)"),
    VTU_2022("2022 Scheme", "VTU 2022 Scheme"),
    VTU_2021("2021 Scheme", "VTU 2021 Scheme"),
    VTU_2018("2018 Scheme", "VTU 2018 Scheme (40:60)");

    public final String yearLabel;
    public final String displayName;

    SchemeId(String yearLabel, String displayName) {
      this.yearLabel = yearLabel;
      this.displayName = displayName;
    }

    public static SchemeId fromString(String raw) {
      if (raw == null) return VTU_2025;
      try {
        return SchemeId.valueOf(raw.trim().toUpperCase());
      } catch (IllegalArgumentException e) {
        return VTU_2025;
      }
    }
  }

  public enum BranchCode {
    CSE("Computer Science & Engineering"),
    ISE("Information Science & Engineering"),
    AIML("Artificial Intelligence & Machine Learning"),
    AIDS("Artificial Intelligence & Data Science"),
    ECE("Electronics & Communication Engineering"),
    EEE("Electrical & Electronics Engineering"),
    ME("Mechanical Engineering"),
    CV("Civil Engineering");

    public final String fullName;

    BranchCode(String fullName) {
      this.fullName = fullName;
    }

    public static BranchCode fromString(String raw) {
      if (raw == null) return ISE;
      try {
        return BranchCode.valueOf(raw.trim().toUpperCase());
      } catch (IllegalArgumentException e) {
        return ISE;
      }
    }
  }

  public enum FirstYearCycle {
    ALL("All"),
    PHYSICS("Physics Cycle (P-Cycle)"),
    CHEMISTRY("Chemistry Cycle (C-Cycle)");

    public final String label;

    FirstYearCycle(String label) {
      this.label = label;
    }

    public static FirstYearCycle parse(String raw, int semester) {
      if (semester > 2) return ALL;
      if (raw != null && raw.trim().equalsIgnoreCase("CHEMISTRY")) return CHEMISTRY;
      return PHYSICS;
    }
  }

  public enum VerificationStatus {
    VERIFIED("Verified"),
    OFFICIAL_NOTICE_ONLY("Official Notice Only"),
    NOT_YET_PUBLISHED("Not Yet Published"),
    VERIFICATION_FAILED("Verification Failed");

    public final String label;

    VerificationStatus(String label) {
      this.label = label;
    }

    public static VerificationStatus fromString(String raw) {
      if (raw == null) return NOT_YET_PUBLISHED;
      try {
        return VerificationStatus.valueOf(raw.trim().toUpperCase());
      } catch (IllegalArgumentException e) {
        return NOT_YET_PUBLISHED;
      }
    }
  }

  public enum AssessmentPattern {
    THEORY_50_50_STANDARD(50, 50, 25, 50, 100, 20, 35, 40),
    THEORY_50_50_MCQ(50, 50, 25, 50, 50, 20, 18, 40),
    LAB_50_50(0, 0, 0, 50, 100, 20, 35, 40),
    SKILL_LAB_50_50(0, 0, 0, 50, 50, 20, 18, 40),
    PROJECT_50_50(0, 0, 0, 50, 50, 20, 18, 40),
    CIE_ONLY_100(0, 0, 0, 0, 0, 40, 0, 40),
    NCMC_ZERO_CREDIT(0, 0, 0, 0, 0, 40, 0, 40),
    THEORY_40_60_2018(30, 30, 10, 60, 100, 16, 35, 40),
    LAB_40_60_2018(0, 0, 0, 60, 100, 16, 35, 40);

    public final int cie1Max;
    public final int cie2Max;
    public final int assignmentMax;
    public final int seeMax;
    public final int seeRawMax;
    public final int minCiePass;
    public final int minSeeRawPass;
    public final int minTotalPass;

    AssessmentPattern(
        int cie1Max,
        int cie2Max,
        int assignmentMax,
        int seeMax,
        int seeRawMax,
        int minCiePass,
        int minSeeRawPass,
        int minTotalPass) {
      this.cie1Max = cie1Max;
      this.cie2Max = cie2Max;
      this.assignmentMax = assignmentMax;
      this.seeMax = seeMax;
      this.seeRawMax = seeRawMax;
      this.minCiePass = minCiePass;
      this.minSeeRawPass = minSeeRawPass;
      this.minTotalPass = minTotalPass;
    }

    public int cieMax() {
      return switch (this) {
        case CIE_ONLY_100, NCMC_ZERO_CREDIT -> 100;
        case THEORY_40_60_2018, LAB_40_60_2018 -> 40;
        default -> 50;
      };
    }

    public boolean usesSplitCie() {
      return this == THEORY_50_50_STANDARD
          || this == THEORY_50_50_MCQ
          || this == THEORY_40_60_2018;
    }
  }

  public record VtuSubject(
      String id,
      SchemeId schemeId,
      BranchCode branchCode,
      int semester,
      FirstYearCycle cycle,
      String subjectCode,
      String subjectName,
      String category,
      int credits,
      AssessmentPattern pattern,
      String sourceUrl) {
    public boolean isOptionalAdditional() {
      return id != null && id.startsWith("VTU_2025_SKILL_LAB_");
    }
  }

  public record MarkInput(
      Double cie1,
      Double cie2,
      Double assignment,
      Double directCie,
      Double seeRaw,
      boolean absentSee) {}

  public record SubjectResult(
      VtuSubject subject,
      int finalCie,
      int scaledSee,
      int finalTotal,
      String letterGrade,
      int gradePoint,
      int creditPoints,
      boolean passedOverall,
      boolean pending,
      boolean hasCieInput,
      boolean hasSeeInput,
      String statusText,
      Integer requiredSeeRawForTarget) {}

  public record SemesterSummary(
      List<SubjectResult> subjectResults,
      double sgpa,
      int totalApplicableCredits,
      int totalEarnedCredits,
      int totalWeightedPoints,
      boolean passedAll,
      boolean hasAnyMarks,
      int enteredCount,
      int pendingCount,
      int failedCount,
      double percentageEquivalent,
      String targetMessage) {}

  public record VerificationRecord(
      SchemeId schemeId,
      String schemeYear,
      BranchCode branchCode,
      int semester,
      VerificationStatus status,
      String officialPdfUrl,
      String officialSourcePageUrl,
      String officialNoticeUrl,
      String lastCheckedAt,
      String verificationReason,
      List<String> checksPassed,
      List<String> checksFailed) {}

  public record VerificationHistoryEntry(
      String id,
      SchemeId schemeId,
      BranchCode branchCode,
      int semester,
      VerificationStatus previousStatus,
      VerificationStatus newStatus,
      String officialPdfUrl,
      String officialSourcePageUrl,
      String checkedAt,
      String reason,
      String triggerType) {}

  public record StudentRecord(
      String id,
      String usn,
      SchemeId schemeId,
      BranchCode branchCode,
      int semester,
      FirstYearCycle cycle,
      double sgpa,
      int totalCredits,
      int totalWeightedPoints,
      boolean passedAll,
      String savedAt) {}
}
