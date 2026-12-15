package com.gradewise.core;

import com.gradewise.model.Models.*;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public final class VtuCalculator {
  private VtuCalculator() {}

  public static int gradePointFor(int totalMarks, boolean passedOverall, SchemeId scheme) {
    if (!passedOverall) return 0;
    if (totalMarks >= 90) return 10;
    if (totalMarks >= 80) return 9;
    if (totalMarks >= 70) return 8;
    if (totalMarks >= 60) return 7;
    if (scheme == SchemeId.VTU_2018) {
      if (totalMarks >= 50) return 6;
      if (totalMarks >= 45) return 5;
      if (totalMarks >= 40) return 4;
      return 0;
    }
    if (totalMarks >= 55) return 6;
    if (totalMarks >= 50) return 5;
    if (totalMarks >= 40) return 4;
    return 0;
  }

  public static int gradePointFor(int totalMarks, boolean passedOverall) {
    return gradePointFor(totalMarks, passedOverall, SchemeId.VTU_2025);
  }

  public static String letterGradeFor(int gp, SchemeId scheme) {
    if (scheme == SchemeId.VTU_2018) {
      return switch (gp) {
        case 10 -> "S";
        case 9 -> "A";
        case 8 -> "B";
        case 7 -> "C";
        case 6 -> "D";
        case 5, 4 -> "E";
        default -> "F";
      };
    }
    return switch (gp) {
      case 10 -> "O";
      case 9 -> "A+";
      case 8 -> "A";
      case 7 -> "B+";
      case 6 -> "B";
      case 5 -> "C";
      case 4 -> "P";
      default -> "F";
    };
  }

  public static String letterGradeFor(int gp) {
    return letterGradeFor(gp, SchemeId.VTU_2025);
  }

  private static boolean isEntered(Double val) {
    return val != null && Double.isFinite(val);
  }

  private static double orZero(Double val) {
    return isEntered(val) ? val : 0.0;
  }

  public static List<String> validateMarks(
      List<VtuSubject> subjects, Map<String, MarkInput> marksMap) {
    List<String> errors = new ArrayList<>();
    for (VtuSubject s : subjects) {
      MarkInput m = marksMap.get(s.id());
      if (m == null) continue;
      AssessmentPattern p = s.pattern();
      if (p.usesSplitCie()) {
        if (m.cie1() != null && (!Double.isFinite(m.cie1()) || m.cie1() < 0 || m.cie1() > p.cie1Max)) {
          errors.add(s.subjectCode() + " CIE 1 must be between 0 and " + p.cie1Max + ".");
        }
        if (m.cie2() != null && (!Double.isFinite(m.cie2()) || m.cie2() < 0 || m.cie2() > p.cie2Max)) {
          errors.add(s.subjectCode() + " CIE 2 must be between 0 and " + p.cie2Max + ".");
        }
        if (m.assignment() != null && (!Double.isFinite(m.assignment()) || m.assignment() < 0 || m.assignment() > p.assignmentMax)) {
          errors.add(s.subjectCode() + " Assignment must be between 0 and " + p.assignmentMax + ".");
        }
      } else if (m.directCie() != null && (!Double.isFinite(m.directCie()) || m.directCie() < 0 || m.directCie() > p.cieMax())) {
        errors.add(s.subjectCode() + " Direct CIE must be between 0 and " + p.cieMax() + ".");
      }

      if (p.seeRawMax > 0 && !m.absentSee() && m.seeRaw() != null) {
        if (!Double.isFinite(m.seeRaw()) || m.seeRaw() < 0 || m.seeRaw() > p.seeRawMax) {
          errors.add(s.subjectCode() + " External SEE marks must be between 0 and " + p.seeRawMax + ".");
        }
      }
    }
    return errors;
  }

  public static int computeFinalCie(VtuSubject s, MarkInput input) {
    AssessmentPattern p = s.pattern();
    if (p == AssessmentPattern.THEORY_40_60_2018) {
      double avg = (clamp(orZero(input.cie1()), 0, p.cie1Max) + clamp(orZero(input.cie2()), 0, p.cie2Max)) / 2.0;
      return (int) Math.min(40, Math.round(avg + clamp(orZero(input.assignment()), 0, p.assignmentMax)));
    }
    if (p.usesSplitCie()) {
      double avg = (clamp(orZero(input.cie1()), 0, p.cie1Max) + clamp(orZero(input.cie2()), 0, p.cie2Max)) / 2.0;
      double scaledCie = (avg / 50.0) * 25.0;
      return (int) Math.min(50, Math.round(scaledCie + clamp(orZero(input.assignment()), 0, p.assignmentMax)));
    }
    return (int) Math.round(clamp(orZero(input.directCie()), 0, p.cieMax()));
  }

  public static int scaleSee(VtuSubject s, double seeRaw) {
    AssessmentPattern p = s.pattern();
    if (p.seeRawMax == 0) return 0;
    double clamped = clamp(seeRaw, 0, p.seeRawMax);
    if (p.seeRawMax == p.seeMax) {
      return (int) Math.round(clamped);
    }
    return (int) Math.round((clamped / p.seeRawMax) * p.seeMax);
  }

  public static SubjectResult calculateSubject(VtuSubject s, MarkInput rawInput) {
    MarkInput input = rawInput != null ? rawInput : new MarkInput(null, null, null, null, null, false);
    AssessmentPattern p = s.pattern();
    boolean usesSplit = p.usesSplitCie();

    boolean hasCie = usesSplit
        ? (isEntered(input.cie1()) || isEntered(input.cie2()) || isEntered(input.assignment()))
        : isEntered(input.directCie());
    boolean cieComplete = usesSplit
        ? (isEntered(input.cie1()) && isEntered(input.cie2()) && isEntered(input.assignment()))
        : isEntered(input.directCie());
    boolean hasSee = p.seeRawMax == 0 ? hasCie : (input.absentSee() || isEntered(input.seeRaw()));
    boolean hasAny = hasCie || input.absentSee() || (p.seeRawMax > 0 && isEntered(input.seeRaw()));

    if (!hasAny) {
      return new SubjectResult(s, 0, 0, 0, "—", 0, 0, false, true, false, false, "PENDING", null);
    }

    int finalCie = computeFinalCie(s, input);
    boolean passedCie = finalCie >= p.minCiePass;
    int rawSee = hasSee && !input.absentSee() ? (int) Math.round(clamp(orZero(input.seeRaw()), 0, p.seeRawMax)) : 0;
    int scaledSee = hasSee ? scaleSee(s, rawSee) : 0;
    int total = finalCie + scaledSee;

    boolean waitingForCie = !hasCie && p.seeRawMax > 0 && hasSee;
    boolean waitingForPartialCie = hasCie && !cieComplete && !hasSee;
    boolean waitingForSee = hasCie && cieComplete && passedCie && p.seeRawMax > 0 && !hasSee;

    if (waitingForCie || waitingForPartialCie || waitingForSee) {
      return new SubjectResult(
          s, finalCie, scaledSee, total, "—", 0, 0, false, true, hasCie, hasSee, "PENDING", null);
    }

    if (p == AssessmentPattern.NCMC_ZERO_CREDIT) {
      boolean pp = finalCie >= p.minCiePass;
      return new SubjectResult(
          s, finalCie, 0, finalCie, pp ? "PP" : "NP", 0, 0, pp, false, hasCie, hasSee, pp ? "PP" : "NP", null);
    }

    boolean passedSee = p.seeRawMax == 0 || (!input.absentSee() && rawSee >= p.minSeeRawPass);
    boolean passedOverall = passedCie && passedSee && total >= p.minTotalPass;

    int gp = gradePointFor(total, passedOverall, s.schemeId());
    String letter = letterGradeFor(gp, s.schemeId());
    String status =
        passedOverall
            ? "PASS"
            : !passedCie ? "FAIL_CIE" : !passedSee ? "FAIL_SEE" : "FAIL_TOTAL";

    return new SubjectResult(
        s,
        finalCie,
        scaledSee,
        total,
        letter,
        gp,
        s.credits() * gp,
        passedOverall,
        false,
        hasCie,
        hasSee,
        status,
        null);
  }

  public static SemesterSummary calculateSemester(
      List<VtuSubject> subjects, Map<String, MarkInput> marksMap, Double targetSgpa) {
    List<SubjectResult> results = new ArrayList<>();
    int applicableCredits = 0;
    int earnedCredits = 0;
    int weightedPoints = 0;
    int enteredCount = 0;
    int pendingCount = 0;
    int failedCount = 0;

    for (VtuSubject s : subjects) {
      SubjectResult res = calculateSubject(s, marksMap.get(s.id()));
      Integer requiredSee = null;
      if (targetSgpa != null && s.pattern().seeRawMax > 0 && s.credits() > 0 && (!s.isOptionalAdditional() || !res.pending())) {
        requiredSee = minimumRawSeeForTargetGp(s, res.finalCie(), targetSgpa);
      }
      results.add(
          new SubjectResult(
              res.subject(),
              res.finalCie(),
              res.scaledSee(),
              res.finalTotal(),
              res.letterGrade(),
              res.gradePoint(),
              res.creditPoints(),
              res.passedOverall(),
              res.pending(),
              res.hasCieInput(),
              res.hasSeeInput(),
              res.statusText(),
              requiredSee));

      if (s.isOptionalAdditional() && res.pending()) {
        continue;
      }
      if (res.pending()) {
        pendingCount++;
        if (s.credits() > 0) applicableCredits += s.credits();
        continue;
      }

      enteredCount++;
      if (s.credits() > 0) {
        applicableCredits += s.credits();
        weightedPoints += res.creditPoints();
        if (res.passedOverall()) {
          earnedCredits += s.credits();
        } else {
          failedCount++;
        }
      } else if (!res.passedOverall()) {
        failedCount++;
      }
    }

    boolean hasAnyMarks = enteredCount > 0;
    boolean passedAll = hasAnyMarks && failedCount == 0 && pendingCount == 0;
    double sgpa =
        applicableCredits > 0
            ? Math.round(((double) weightedPoints / applicableCredits) * 100.0) / 100.0
            : 0.0;
    double pct = sgpa > 0 ? Math.max(0.0, Math.round((sgpa - 0.75) * 100.0) / 10.0) : 0.0;

    String targetMsg = null;
    if (targetSgpa != null && applicableCredits > 0) {
      int maxPossiblePts = 0;
      for (SubjectResult r : results) {
        if (r.subject().credits() == 0) continue;
        if (r.subject().isOptionalAdditional() && r.pending()) continue;
        int maxTotal = r.finalCie() + r.subject().pattern().seeMax;
        boolean canPass = r.finalCie() >= r.subject().pattern().minCiePass && maxTotal >= 40;
        maxPossiblePts += r.subject().credits() * gradePointFor(maxTotal, canPass, r.subject().schemeId());
      }
      double maxSgpa = Math.round(((double) maxPossiblePts / applicableCredits) * 100.0) / 100.0;
      targetMsg =
          targetSgpa <= maxSgpa
              ? String.format(
                  "Target %.2f SGPA is achievable (max possible with current CIE: %.2f).",
                  targetSgpa, maxSgpa)
              : String.format(
                  "Target %.2f SGPA is impossible with current CIE (max possible: %.2f).",
                  targetSgpa, maxSgpa);
    }

    return new SemesterSummary(
        results, sgpa, applicableCredits, earnedCredits, weightedPoints, passedAll,
        hasAnyMarks, enteredCount, pendingCount, failedCount, pct, targetMsg);
  }

  private static Integer minimumRawSeeForTargetGp(VtuSubject s, int finalCie, double targetSgpa) {
    AssessmentPattern p = s.pattern();
    if (finalCie < p.minCiePass) return null;
    int desiredGp = (int) Math.min(10, Math.max(4, Math.ceil(targetSgpa)));
    for (int rawSee = p.minSeeRawPass; rawSee <= p.seeRawMax; rawSee++) {
      int total = finalCie + scaleSee(s, rawSee);
      if (total >= p.minTotalPass && gradePointFor(total, true, s.schemeId()) >= desiredGp) {
        return rawSee;
      }
    }
    return null;
  }

  private static double clamp(double v, double min, double max) {
    if (Double.isNaN(v)) return min;
    return Math.max(min, Math.min(max, v));
  }
}
