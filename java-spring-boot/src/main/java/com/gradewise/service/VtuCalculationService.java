package com.gradewise.service;

import org.springframework.stereotype.Service;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

@Service
public class VtuCalculationService {

    public enum AssessmentPattern {
        THEORY_50_50_STANDARD,
        THEORY_50_50_MCQ,
        LAB_50_50,
        PROJECT_50_50,
        CIE_ONLY_100,
        NCMC_ZERO_CREDIT,
        THEORY_40_60_2018
    }

    public record SubjectSpec(
        String code,
        String name,
        int credits,
        AssessmentPattern pattern,
        int cieMax,
        int seeMax,
        int seeRawMax,
        int minCiePass,
        int minSeeRawPass,
        int minTotalPass
    ) {}

    public record SubjectMarks(
        double cie1,
        double cie2,
        double assignment,
        double directCie,
        double seeRaw
    ) {}

    public record SubjectResult(
        SubjectSpec subject,
        int finalCie,
        int scaledSee,
        int finalTotal,
        String letterGrade,
        int gradePoint,
        int creditPoints,
        boolean passed
    ) {}

    public record SemesterSgpaResult(
        double sgpa,
        int totalCredits,
        int totalWeightedPoints,
        boolean passedAll,
        List<SubjectResult> subjects
    ) {}

    public int calculateFinalCie(SubjectSpec spec, SubjectMarks marks) {
        return switch (spec.pattern()) {
            case THEORY_50_50_STANDARD, THEORY_50_50_MCQ -> {
                double avg = (clamp(marks.cie1(), 0, 50) + clamp(marks.cie2(), 0, 50)) / 2.0;
                double scaled = (avg / 50.0) * 25.0;
                yield (int) Math.min(spec.cieMax(), Math.round(scaled + clamp(marks.assignment(), 0, 25)));
            }
            case THEORY_40_60_2018 -> {
                double avg = (clamp(marks.cie1(), 0, 30) + clamp(marks.cie2(), 0, 30)) / 2.0;
                yield (int) Math.min(spec.cieMax(), Math.round(avg + clamp(marks.assignment(), 0, 10)));
            }
            default -> (int) Math.min(spec.cieMax(), Math.round(clamp(marks.directCie(), 0, spec.cieMax())));
        };
    }

    public int calculateScaledSee(SubjectSpec spec, double seeRaw) {
        if (spec.seeRawMax() <= 0) return 0;
        double clamped = clamp(seeRaw, 0, spec.seeRawMax());
        if (spec.seeRawMax() == spec.seeMax()) {
            return (int) Math.round(clamped);
        }
        return (int) Math.round((clamped / spec.seeRawMax()) * spec.seeMax());
    }

    public int gradePointForTotal(int total, boolean passed) {
        if (!passed) return 0;
        if (total >= 90) return 10;
        if (total >= 80) return 9;
        if (total >= 70) return 8;
        if (total >= 60) return 7;
        if (total >= 55) return 6;
        if (total >= 50) return 5;
        if (total >= 40) return 4;
        return 0;
    }

    public String letterGradeForTotal(int total, boolean passed, boolean isNcmc) {
        if (isNcmc) return passed ? "PP" : "NP";
        if (!passed) return "F";
        if (total >= 90) return "O";
        if (total >= 80) return "A+";
        if (total >= 70) return "A";
        if (total >= 60) return "B+";
        if (total >= 55) return "B";
        if (total >= 50) return "C";
        if (total >= 40) return "P";
        return "F";
    }

    public SubjectResult evaluateSubject(SubjectSpec spec, SubjectMarks marks) {
        int finalCie = calculateFinalCie(spec, marks);
        int scaledSee = calculateScaledSee(spec, marks.seeRaw());
        int total = Math.min(spec.cieMax() + spec.seeMax(), finalCie + scaledSee);
        boolean passedCie = finalCie >= spec.minCiePass();
        boolean passedSee = spec.seeRawMax() == 0 || clamp(marks.seeRaw(), 0, spec.seeRawMax()) >= spec.minSeeRawPass();
        boolean passed = passedCie && passedSee && total >= spec.minTotalPass();
        boolean isNcmc = spec.pattern() == AssessmentPattern.NCMC_ZERO_CREDIT || spec.credits() == 0;
        int gp = isNcmc ? 0 : gradePointForTotal(total, passed);
        String grade = letterGradeForTotal(total, passed, isNcmc);
        int creditPts = isNcmc ? 0 : spec.credits() * gp;
        return new SubjectResult(spec, finalCie, scaledSee, total, grade, gp, creditPts, passed);
    }

    public SemesterSgpaResult evaluateSemester(List<SubjectResult> results) {
        int totalCredits = 0;
        int weighted = 0;
        boolean passedAll = true;
        for (SubjectResult r : results) {
            if (r.subject().credits() > 0) {
                totalCredits += r.subject().credits();
                weighted += r.creditPoints();
            }
            if (!r.passed()) passedAll = false;
        }
        double sgpa = totalCredits == 0 ? 0.0 :
            BigDecimal.valueOf((double) weighted / totalCredits)
                .setScale(2, RoundingMode.HALF_UP)
                .doubleValue();
        return new SemesterSgpaResult(sgpa, totalCredits, weighted, passedAll, results);
    }

    public double calculateCumulativeCgpa(List<SemesterSgpaResult> semesters) {
        int credits = 0;
        int points = 0;
        for (SemesterSgpaResult s : semesters) {
            credits += s.totalCredits();
            points += s.totalWeightedPoints();
        }
        if (credits == 0) return 0.0;
        return BigDecimal.valueOf((double) points / credits)
            .setScale(2, RoundingMode.HALF_UP)
            .doubleValue();
    }

    private double clamp(double v, double min, double max) {
        return Math.max(min, Math.min(max, v));
    }
}
