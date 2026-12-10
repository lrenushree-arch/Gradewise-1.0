package com.gradewise;

import com.gradewise.service.VtuCalculationService;
import com.gradewise.service.VtuCalculationService.*;
import org.junit.jupiter.api.Test;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class VtuCalculationServiceTest {

    private final VtuCalculationService service = new VtuCalculationService();

    @Test
    void testStandardTheoryCieAndSeeScaling() {
        var spec = new SubjectSpec("BCS301", "Mathematics for CS", 4,
            AssessmentPattern.THEORY_50_50_STANDARD, 50, 50, 100, 20, 35, 40);
        var marks = new SubjectMarks(40, 44, 23, 0, 80);
        var res = service.evaluateSubject(spec, marks);

        assertEquals(44, res.finalCie());
        assertEquals(40, res.scaledSee());
        assertEquals(84, res.finalTotal());
        assertEquals("A+", res.letterGrade());
        assertEquals(9, res.gradePoint());
        assertTrue(res.passed());
    }

    @Test
    void testSgpaAndCgpaWeightedComputation() {
        var s1 = new SubjectSpec("BCS301", "Math", 4, AssessmentPattern.THEORY_50_50_STANDARD, 50, 50, 100, 20, 35, 40);
        var s2 = new SubjectSpec("BCSL305", "DS Lab", 1, AssessmentPattern.LAB_50_50, 50, 50, 100, 20, 35, 40);
        var r1 = service.evaluateSubject(s1, new SubjectMarks(45, 45, 25, 0, 90)); // 48+45=93 -> O (10)
        var r2 = service.evaluateSubject(s2, new SubjectMarks(0, 0, 0, 40, 80));  // 40+40=80 -> A+ (9)

        var sem3 = service.evaluateSemester(List.of(r1, r2));
        assertEquals(9.80, sem3.sgpa());
        assertEquals(5, sem3.totalCredits());
        assertEquals(49, sem3.totalWeightedPoints());
    }
}
