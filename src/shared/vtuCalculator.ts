import type {
  CgpaSummary,
  GradeBoundary,
  SavedSemesterRecord,
  SchemeId,
  SemesterCalculationSummary,
  SubjectCalculationResult,
  SubjectMarkInput,
  TargetSgpaPredictionResult,
  TargetSubjectPlan,
  VtuSubject,
} from './types.ts';
import { VTU_SCHEMES } from './vtuSchemes.ts';

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function getGradeForScore(
  schemeId: SchemeId,
  finalTotal: number,
  passedAllComponents: boolean,
  isZeroCreditNcmc: boolean
): GradeBoundary {
  if (isZeroCreditNcmc) {
    return passedAllComponents
      ? { grade: 'PP', label: 'Pass (Non-Credit)', minTotal: 40, maxTotal: 100, gradePoint: 0, passing: true }
      : { grade: 'NP', label: 'Not Pass (Non-Credit)', minTotal: 0, maxTotal: 39, gradePoint: 0, passing: false };
  }
  const scale = VTU_SCHEMES[schemeId].gradeScale;
  if (!passedAllComponents) {
    return scale[scale.length - 1]; // F
  }
  const rounded = Math.round(finalTotal);
  for (const boundary of scale) {
    if (rounded >= boundary.minTotal && rounded <= boundary.maxTotal) {
      return boundary;
    }
  }
  return scale[scale.length - 1];
}

function isEnteredNumber(val: number | null | undefined): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

export function validateMarksMap(
  subjects: VtuSubject[],
  marksMap: Record<string, SubjectMarkInput>
): string[] {
  const errors: string[] = [];
  for (const s of subjects) {
    const m = marksMap[s.id];
    if (!m) continue;
    const usesSplitCie =
      s.ciePattern === 'THEORY_50_50_STANDARD' ||
      s.ciePattern === 'THEORY_50_50_MCQ' ||
      s.ciePattern === 'THEORY_40_60_2018';

    if (usesSplitCie) {
      if (m.cie1 !== undefined && m.cie1 !== null) {
        if (!Number.isFinite(m.cie1) || m.cie1 < 0 || m.cie1 > s.cie1Max) {
          errors.push(`${s.subjectCode} CIE 1 must be between 0 and ${s.cie1Max}.`);
        }
      }
      if (m.cie2 !== undefined && m.cie2 !== null) {
        if (!Number.isFinite(m.cie2) || m.cie2 < 0 || m.cie2 > s.cie2Max) {
          errors.push(`${s.subjectCode} CIE 2 must be between 0 and ${s.cie2Max}.`);
        }
      }
      if (m.assignment !== undefined && m.assignment !== null) {
        if (!Number.isFinite(m.assignment) || m.assignment < 0 || m.assignment > s.assignmentMax) {
          errors.push(`${s.subjectCode} Assignment must be between 0 and ${s.assignmentMax}.`);
        }
      }
    } else if (m.directCie !== undefined && m.directCie !== null) {
      if (!Number.isFinite(m.directCie) || m.directCie < 0 || m.directCie > s.cieMax) {
        errors.push(`${s.subjectCode} Direct CIE must be between 0 and ${s.cieMax}.`);
      }
    }

    if (s.seeRawMax > 0 && !m.absentSee && m.seeRaw !== undefined && m.seeRaw !== null) {
      if (!Number.isFinite(m.seeRaw) || m.seeRaw < 0 || m.seeRaw > s.seeRawMax) {
        errors.push(`${s.subjectCode} SEE marks must be between 0 and ${s.seeRawMax}.`);
      }
    }
  }
  return errors;
}

export function calculateSubjectMarks(
  subject: VtuSubject,
  rawInput?: SubjectMarkInput
): SubjectCalculationResult {
  const input: SubjectMarkInput = rawInput ?? { subjectId: subject.id };
  const validationWarnings: string[] = [];
  const breakdownSteps: string[] = [];

  const usesSplitCie =
    subject.ciePattern === 'THEORY_50_50_STANDARD' ||
    subject.ciePattern === 'THEORY_50_50_MCQ' ||
    subject.ciePattern === 'THEORY_40_60_2018';

  const hasCieInput = usesSplitCie
    ? isEnteredNumber(input.cie1) ||
      isEnteredNumber(input.cie2) ||
      isEnteredNumber(input.assignment)
    : isEnteredNumber(input.directCie);

  const cieComplete = usesSplitCie
    ? isEnteredNumber(input.cie1) &&
      isEnteredNumber(input.cie2) &&
      isEnteredNumber(input.assignment)
    : isEnteredNumber(input.directCie);

  const absentSee = Boolean(input.absentSee);
  const hasSeeInput =
    subject.seeRawMax === 0 ? hasCieInput : absentSee || isEnteredNumber(input.seeRaw);

  const hasAnyInput =
    hasCieInput || absentSee || (subject.seeRawMax > 0 && isEnteredNumber(input.seeRaw));

  if (!hasAnyInput) {
    return {
      subject,
      input,
      cieAverage: null,
      scaledCie: null,
      finalCie: 0,
      scaledSee: 0,
      finalTotal: 0,
      letterGrade: '—',
      gradePoint: 0,
      creditPoints: 0,
      passedCie: false,
      passedSee: false,
      passedOverall: false,
      status: 'PENDING',
      breakdownSteps: [
        'Awaiting marks entry. Leave optional courses empty or enter CIE / External Exam (SEE) marks to calculate.',
      ],
      validationWarnings,
    };
  }

  let cieAverage: number | null = null;
  let scaledCie: number | null = null;
  let finalCie = 0;

  if (
    subject.ciePattern === 'THEORY_50_50_STANDARD' ||
    subject.ciePattern === 'THEORY_50_50_MCQ'
  ) {
    const rawCie1 = input.cie1 ?? 0;
    const rawCie2 = input.cie2 ?? 0;
    const rawAssign = input.assignment ?? 0;

    if (rawCie1 < 0 || rawCie1 > subject.cie1Max) {
      validationWarnings.push(`CIE 1 clamped to [0, ${subject.cie1Max}]`);
    }
    if (rawCie2 < 0 || rawCie2 > subject.cie2Max) {
      validationWarnings.push(`CIE 2 clamped to [0, ${subject.cie2Max}]`);
    }
    if (rawAssign < 0 || rawAssign > subject.assignmentMax) {
      validationWarnings.push(`Assignment clamped to [0, ${subject.assignmentMax}]`);
    }

    const c1 = clamp(rawCie1, 0, subject.cie1Max);
    const c2 = clamp(rawCie2, 0, subject.cie2Max);
    const assign = clamp(rawAssign, 0, subject.assignmentMax);

    cieAverage = round2((c1 + c2) / 2);
    scaledCie = round2((cieAverage / subject.cie1Max) * 25);
    finalCie = Math.round(scaledCie + assign);
    finalCie = clamp(finalCie, 0, subject.cieMax);

    breakdownSteps.push(
      `CIE Average = (${c1} + ${c2}) / 2 = ${cieAverage} / ${subject.cie1Max}`,
      `Scaled CIE = (${cieAverage} / ${subject.cie1Max}) × 25 = ${scaledCie} / 25`,
      `Final CIE = ${scaledCie} + ${assign} (Assignment) = ${finalCie} / ${subject.cieMax}`
    );
  } else if (subject.ciePattern === 'THEORY_40_60_2018') {
    const rawCie1 = input.cie1 ?? 0;
    const rawCie2 = input.cie2 ?? 0;
    const rawAssign = input.assignment ?? 0;

    if (rawCie1 < 0 || rawCie1 > subject.cie1Max) {
      validationWarnings.push(`CIE 1 clamped to [0, ${subject.cie1Max}]`);
    }
    if (rawCie2 < 0 || rawCie2 > subject.cie2Max) {
      validationWarnings.push(`CIE 2 clamped to [0, ${subject.cie2Max}]`);
    }
    if (rawAssign < 0 || rawAssign > subject.assignmentMax) {
      validationWarnings.push(`Assignment clamped to [0, ${subject.assignmentMax}]`);
    }

    const c1 = clamp(rawCie1, 0, subject.cie1Max);
    const c2 = clamp(rawCie2, 0, subject.cie2Max);
    const assign = clamp(rawAssign, 0, subject.assignmentMax);

    cieAverage = round2((c1 + c2) / 2);
    scaledCie = cieAverage;
    finalCie = clamp(Math.round(scaledCie + assign), 0, subject.cieMax);

    breakdownSteps.push(
      `CIE Average = (${c1} + ${c2}) / 2 = ${cieAverage} / ${subject.cie1Max}`,
      `Final CIE = ${cieAverage} + ${assign} (Assignment) = ${finalCie} / ${subject.cieMax}`
    );
  } else {
    // LAB_50_50, SKILL_LAB_50_50, PROJECT_50_50, CIE_ONLY_100, NCMC_ZERO_CREDIT, LAB_40_60_2018
    const rawDirect = input.directCie ?? 0;
    if (rawDirect < 0 || rawDirect > subject.cieMax) {
      validationWarnings.push(`CIE clamped to [0, ${subject.cieMax}]`);
    }
    finalCie = clamp(Math.round(rawDirect), 0, subject.cieMax);
    breakdownSteps.push(`Direct CIE Evaluation = ${finalCie} / ${subject.cieMax}`);
  }

  let scaledSee = 0;
  let seeRawClamped = 0;

  if (subject.seeRawMax > 0) {
    if (!hasSeeInput) {
      breakdownSteps.push(`Awaiting External Exam / SEE marks (out of ${subject.seeRawMax})`);
    } else {
      const rawSee = absentSee ? 0 : (input.seeRaw ?? 0);
      if (!absentSee && (rawSee < 0 || rawSee > subject.seeRawMax)) {
        validationWarnings.push(`SEE raw marks clamped to [0, ${subject.seeRawMax}]`);
      }
      seeRawClamped = clamp(rawSee, 0, subject.seeRawMax);
      if (subject.seeRawMax === subject.seeMax) {
        scaledSee = Math.round(seeRawClamped);
        breakdownSteps.push(
          absentSee
            ? `SEE Marked Absent = 0 / ${subject.seeMax}`
            : `SEE Marks (1:1 Direct) = ${scaledSee} / ${subject.seeMax}`
        );
      } else {
        const exactScaled = (seeRawClamped / subject.seeRawMax) * subject.seeMax;
        scaledSee = Math.round(exactScaled);
        breakdownSteps.push(
          absentSee
            ? `SEE Marked Absent = 0 / ${subject.seeMax}`
            : `Scaled SEE = (${seeRawClamped} / ${subject.seeRawMax}) × ${subject.seeMax} = ${scaledSee} / ${subject.seeMax}`
        );
      }
    }
  } else {
    breakdownSteps.push('No Semester End Exam (100% Continuous Internal Evaluation)');
  }

  const finalTotal = clamp(finalCie + scaledSee, 0, subject.cieMax + subject.seeMax);
  if (hasSeeInput) {
    breakdownSteps.push(
      `Final Total = ${finalCie} (CIE) + ${scaledSee} (SEE) = ${finalTotal} / ${subject.cieMax + subject.seeMax}`
    );
  }

  const passedCie = finalCie >= subject.minCiePass;
  const passedSee =
    subject.seeRawMax === 0
      ? true
      : hasSeeInput && !absentSee && seeRawClamped >= subject.minSeeRawPass;

  // Defer failing judgement while user is still entering CIE or before SEE is entered
  const waitingForCie = !hasCieInput && subject.seeRawMax > 0 && hasSeeInput;
  const waitingForPartialCie = hasCieInput && !cieComplete && !hasSeeInput;
  const waitingForSee = hasCieInput && cieComplete && passedCie && subject.seeRawMax > 0 && !hasSeeInput;

  if (waitingForCie || waitingForPartialCie || waitingForSee) {
    return {
      subject,
      input,
      cieAverage,
      scaledCie,
      finalCie,
      scaledSee,
      finalTotal,
      letterGrade: '—',
      gradePoint: 0,
      creditPoints: 0,
      passedCie: hasCieInput ? passedCie : false,
      passedSee: hasSeeInput ? passedSee : false,
      passedOverall: false,
      status: 'PENDING',
      breakdownSteps,
      validationWarnings,
    };
  }

  const passedOverall = passedCie && passedSee && finalTotal >= subject.minTotalPass;

  const isZeroCreditNcmc =
    subject.ciePattern === 'NCMC_ZERO_CREDIT' || subject.credits === 0;

  const gradeInfo = getGradeForScore(
    subject.schemeId,
    finalTotal,
    passedOverall,
    isZeroCreditNcmc
  );

  let status: SubjectCalculationResult['status'] = 'PASS';
  if (isZeroCreditNcmc) {
    status = passedOverall ? 'PP' : 'NP';
  } else if (!passedCie) {
    status = 'FAIL_CIE';
  } else if (!passedSee) {
    status = 'FAIL_SEE';
  } else if (!passedOverall) {
    status = 'FAIL_TOTAL';
  }

  const creditPoints = isZeroCreditNcmc ? 0 : subject.credits * gradeInfo.gradePoint;

  if (!passedCie) {
    breakdownSteps.push(
      `CIE requirement not met: ${finalCie} < ${subject.minCiePass} minimum.`
    );
  } else if (!passedSee) {
    breakdownSteps.push(
      `SEE requirement not met: ${seeRawClamped}/${subject.seeRawMax} < ${subject.minSeeRawPass} minimum.`
    );
  } else if (!passedOverall) {
    breakdownSteps.push(
      `Aggregate requirement not met: ${finalTotal} < ${subject.minTotalPass} minimum.`
    );
  } else if (!isZeroCreditNcmc) {
    breakdownSteps.push(
      `Grade ${gradeInfo.grade} (${gradeInfo.gradePoint} GP) × ${subject.credits} Credits = ${creditPoints} Credit Points`
    );
  }

  return {
    subject,
    input,
    cieAverage,
    scaledCie,
    finalCie,
    scaledSee,
    finalTotal,
    letterGrade: gradeInfo.grade,
    gradePoint: gradeInfo.gradePoint,
    creditPoints,
    passedCie,
    passedSee,
    passedOverall,
    status,
    breakdownSteps,
    validationWarnings,
  };
}

export function calculateSemesterSgpa(
  subjects: VtuSubject[],
  marksMap: Record<string, SubjectMarkInput>
): SemesterCalculationSummary {
  const results = subjects.map((subj) => calculateSubjectMarks(subj, marksMap[subj.id]));

  let totalApplicableCredits = 0;
  let totalEarnedCredits = 0;
  let totalWeightedPoints = 0;
  let totalMarksObtained = 0;
  let totalMaxMarks = 0;
  let failedCount = 0;
  let enteredCount = 0;
  let pendingCount = 0;

  for (const res of results) {
    // Untouched optional Additional Skill Labs remain excluded until the student enters marks
    if (res.subject.isOptionalAdditional && res.status === 'PENDING') {
      continue;
    }

    const maxForSubj = res.subject.cieMax + res.subject.seeMax;
    totalMaxMarks += maxForSubj;

    if (res.status === 'PENDING') {
      pendingCount += 1;
      if (res.subject.credits > 0) {
        totalApplicableCredits += res.subject.credits;
      }
      continue;
    }

    enteredCount += 1;
    totalMarksObtained += res.finalTotal;

    if (res.subject.credits > 0) {
      totalApplicableCredits += res.subject.credits;
      totalWeightedPoints += res.creditPoints;
      if (res.passedOverall) {
        totalEarnedCredits += res.subject.credits;
      } else {
        failedCount += 1;
      }
    } else if (!res.passedOverall) {
      failedCount += 1;
    }
  }

  const sgpa =
    totalApplicableCredits > 0 ? round2(totalWeightedPoints / totalApplicableCredits) : 0;
  const percentageEquivalent = sgpa > 0 ? round2(Math.max(0, (sgpa - 0.75) * 10)) : 0;
  const hasAnyMarks = enteredCount > 0;

  const first = subjects[0];
  return {
    schemeId: first?.schemeId ?? 'VTU_2022',
    branchCode: first?.branchCode ?? 'CSE',
    semester: first?.semester ?? 1,
    subjects: results,
    sgpa,
    totalApplicableCredits,
    totalEarnedCredits,
    totalWeightedPoints,
    totalMarksObtained,
    totalMaxMarks,
    percentageEquivalent,
    passedAll: hasAnyMarks && failedCount === 0 && pendingCount === 0,
    failedCount,
    hasAnyMarks,
    enteredCount,
    pendingCount,
  };
}

export function calculateCumulativeCgpa(records: SavedSemesterRecord[]): CgpaSummary {
  // Deduplicate by (schemeId, branchCode, semester) keeping the most recently updated record
  const uniqueMap = new Map<string, SavedSemesterRecord>();
  const sorted = [...records].sort(
    (a, b) => new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()
  );
  for (const rec of sorted) {
    const key = `${rec.schemeId}:${rec.branchCode}:${rec.semester}`;
    uniqueMap.set(key, rec);
  }

  const uniqueRecords = Array.from(uniqueMap.values()).sort((a, b) => a.semester - b.semester);
  let totalCredits = 0;
  let totalWeightedPoints = 0;

  for (const rec of uniqueRecords) {
    totalCredits += rec.totalCredits;
    totalWeightedPoints += rec.totalWeightedPoints;
  }

  const cgpa = totalCredits > 0 ? round2(totalWeightedPoints / totalCredits) : 0;
  const percentage = cgpa > 0 ? round2(Math.max(0, (cgpa - 0.75) * 10)) : 0;

  let classification = 'Not Yet Computed';
  if (totalCredits > 0) {
    if (cgpa >= 7.75) classification = 'First Class with Distinction (FCD)';
    else if (cgpa >= 6.75) classification = 'First Class (FC)';
    else if (cgpa >= 5.0) classification = 'Second Class (SC)';
    else if (cgpa >= 4.0) classification = 'Pass Class';
    else classification = 'Needs Improvement';
  }

  return {
    cgpa,
    percentage,
    classification,
    totalCredits,
    totalWeightedPoints,
    semestersCount: uniqueRecords.length,
    semesters: uniqueRecords,
  };
}

/**
 * Exact minimum Raw SEE marks needed to achieve a target final total (and SEE passing minimum).
 * Accounts for Math.round((raw / rawMax) * seeMax) scaling accurately.
 */
function minRawSeeForTargetTotal(
  subject: VtuSubject,
  finalCie: number,
  targetTotal: number
): number | null {
  if (finalCie < subject.minCiePass) return null;
  if (subject.seeRawMax === 0) {
    return finalCie >= Math.max(subject.minTotalPass, targetTotal) ? 0 : null;
  }

  const requiredTotal = Math.max(subject.minTotalPass, targetTotal);
  for (let raw = subject.minSeeRawPass; raw <= subject.seeRawMax; raw++) {
    const scaledSee =
      subject.seeRawMax === subject.seeMax
        ? raw
        : Math.round((raw / subject.seeRawMax) * subject.seeMax);
    if (finalCie + scaledSee >= requiredTotal) {
      return raw;
    }
  }
  return null;
}

interface AchievableOption {
  gp: number;
  grade: string;
  requiredSeeRaw: number;
  requiredScaledSee: number;
  projectedTotal: number;
  effortCost: number; // normalized effort 0..1000
}

function getAchievableOptions(
  subject: VtuSubject,
  finalCie: number,
  lockedSeeRaw: number | null
): AchievableOption[] {
  const scale = VTU_SCHEMES[subject.schemeId].gradeScale;
  const passingGrades = scale.filter((g) => g.passing).sort((a, b) => a.gradePoint - b.gradePoint);

  if (lockedSeeRaw !== null && subject.seeRawMax > 0) {
    const calc = calculateSubjectMarks(subject, {
      subjectId: subject.id,
      directCie: finalCie,
      seeRaw: lockedSeeRaw,
    });
    // Use exact finalCie override by checking passing criteria directly
    const scaled =
      subject.seeRawMax === subject.seeMax
        ? Math.round(lockedSeeRaw)
        : Math.round((lockedSeeRaw / subject.seeRawMax) * subject.seeMax);
    const total = finalCie + scaled;
    const passed =
      finalCie >= subject.minCiePass &&
      lockedSeeRaw >= subject.minSeeRawPass &&
      total >= subject.minTotalPass;
    const g = getGradeForScore(subject.schemeId, total, passed, false);
    return [
      {
        gp: g.gradePoint,
        grade: g.grade,
        requiredSeeRaw: lockedSeeRaw,
        requiredScaledSee: scaled,
        projectedTotal: total,
        effortCost: 0,
      },
    ];
  }

  if (finalCie < subject.minCiePass) {
    return [
      {
        gp: 0,
        grade: 'F',
        requiredSeeRaw: 0,
        requiredScaledSee: 0,
        projectedTotal: finalCie,
        effortCost: 0,
      },
    ];
  }

  const options: AchievableOption[] = [];
  for (const g of passingGrades) {
    const reqRaw = minRawSeeForTargetTotal(subject, finalCie, g.minTotal);
    if (reqRaw !== null) {
      const scaled =
        subject.seeRawMax === 0
          ? 0
          : subject.seeRawMax === subject.seeMax
            ? reqRaw
            : Math.round((reqRaw / subject.seeRawMax) * subject.seeMax);
      const ratio = subject.seeRawMax > 0 ? reqRaw / subject.seeRawMax : 0;
      options.push({
        gp: g.gradePoint,
        grade: g.grade,
        requiredSeeRaw: reqRaw,
        requiredScaledSee: scaled,
        projectedTotal: finalCie + scaled,
        // Quadratic effort penalty gently balances marks across subjects rather than maxing one to 98 & leaving another at 35
        effortCost: Math.round(ratio * 100 + ratio * ratio * 150),
      });
    }
  }

  if (options.length === 0) {
    return [
      {
        gp: 0,
        grade: 'F',
        requiredSeeRaw: 0,
        requiredScaledSee: 0,
        projectedTotal: finalCie,
        effortCost: 0,
      },
    ];
  }
  return options;
}

export function predictTargetSgpa(
  subjects: VtuSubject[],
  marksMap: Record<string, SubjectMarkInput>,
  targetSgpaRaw: number,
  lockEnteredSee: boolean = true
): TargetSgpaPredictionResult {
  const targetSgpa = clamp(round2(targetSgpaRaw), 0, 10);
  const creditSubjects = subjects.filter((s) => {
    if (s.credits <= 0) return false;
    if (!s.isOptionalAdditional) return true;
    return calculateSubjectMarks(s, marksMap[s.id]).status !== 'PENDING';
  });
  const totalCredits = creditSubjects.reduce((acc, s) => acc + s.credits, 0);

  const currentSummary = calculateSemesterSgpa(subjects, marksMap);

  if (totalCredits === 0) {
    return {
      targetSgpa,
      isAchievable: false,
      isImpossible: true,
      currentProjectedSgpa: 0,
      minAchievableSgpa: 0,
      maxAchievableSgpa: 0,
      predictedSgpa: 0,
      totalCredits: 0,
      requiredWeightedPoints: 0,
      predictedWeightedPoints: 0,
      summaryMessage: 'No credit-bearing subjects found for this semester.',
      subjectPlans: [],
    };
  }

  // Build achievable options per credit-bearing subject
  const subjMeta = creditSubjects.map((subject) => {
    const calc = calculateSubjectMarks(subject, marksMap[subject.id]);
    const hasEnteredSee =
      lockEnteredSee &&
      marksMap[subject.id]?.seeRaw !== undefined &&
      marksMap[subject.id]?.seeRaw !== null &&
      !marksMap[subject.id]?.absentSee;

    const lockedSee = hasEnteredSee ? clamp(marksMap[subject.id]!.seeRaw!, 0, subject.seeRawMax) : null;
    const options = getAchievableOptions(subject, calc.finalCie, lockedSee);
    return { subject, calc, lockedSee, options };
  });

  const maxWeightedPoints = subjMeta.reduce(
    (sum, item) => sum + item.subject.credits * item.options[item.options.length - 1].gp,
    0
  );
  const minWeightedPoints = subjMeta.reduce(
    (sum, item) => sum + item.subject.credits * item.options[0].gp,
    0
  );

  const maxAchievableSgpa = round2(maxWeightedPoints / totalCredits);
  const minAchievableSgpa = round2(minWeightedPoints / totalCredits);

  // Required weighted points so that round2(points / totalCredits) >= targetSgpa
  // Specifically, find smallest integer W where Math.round((W / totalCredits) * 100) / 100 >= targetSgpa
  let requiredWeightedPoints = Math.ceil(targetSgpa * totalCredits - 0.005 * totalCredits);
  for (let w = Math.max(0, requiredWeightedPoints - 2); w <= maxWeightedPoints; w++) {
    if (round2(w / totalCredits) >= targetSgpa) {
      requiredWeightedPoints = w;
      break;
    }
  }

  const isAchievable = targetSgpa <= maxAchievableSgpa;
  const effectiveGoalPoints = isAchievable ? requiredWeightedPoints : maxWeightedPoints;

  // Dynamic Programming over (index, weightedPoints) -> min effortCost & backpointer
  const n = subjMeta.length;
  const dpCost: number[][] = Array.from({ length: n + 1 }, () =>
    new Array(maxWeightedPoints + 1).fill(Number.POSITIVE_INFINITY)
  );
  const dpChoice: number[][] = Array.from({ length: n + 1 }, () =>
    new Array(maxWeightedPoints + 1).fill(-1)
  );

  dpCost[0][0] = 0;

  for (let i = 0; i < n; i++) {
    const credits = subjMeta[i].subject.credits;
    const opts = subjMeta[i].options;
    for (let w = 0; w <= maxWeightedPoints; w++) {
      if (!Number.isFinite(dpCost[i][w])) continue;
      for (let optIdx = 0; optIdx < opts.length; optIdx++) {
        const nextW = w + credits * opts[optIdx].gp;
        const nextCost = dpCost[i][w] + opts[optIdx].effortCost;
        if (nextW <= maxWeightedPoints && nextCost < dpCost[i + 1][nextW]) {
          dpCost[i + 1][nextW] = nextCost;
          dpChoice[i + 1][nextW] = optIdx;
        }
      }
    }
  }

  // Pick minimal cost state with w >= effectiveGoalPoints
  let bestW = -1;
  let bestCost = Number.POSITIVE_INFINITY;
  for (let w = effectiveGoalPoints; w <= maxWeightedPoints; w++) {
    if (dpCost[n][w] < bestCost) {
      bestCost = dpCost[n][w];
      bestW = w;
    }
  }
  if (bestW === -1) {
    bestW = maxWeightedPoints;
  }

  // Reconstruct chosen options
  const chosenOptionIdx = new Array(n).fill(0);
  let cursorW = bestW;
  for (let i = n; i >= 1; i--) {
    const optIdx = dpChoice[i][cursorW];
    const safeIdx = optIdx >= 0 ? optIdx : subjMeta[i - 1].options.length - 1;
    chosenOptionIdx[i - 1] = safeIdx;
    cursorW -= subjMeta[i - 1].subject.credits * subjMeta[i - 1].options[safeIdx].gp;
  }

  const predictedWeightedPoints = bestW;
  const predictedSgpa = round2(predictedWeightedPoints / totalCredits);

  const subjectPlans: TargetSubjectPlan[] = subjMeta.map((item, idx) => {
    const { subject, calc, lockedSee, options } = item;
    const chosen = options[chosenOptionIdx[idx]];
    const maxOpt = options[options.length - 1];
    const minPassOpt = options.find((o) => o.gp >= 4) ?? null;

    // Next grade above chosen (or current)
    const nextOpt =
      options.find((o) => o.gp > chosen.gp) ??
      (chosen.gp < maxOpt.gp ? maxOpt : null);

    let priorityScore = 0;
    let priorityTier: TargetSubjectPlan['priorityTier'] = 'LOW';
    let explanation = '';

    if (calc.finalCie < subject.minCiePass) {
      priorityScore = 100;
      priorityTier = 'CRITICAL';
      explanation = `CIE marks (${calc.finalCie}/${subject.cieMax}) are below the ${subject.minCiePass} minimum threshold. Improve CIE/re-registration first.`;
    } else if (lockedSee !== null) {
      priorityScore = 0;
      priorityTier = 'LOCKED';
      explanation = `SEE locked at ${lockedSee}/${subject.seeRawMax} (${chosen.grade}, ${chosen.gp} GP).`;
    } else if (subject.seeRawMax === 0) {
      priorityScore = 0;
      priorityTier = 'LOW';
      explanation = `100% CIE evaluated course (${calc.finalCie}/${subject.cieMax} -> ${chosen.grade}).`;
    } else {
      const sgpaWeight = (subject.credits / totalCredits) * 10;
      const roomToImprove = maxOpt.gp - chosen.gp;
      const nextJumpDelta = nextOpt
        ? Math.max(1, nextOpt.requiredSeeRaw - chosen.requiredSeeRaw)
        : 999;

      // Priority combines credit weight, required SEE effort, and next-grade efficiency
      const roi = nextOpt ? (subject.credits * (nextOpt.gp - chosen.gp) * 100) / nextJumpDelta : 0;
      priorityScore = round2(
        Math.min(100, sgpaWeight * 12 + (chosen.requiredSeeRaw / subject.seeRawMax) * 35 + roi * 2)
      );

      if (chosen.requiredSeeRaw >= 75 || (subject.credits >= 4 && chosen.gp >= 8)) {
        priorityTier = 'HIGH';
      } else if (subject.credits >= 3 && roomToImprove > 0) {
        priorityTier = 'MEDIUM';
      } else {
        priorityTier = 'LOW';
      }

      if (nextOpt) {
        const extraSee = nextOpt.requiredSeeRaw - chosen.requiredSeeRaw;
        const sgpaLift = round2((subject.credits * (nextOpt.gp - chosen.gp)) / totalCredits);
        explanation = `Carries ${subject.credits} credits. Need ${chosen.requiredSeeRaw}/${subject.seeRawMax} SEE for ${chosen.grade}; +${extraSee} more SEE marks reaches ${nextOpt.grade} (+${sgpaLift.toFixed(2)} SGPA).`;
      } else {
        explanation = `Carries ${subject.credits} credits. Targeting maximum achievable grade ${chosen.grade} (${chosen.gp} GP) with ${chosen.requiredSeeRaw}/${subject.seeRawMax} SEE.`;
      }
    }

    return {
      subject,
      currentFinalCie: calc.finalCie,
      currentSeeRaw: lockedSee,
      isSeeLocked: lockedSee !== null,
      minSeeToPass: minPassOpt ? minPassOpt.requiredSeeRaw : null,
      requiredSeeRaw: chosen.requiredSeeRaw,
      requiredScaledSee: chosen.requiredScaledSee,
      projectedTotal: chosen.projectedTotal,
      projectedGrade: chosen.grade,
      projectedGradePoint: chosen.gp,
      nextGradeLabel: nextOpt ? nextOpt.grade : null,
      nextGradeSeeRaw: nextOpt ? nextOpt.requiredSeeRaw : null,
      achievableMaxGrade: maxOpt.grade,
      achievableMaxGp: maxOpt.gp,
      priorityScore,
      priorityTier,
      explanation,
    };
  });

  // Sort copy for priority insight while returning subjectPlans in curriculum order or sorted?
  // Keep subjectPlans in curriculum order; UI can show both curriculum table and sorted priority list!
  let summaryMessage = '';
  if (isAchievable) {
    summaryMessage = `Target SGPA ${targetSgpa.toFixed(2)} is achievable (projected ${predictedSgpa.toFixed(2)} with ${predictedWeightedPoints}/${totalCredits * 10} credit points).`;
  } else {
    summaryMessage = `Target SGPA ${targetSgpa.toFixed(2)} is mathematically impossible with current CIE marks. Maximum achievable SGPA is ${maxAchievableSgpa.toFixed(2)} even with 100% in all remaining SEE exams.`;
  }

  return {
    targetSgpa,
    isAchievable,
    isImpossible: !isAchievable,
    currentProjectedSgpa: currentSummary.sgpa,
    minAchievableSgpa,
    maxAchievableSgpa,
    predictedSgpa,
    totalCredits,
    requiredWeightedPoints,
    predictedWeightedPoints,
    summaryMessage,
    subjectPlans,
  };
}
