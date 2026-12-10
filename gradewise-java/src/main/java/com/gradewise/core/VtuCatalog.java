package com.gradewise.core;

import com.gradewise.model.Models.*;
import java.util.ArrayList;
import java.util.List;

public final class VtuCatalog {
  private VtuCatalog() {}

  public static final String VTU_SOURCE_PAGE = "https://vtu.ac.in/en/b-e-scheme-syllabus/";
  public static final String VTU_2025_PHY_CYCLE_PDF = "https://vtu.ac.in/pdf/UG2024/phycyc.pdf";
  public static final String VTU_2025_CHEM_CYCLE_PDF = "https://vtu.ac.in/pdf/UG2024/chemcyc.pdf";
  public static final String VTU_SKILL_LAB_URL =
      "https://vtu.ac.in/en/university-approved-skill-labs-in-affiliated-colleges/";

  public static VtuSubject buildAdditionalSkillLabSubject(
      SchemeId scheme, BranchCode branch, int semester, int slot) {
    int safeSlot = Math.max(1, Math.min(5, slot));
    return new VtuSubject(
        "VTU_2025_SKILL_LAB_" + safeSlot,
        scheme,
        branch,
        semester,
        FirstYearCycle.ALL,
        "1BSKL0" + safeSlot,
        "Additional Skill Lab #" + safeSlot + " (30-Hr · External Exam)",
        "SEC",
        1,
        AssessmentPattern.SKILL_LAB_50_50,
        VTU_SKILL_LAB_URL);
  }

  private static void add(
      List<VtuSubject> out,
      SchemeId scheme,
      BranchCode branch,
      int sem,
      FirstYearCycle cycle,
      String code,
      String name,
      String category,
      int credits,
      AssessmentPattern pattern,
      String url) {
    String id = scheme.name() + "_" + branch.name() + "_S" + sem + "_" + cycle.name() + "_" + code;
    out.add(new VtuSubject(id, scheme, branch, sem, cycle, code, name, category, credits, pattern, url));
  }

  public static List<VtuSubject> buildVerifiedSubjects() {
    List<VtuSubject> list = new ArrayList<>();

    // =========================================================================
    // 1. VTU 2025 SCHEME — Sem 1 & Sem 2 (Physics & Chemistry Cycle, 20 Credits)
    // =========================================================================
    for (BranchCode b : BranchCode.values()) {
      boolean isCs = b == BranchCode.CSE || b == BranchCode.ISE || b == BranchCode.AIML || b == BranchCode.AIDS;
      for (int s : new int[] {1, 2}) {
        String mathCode = switch (b) {
          case CV -> "1BMATC" + s + "01";
          case ME -> "1BMATM" + s + "01";
          case ECE, EEE -> "1BMATE" + s + "01";
          default -> "1BMATS" + s + "01";
        };
        String physCode = switch (b) {
          case CV -> "1BPHYC" + s + "02";
          case ME -> "1BPHYM" + s + "02";
          case ECE -> "1BPHEC" + s + "02";
          case EEE -> "1BPHEE" + s + "02";
          default -> "1BPHYS" + s + "02";
        };
        String chemCode = switch (b) {
          case CV -> "1BCHEC" + s + "02";
          case ME -> "1BCHEM" + s + "02";
          case ECE, EEE -> "1BCHEE" + s + "02";
          default -> "1BCHES" + s + "02";
        };
        String cedCode = switch (b) {
          case CV -> "1BCEDC" + s + "03";
          case ME -> "1BCEDM" + s + "03";
          case EEE -> "1BCEDE" + s + "03";
          case ECE -> "1BCEDEC" + s + "03";
          default -> "1BCEDS" + s + "03";
        };

        // Physics Cycle (20 credits)
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.PHYSICS, mathCode,
            "Engineering Mathematics-" + s, "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, VTU_2025_PHY_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.PHYSICS, physCode,
            "Engineering Physics (IPCC)", "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, VTU_2025_PHY_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.PHYSICS, cedCode,
            "Computer-Aided Engineering Drawing", "ESC", 3, AssessmentPattern.THEORY_50_50_STANDARD, VTU_2025_PHY_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.PHYSICS, "1BESC" + s + "04A",
            "Engineering Science Course-I", "ESC", 3, AssessmentPattern.THEORY_50_50_STANDARD, VTU_2025_PHY_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.PHYSICS,
            isCs ? "1BPSC" + s + "05A" : "1BECE" + s + "05",
            isCs ? "Programming Specific Course" : "Core Engineering Fundamentals", "PCC", 3,
            AssessmentPattern.THEORY_50_50_STANDARD, VTU_2025_PHY_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.PHYSICS, "1BSKS" + s + "06",
            "Soft Skills", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, VTU_2025_PHY_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.PHYSICS,
            isCs ? "1BPSCL" + s + "07A" : "1BECEL" + s + "07",
            "Programming / Core Engineering Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, VTU_2025_PHY_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.PHYSICS, "1BIDTL" + s + "58",
            "Innovation and Design Thinking Lab", "AEC", 1, AssessmentPattern.LAB_50_50, VTU_2025_PHY_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.PHYSICS, "1BKSK" + s + "09",
            "Samskrutika / Balake Kannada", "HSMC", 1, AssessmentPattern.THEORY_50_50_MCQ, VTU_2025_PHY_CYCLE_PDF);

        // Chemistry Cycle (20 credits)
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.CHEMISTRY, mathCode,
            "Engineering Mathematics-" + s, "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, VTU_2025_CHEM_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.CHEMISTRY, chemCode,
            "Applied Chemistry (IPCC)", "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, VTU_2025_CHEM_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.CHEMISTRY, "1BAIA" + s + "03",
            "Introduction to AI and Applications", "ETC", 3, AssessmentPattern.THEORY_50_50_STANDARD, VTU_2025_CHEM_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.CHEMISTRY, "1BESC" + s + "04B",
            "Engineering Science Course-II", "ESC", 3, AssessmentPattern.THEORY_50_50_STANDARD, VTU_2025_CHEM_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.CHEMISTRY,
            isCs ? "1BPLC" + s + "05B" : "1BPLC" + s + "05E",
            isCs ? "Python Programming" : "Introduction to C Programming", "PLC", 4,
            AssessmentPattern.THEORY_50_50_STANDARD, VTU_2025_CHEM_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.CHEMISTRY, "1BENG" + s + "06",
            "Communication Skills", "AEC", 1, AssessmentPattern.THEORY_50_50_MCQ, VTU_2025_CHEM_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.CHEMISTRY, "1BICO" + s + "07",
            "Indian Constitution & Engineering Ethics", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, VTU_2025_CHEM_CYCLE_PDF);
        add(list, SchemeId.VTU_2025, b, s, FirstYearCycle.CHEMISTRY, "1BIDTL" + s + "58",
            "Innovation and Design Thinking Lab", "AEC", 1, AssessmentPattern.LAB_50_50, VTU_2025_CHEM_CYCLE_PDF);
      }
    }

    // =========================================================================
    // 2. VTU 2025 SCHEME — Sem 3 & Sem 4 Verified Branches
    // =========================================================================
    String csSem3Pdf = "https://vtu.ac.in/pdf/2025syll3to8/34cscommsyll.pdf";
    for (BranchCode b : new BranchCode[] {BranchCode.CSE, BranchCode.ISE, BranchCode.AIML, BranchCode.AIDS}) {
      String aec = (b == BranchCode.AIML || b == BranchCode.AIDS) ? "1BAIL307A" : "1BCSL307A";
      String aecName = (b == BranchCode.AIML || b == BranchCode.AIDS)
          ? "Exploratory Data Analysis (AEC Lab)" : "Project Management (with Git) (AEC Lab)";
      add(list, SchemeId.VTU_2025, b, 3, FirstYearCycle.ALL, "1BMATCS301", "Probability, Distributions and Statistics", "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, csSem3Pdf);
      add(list, SchemeId.VTU_2025, b, 3, FirstYearCycle.ALL, "1BCS302", "Object Oriented Programming with Java", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, csSem3Pdf);
      add(list, SchemeId.VTU_2025, b, 3, FirstYearCycle.ALL, "1BCS303", "Digital Design and Computer Organization", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, csSem3Pdf);
      add(list, SchemeId.VTU_2025, b, 3, FirstYearCycle.ALL, "1BCS304", "Operating Systems", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, csSem3Pdf);
      add(list, SchemeId.VTU_2025, b, 3, FirstYearCycle.ALL, "1BCS305", "Data Structures and Applications", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, csSem3Pdf);
      add(list, SchemeId.VTU_2025, b, 3, FirstYearCycle.ALL, "1BCSL306", "Data Structures Laboratory", "PCCL", 1, AssessmentPattern.LAB_50_50, csSem3Pdf);
      add(list, SchemeId.VTU_2025, b, 3, FirstYearCycle.ALL, aec, aecName, "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, csSem3Pdf);
      add(list, SchemeId.VTU_2025, b, 3, FirstYearCycle.ALL, "1BCP308", "Community Project (PBL)", "PROJ", 1, AssessmentPattern.PROJECT_50_50, csSem3Pdf);
      add(list, SchemeId.VTU_2025, b, 3, FirstYearCycle.ALL, "1BNSS309", "NSS / Physical Education / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, csSem3Pdf);
    }

    // CSE Sem 4
    String cse4Pdf = "https://vtu.ac.in/pdf/2025syll3to8/4csesyll.pdf";
    add(list, SchemeId.VTU_2025, BranchCode.CSE, 4, FirstYearCycle.ALL, "1BCS401", "Discrete Mathematics and Graph Theory", "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, cse4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CSE, 4, FirstYearCycle.ALL, "1BCS402", "Database Management Systems", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, cse4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CSE, 4, FirstYearCycle.ALL, "1BCS403", "Computer Networks", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, cse4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CSE, 4, FirstYearCycle.ALL, "1BCS404", "Design and Analysis of Algorithms", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, cse4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CSE, 4, FirstYearCycle.ALL, "1BCSL405", "Algorithms Laboratory", "PCCL", 1, AssessmentPattern.LAB_50_50, cse4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CSE, 4, FirstYearCycle.ALL, "1BCSL406A", "Front End Web Development (ReactJS)", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, cse4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CSE, 4, FirstYearCycle.ALL, "1BCS407", "Biology for Computer Engineers", "BSC", 2, AssessmentPattern.THEORY_50_50_STANDARD, cse4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CSE, 4, FirstYearCycle.ALL, "1BEP408", "Environmental Science Project", "PROJ", 1, AssessmentPattern.PROJECT_50_50, cse4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CSE, 4, FirstYearCycle.ALL, "1BNSK409", "NSS / Physical Education / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, cse4Pdf);

    // ISE Sem 4
    String ise4Pdf = "https://vtu.ac.in/pdf/2025syll3to8/4issyll.pdf";
    add(list, SchemeId.VTU_2025, BranchCode.ISE, 4, FirstYearCycle.ALL, "1BCS401", "Discrete Mathematics and Graph Theory", "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, ise4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.ISE, 4, FirstYearCycle.ALL, "1BCS402", "Database Management Systems", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, ise4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.ISE, 4, FirstYearCycle.ALL, "1BCS403", "Computer Networks", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, ise4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.ISE, 4, FirstYearCycle.ALL, "1BCS404", "Design and Analysis of Algorithms", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, ise4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.ISE, 4, FirstYearCycle.ALL, "1BCSL405", "Algorithms Laboratory", "PCCL", 1, AssessmentPattern.LAB_50_50, ise4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.ISE, 4, FirstYearCycle.ALL, "1BCAL406A", "R Programming / Mobile App Dev (AEC)", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, ise4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.ISE, 4, FirstYearCycle.ALL, "1BCS407", "Biology for Computer Engineers", "BSC", 2, AssessmentPattern.THEORY_50_50_STANDARD, ise4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.ISE, 4, FirstYearCycle.ALL, "1BEP408", "Environmental Science Project", "PROJ", 1, AssessmentPattern.PROJECT_50_50, ise4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.ISE, 4, FirstYearCycle.ALL, "1BNSK409", "NSS / Physical Education / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, ise4Pdf);

    // AIML & AIDS Sem 4
    for (BranchCode b : new BranchCode[] {BranchCode.AIML, BranchCode.AIDS}) {
      String pdf = b == BranchCode.AIML
          ? "https://vtu.ac.in/pdf/2025syll3to8/4aimlsyll.pdf"
          : "https://vtu.ac.in/pdf/2025syll3to8/4aidssyll.pdf";
      add(list, SchemeId.VTU_2025, b, 4, FirstYearCycle.ALL, "1BAI401", "Discrete Mathematics and Optimization Techniques", "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, pdf);
      add(list, SchemeId.VTU_2025, b, 4, FirstYearCycle.ALL, "1BAI402", "Design and Analysis of Algorithms", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, pdf);
      add(list, SchemeId.VTU_2025, b, 4, FirstYearCycle.ALL, "1BAI403", "Database Management Systems", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, pdf);
      add(list, SchemeId.VTU_2025, b, 4, FirstYearCycle.ALL, "1BAI404", "Machine Learning", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, pdf);
      add(list, SchemeId.VTU_2025, b, 4, FirstYearCycle.ALL, "1BAIL405", "Machine Learning Laboratory", "PCCL", 1, AssessmentPattern.LAB_50_50, pdf);
      add(list, SchemeId.VTU_2025, b, 4, FirstYearCycle.ALL, "1BCAL406A", "R Programming (AEC Lab)", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, pdf);
      add(list, SchemeId.VTU_2025, b, 4, FirstYearCycle.ALL, "1BCS407", "Biology for Computer Engineers", "BSC", 2, AssessmentPattern.THEORY_50_50_STANDARD, pdf);
      add(list, SchemeId.VTU_2025, b, 4, FirstYearCycle.ALL, "1BEP408", "Environmental Science Project", "PROJ", 1, AssessmentPattern.PROJECT_50_50, pdf);
      add(list, SchemeId.VTU_2025, b, 4, FirstYearCycle.ALL, "1BNSK409", "NSS / Physical Education / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, pdf);
    }

    // ECE Sem 3 & 4
    String ecPdf = "https://vtu.ac.in/pdf/2025syll3to8/3ecsyll.pdf";
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 3, FirstYearCycle.ALL, "1BMATEC301", "Transform Techniques and Optimization Theory", "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 3, FirstYearCycle.ALL, "1BEC302", "Digital System Design Using Verilog", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 3, FirstYearCycle.ALL, "1BEC303", "Network Analysis", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 3, FirstYearCycle.ALL, "1BEC304", "Analog Electronics and Linear ICs", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 3, FirstYearCycle.ALL, "1BEC305", "Python Programming", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 3, FirstYearCycle.ALL, "1BECL306", "Analog Electronics & Linear IC Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 3, FirstYearCycle.ALL, "1BECL307A", "Ability Enhancement Lab", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 3, FirstYearCycle.ALL, "1BCP308", "Community Project (PBL)", "PROJ", 1, AssessmentPattern.PROJECT_50_50, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 3, FirstYearCycle.ALL, "1BNSS309", "NSS / PE / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, ecPdf);

    add(list, SchemeId.VTU_2025, BranchCode.ECE, 4, FirstYearCycle.ALL, "1BMATEC401", "Mathematics for Machine Learning", "ASC", 3, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 4, FirstYearCycle.ALL, "1BEC402", "Applied Computer Organization & Microcontroller", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 4, FirstYearCycle.ALL, "1BEC403", "Control Systems", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 4, FirstYearCycle.ALL, "1BEC404", "Signals and Systems", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 4, FirstYearCycle.ALL, "1BECL405", "Signals & Analog Communications Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 4, FirstYearCycle.ALL, "1BECL406A", "Ability Enhancement Lab", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 4, FirstYearCycle.ALL, "1BEC407", "Biology for Electrical & Electronics Engg", "BSC", 2, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 4, FirstYearCycle.ALL, "1BEP408", "Environmental Science Project", "PROJ", 1, AssessmentPattern.PROJECT_50_50, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 4, FirstYearCycle.ALL, "1BEC409", "Analog Communication Systems", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, ecPdf);
    add(list, SchemeId.VTU_2025, BranchCode.ECE, 4, FirstYearCycle.ALL, "1BNSK409", "NSS / PE / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, ecPdf);

    // EEE Sem 3 & 4
    String eePdf = "https://vtu.ac.in/pdf/2025syll3to8/34eeeyll.pdf";
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 3, FirstYearCycle.ALL, "1BMATEE301", "Complex Analysis & Optimization", "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 3, FirstYearCycle.ALL, "1BEE302", "Analog Electronic Circuits", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 3, FirstYearCycle.ALL, "1BEE303", "Electric Circuit Analysis", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 3, FirstYearCycle.ALL, "1BEE304", "Digital Electronic Circuits", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 3, FirstYearCycle.ALL, "1BEE305", "Transformers and Generators", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 3, FirstYearCycle.ALL, "1BEEL306", "Transformers & Generators Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 3, FirstYearCycle.ALL, "1BEEL307A", "Ability Enhancement Lab", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 3, FirstYearCycle.ALL, "1BCP308", "Community Project (PBL)", "PROJ", 1, AssessmentPattern.PROJECT_50_50, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 3, FirstYearCycle.ALL, "1BNSS309", "NSS / PE / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, eePdf);

    add(list, SchemeId.VTU_2025, BranchCode.EEE, 4, FirstYearCycle.ALL, "1BEE401", "Electric Motors", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 4, FirstYearCycle.ALL, "1BEE402", "Microcontroller", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 4, FirstYearCycle.ALL, "1BEE403", "Field Theory", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 4, FirstYearCycle.ALL, "1BEE404", "Transmission and Distribution", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 4, FirstYearCycle.ALL, "1BEEL405", "Electric Motors Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 4, FirstYearCycle.ALL, "1BEEL406A", "Ability Enhancement Lab", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 4, FirstYearCycle.ALL, "1BEE407", "Biology for Electrical Engineers", "BSC", 2, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 4, FirstYearCycle.ALL, "1BEP408", "Environmental Science Project", "PROJ", 1, AssessmentPattern.PROJECT_50_50, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 4, FirstYearCycle.ALL, "1BEE409", "Electric Power Generation & Economics", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, eePdf);
    add(list, SchemeId.VTU_2025, BranchCode.EEE, 4, FirstYearCycle.ALL, "1BNSS409", "NSS / PE / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, eePdf);

    // ME Sem 3 & 4
    String mePdf = "https://vtu.ac.in/pdf/2025syll3to8/34mecsyll.pdf";
    add(list, SchemeId.VTU_2025, BranchCode.ME, 3, FirstYearCycle.ALL, "1BMATM301", "Transforms and Statistics", "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 3, FirstYearCycle.ALL, "1BME302", "Materials Science and Metallurgy", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 3, FirstYearCycle.ALL, "1BME303", "Basic Thermodynamics", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 3, FirstYearCycle.ALL, "1BME304", "Mechanics of Materials", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 3, FirstYearCycle.ALL, "1BME305", "Manufacturing Technology - I", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 3, FirstYearCycle.ALL, "1BMEL306", "Computer Aided Machine Drawing Lab", "PCCL", 2, AssessmentPattern.LAB_50_50, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 3, FirstYearCycle.ALL, "1BMEL307A", "Engineering Computation Lab", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 3, FirstYearCycle.ALL, "1BCP308", "Community Project (PBL)", "PROJ", 1, AssessmentPattern.PROJECT_50_50, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 3, FirstYearCycle.ALL, "1BNSS309", "NSS / PE / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, mePdf);

    add(list, SchemeId.VTU_2025, BranchCode.ME, 4, FirstYearCycle.ALL, "1BMATM401", "Complex Analysis and Probability Distributions", "ASC", 3, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 4, FirstYearCycle.ALL, "1BME402", "Manufacturing Technology - II", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 4, FirstYearCycle.ALL, "1BME403", "Applied Thermodynamics", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 4, FirstYearCycle.ALL, "1BME404", "Fluid Mechanics", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 4, FirstYearCycle.ALL, "1BMEL405", "Measurements & Metrology Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 4, FirstYearCycle.ALL, "1BMEL406A", "Ability Enhancement Lab", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 4, FirstYearCycle.ALL, "1BME407", "Biology for Engineers", "BSC", 2, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 4, FirstYearCycle.ALL, "1BEP408", "Environmental Science Project", "PROJ", 1, AssessmentPattern.PROJECT_50_50, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 4, FirstYearCycle.ALL, "1BME409", "Kinematics of Machines", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, mePdf);
    add(list, SchemeId.VTU_2025, BranchCode.ME, 4, FirstYearCycle.ALL, "1BNSK409", "NSS / PE / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, mePdf);

    // CV Sem 3 & 4
    String cv3Pdf = "https://vtu.ac.in/pdf/2025syll3to8/3civilsyll.pdf";
    String cv4Pdf = "https://vtu.ac.in/pdf/2025syll3to8/4civilsyll.pdf";
    add(list, SchemeId.VTU_2025, BranchCode.CV, 3, FirstYearCycle.ALL, "1BMATCV301", "Probability and Statistics", "ASC", 4, AssessmentPattern.THEORY_50_50_STANDARD, cv3Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 3, FirstYearCycle.ALL, "1BCV302", "Fluid Mechanics and Hydraulic Machinery", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, cv3Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 3, FirstYearCycle.ALL, "1BCV303", "Solid Mechanics", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, cv3Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 3, FirstYearCycle.ALL, "1BCV304", "Building Materials & Construction Methods", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, cv3Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 3, FirstYearCycle.ALL, "1BCV305", "Engineering Geology", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, cv3Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 3, FirstYearCycle.ALL, "1BCVL306", "Building CAD & 3D Modelling Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, cv3Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 3, FirstYearCycle.ALL, "1BCVL307A", "MATLAB & Spreadsheet Lab", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, cv3Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 3, FirstYearCycle.ALL, "1BCP308", "Community Project (PBL)", "PROJ", 1, AssessmentPattern.PROJECT_50_50, cv3Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 3, FirstYearCycle.ALL, "1BNSS309", "NSS / PE / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, cv3Pdf);

    add(list, SchemeId.VTU_2025, BranchCode.CV, 4, FirstYearCycle.ALL, "1BCV401", "Surveying and Geospatial Techniques", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, cv4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 4, FirstYearCycle.ALL, "1BCV402", "Water Supply and Sanitary Engineering", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, cv4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 4, FirstYearCycle.ALL, "1BCV403", "Analysis of Structures", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, cv4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 4, FirstYearCycle.ALL, "1BCV404", "Building Information Modelling (BIM)", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, cv4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 4, FirstYearCycle.ALL, "1BCVL405", "Surveying & Geospatial Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, cv4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 4, FirstYearCycle.ALL, "1BCVL406A", "BIM Lab (AEC Lab)", "AEC", 1, AssessmentPattern.SKILL_LAB_50_50, cv4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 4, FirstYearCycle.ALL, "1BCV407", "Biology for Civil Engineers", "BSC", 2, AssessmentPattern.THEORY_50_50_STANDARD, cv4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 4, FirstYearCycle.ALL, "1BEP408", "Environmental Science Project", "PROJ", 1, AssessmentPattern.PROJECT_50_50, cv4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 4, FirstYearCycle.ALL, "1BCV409", "Concrete Technology", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, cv4Pdf);
    add(list, SchemeId.VTU_2025, BranchCode.CV, 4, FirstYearCycle.ALL, "1BNSK409", "NSS / PE / Yoga", "NCMC", 0, AssessmentPattern.NCMC_ZERO_CREDIT, cv4Pdf);

    // NOTE: VTU 2025 Semesters 5-8 are INTENTIONALLY NOT SEEDED.
    // Detailed module-wise PDFs for Sem 5-8 have not been published on vtu.ac.in.

    // =========================================================================
    // 3. VTU 2022 SCHEME — Published Reference Semesters (CSE & ISE Sem 3-5)
    // =========================================================================
    String vtu22Cs = "https://vtu.ac.in/en/b-e-scheme-syllabus/";
    for (BranchCode b : new BranchCode[] {BranchCode.CSE, BranchCode.ISE}) {
      add(list, SchemeId.VTU_2022, b, 3, FirstYearCycle.ALL, "BCS301", "Mathematics for Computer Science", "BSC", 4, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 3, FirstYearCycle.ALL, "BCS302", "Digital Design & Computer Organization", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 3, FirstYearCycle.ALL, "BCS303", "Operating Systems", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 3, FirstYearCycle.ALL, "BCS304", "Data Structures and Applications", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 3, FirstYearCycle.ALL, "BCSL305", "Data Structures Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 3, FirstYearCycle.ALL, "BCS306A", "Object Oriented Programming with Java", "ESC", 3, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 3, FirstYearCycle.ALL, "BSCK307", "Social Connect and Responsibility", "AEC", 1, AssessmentPattern.CIE_ONLY_100, vtu22Cs);

      add(list, SchemeId.VTU_2022, b, 4, FirstYearCycle.ALL, "BCS401", "Analysis & Design of Algorithms", "PCC", 3, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 4, FirstYearCycle.ALL, "BCS402", "Microcontrollers", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 4, FirstYearCycle.ALL, "BCS403", "Database Management Systems", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 4, FirstYearCycle.ALL, "BCSL404", "Analysis & Design of Algorithms Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 4, FirstYearCycle.ALL, "BCS405A", "Discrete Mathematical Structures", "ESC", 3, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 4, FirstYearCycle.ALL, "BBOK407", "Biology for Engineers", "AEC", 2, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 4, FirstYearCycle.ALL, "BUHK408", "Universal Human Values Course", "AEC", 1, AssessmentPattern.THEORY_50_50_MCQ, vtu22Cs);

      add(list, SchemeId.VTU_2022, b, 5, FirstYearCycle.ALL, "BCS501", "Software Engineering & Project Management", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 5, FirstYearCycle.ALL, "BCS502", "Computer Networks", "IPCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 5, FirstYearCycle.ALL, "BCS503", "Theory of Computation", "PCC", 4, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 5, FirstYearCycle.ALL, "BCSL504", "Web Technology Lab", "PCCL", 1, AssessmentPattern.LAB_50_50, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 5, FirstYearCycle.ALL, "BCS515B", "Artificial Intelligence (PEC-I)", "PEC", 3, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 5, FirstYearCycle.ALL, "BCS586", "Mini Project", "PROJ", 2, AssessmentPattern.CIE_ONLY_100, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 5, FirstYearCycle.ALL, "BRMK557", "Research Methodology and IPR", "AEC", 3, AssessmentPattern.THEORY_50_50_STANDARD, vtu22Cs);
      add(list, SchemeId.VTU_2022, b, 5, FirstYearCycle.ALL, "BESK508", "Environmental Studies", "HSMC", 2, AssessmentPattern.THEORY_50_50_MCQ, vtu22Cs);
    }

    return list;
  }
}
