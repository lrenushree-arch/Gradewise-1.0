# GradeWise VTU Web Application (Pure Java 17 Edition)

A standalone **100% Java** web application for VTU SGPA/CGPA calculation, 4-scheme syllabus support (VTU 2025, VTU 2022, VTU 2021, VTU 2018), 232-combination official verification audit matrix, Physics/Chemistry Cycle 1st-year selection, Target SEE estimation, and SQLite persistence.

## Key Features
- **All 4 VTU Schemes Supported**:
  - **VTU 2025 Scheme (NCrF)**: Semesters 1–4 verified; 1-credit Skill Labs with External Exam; Semesters 5–8 draft scheme tracking.
  - **VTU 2022 Scheme (CBCS / OBE)**: All 8 semesters verified across all 8 branches (64 combinations, 50:50 weightage, IPCC, AEC, labs).
  - **VTU 2021 Scheme (NEP CBCS)**: All 8 semesters verified across 7 branches (56 combinations).
  - **VTU 2018 Scheme (CBCS 40:60)**: All 8 semesters verified across 6 branches (48 combinations) with authentic 40:60 calculations and S/A/B/C/D/E/F grading scale.
- **232 Analyzed Matrix Entries**:
  - Full multi-scheme audit matrix (VTU 2025: 64, VTU 2022: 64, VTU 2021: 56, VTU 2018: 48).
  - Scheme filter buttons: All Schemes (232), VTU 2025 (64), VTU 2022 (64), VTU 2021 (56), VTU 2018 (48).
  - Direct links to verified syllabus PDFs on `vtu.ac.in`.
- **Pre-Seeded SQLite Database**:
  - Bundled with 1,950 verified subjects (NSS excluded) and 232 verification records in `gradewise_java.db` and resource seed TSVs.
  - Zero external JSON parser dependencies required.
- **1st-Year Cycle Support**:
  - Physics Cycle (P-Cycle) and Chemistry Cycle (C-Cycle) for Semesters 1 and 2.
- **Target SGPA Predictor**:
  - Computes exact minimum raw external SEE marks needed per subject to achieve a target SGPA.
- **Cumulative CGPA Tracker**:
  - Saves verified semester records persistently into SQLite with USN, credits, weighted points, and VTU percentage formula.

## Requirements
- Java Development Kit (JDK) 17 or newer
- Apache Maven 3.8+

## Run Locally
```bash
cd gradewise-java
mvn compile exec:java
```

Then open **http://localhost:8080** in your browser.
