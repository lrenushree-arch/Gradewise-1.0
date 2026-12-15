package com.gradewise.web;

import com.gradewise.core.VtuCalculator;
import com.gradewise.core.VtuCatalog;
import com.gradewise.db.DatabaseManager;
import com.gradewise.model.Models.*;
import com.gradewise.verify.Vtu2025Verifier;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public final class GradeWiseServer {
  private static final int PORT = Integer.parseInt(System.getProperty("PORT", "8080"));
  private static final String CSS = """
      :root{--bg:#f8fafc;--card:#ffffff;--ink:#0f172a;--muted:#475569;--line:#e2e8f0;--blue:#1d4ed8;--green:#15803d;--amber:#b45309;--red:#b91c1c;}
      *{box-sizing:border-box} body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink);line-height:1.5}
      header{background:#fff;border-bottom:1px solid var(--line);padding:14px 24px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px}
      .brand{font-weight:800;font-size:18px;letter-spacing:-0.02em;color:var(--ink);text-decoration:none}
      nav{display:flex;gap:16px;flex-wrap:wrap}
      nav a{font-size:14px;font-weight:600;color:var(--muted);text-decoration:none;padding:6px 10px;border-radius:6px}
      nav a:hover,nav a.active{color:var(--blue);background:#eff6ff}
      main{max-width:1180px;margin:28px auto;padding:0 20px}
      .card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:20px;margin-bottom:20px}
      .grid3{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
      .grid4{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px}
      label{display:block;font-size:12px;font-weight:600;color:var(--muted);margin-bottom:4px}
      select,input[type=number],input[type=text]{width:100%;height:38px;padding:0 10px;border:1px solid #cbd5e1;border-radius:7px;font-size:14px;background:#fff}
      input[type=number].num{width:74px;height:32px;text-align:right;font-family:monospace}
      .btn{display:inline-block;padding:9px 16px;background:var(--blue);color:#fff;border:none;border-radius:7px;font-weight:600;font-size:13px;cursor:pointer;text-decoration:none}
      .btn.sec{background:#f1f5f9;color:var(--ink);border:1px solid #cbd5e1}
      table{width:100%;border-collapse:collapse;font-size:13px}
      th,td{padding:10px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
      th{background:#f8fafc;font-size:11px;text-transform:uppercase;letter-spacing:0.03em;color:var(--muted)}
      .mono{font-family:ui-monospace,SFMono-Regular,monospace}
      .ok{color:var(--green);font-weight:700} .warn{color:var(--amber);font-weight:700} .bad{color:var(--red);font-weight:700} .muted{color:var(--muted)}
      .kpi{font-family:monospace;font-size:24px;font-weight:800;margin-top:4px}
      .notice{padding:16px;border-radius:8px;border:1px solid #fcd34d;background:#fffbeb}
      .failbox{padding:16px;border-radius:8px;border:1px solid #fca5a5;background:#fef2f2}
      """;

  public static void main(String[] args) throws Exception {
    DatabaseManager db = new DatabaseManager("gradewise_java.db");
    Vtu2025Verifier verifier = new Vtu2025Verifier();

    // Periodic automatic VTU 2025 verification audit (every 6 hours)
    ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor();
    scheduler.scheduleAtFixedRate(
        () -> {
          try {
            verifier.runLiveAudit(db, "SCHEDULED_RECHECK");
          } catch (Exception ignored) {
          }
        },
        10,
        6 * 3600,
        TimeUnit.SECONDS);

    HttpServer server = HttpServer.create(new InetSocketAddress("0.0.0.0", PORT), 0);
    server.createContext("/", ex -> handleCalculatorPage(ex, db));
    server.createContext("/calculate", ex -> handleCalculatorPage(ex, db));
    server.createContext("/cgpa", ex -> handleCgpaPage(ex, db));
    server.createContext("/cgpa/save", ex -> handleSaveCgpa(ex, db));
    server.createContext("/verification", ex -> handleVerificationPage(ex, db));
    server.createContext("/verification/recheck", ex -> handleLiveRecheck(ex, db, verifier));
    server.setExecutor(Executors.newFixedThreadPool(8));
    server.start();

    System.out.println("GradeWise Java Web Server listening on http://localhost:" + PORT);
  }

  private static void handleCalculatorPage(HttpExchange ex, DatabaseManager db) throws IOException {
    Map<String, String> params = new HashMap<>(parseQuery(ex.getRequestURI().getRawQuery()));
    if ("POST".equalsIgnoreCase(ex.getRequestMethod())) {
      params.putAll(parseFormBody(ex));
    }

    SchemeId scheme = SchemeId.fromString(params.getOrDefault("scheme", "VTU_2025"));
    BranchCode branch = BranchCode.fromString(params.getOrDefault("branch", "ISE"));
    int sem = parseInt(params.get("semester"), 4, 1, 8);
    FirstYearCycle cycle = FirstYearCycle.parse(params.get("cycle"), sem);
    Double targetSgpa = parseOptionalDouble(params.get("targetSgpa"));

    VerificationRecord verif = db.getVerificationRecord(scheme, branch, sem);
    List<VtuSubject> baseSubjects = db.querySubjects(scheme, branch, sem, cycle);
    boolean supportsAdditionalSkillLabs =
        scheme == SchemeId.VTU_2025 && !baseSubjects.isEmpty() && sem <= 6;
    int addSkillLabs = supportsAdditionalSkillLabs
        ? parseInt(params.get("addSkillLabs"), 1, 0, 5)
        : 0;

    List<VtuSubject> subjects = new ArrayList<>(baseSubjects);
    if (supportsAdditionalSkillLabs && addSkillLabs > 0) {
      for (int slot = 1; slot <= addSkillLabs; slot++) {
        subjects.add(VtuCatalog.buildAdditionalSkillLabSubject(scheme, branch, sem, slot));
      }
    }

    Map<String, MarkInput> marks = new HashMap<>();
    for (VtuSubject s : subjects) {
      Double cie1 = parseNullableDouble(params.get("cie1_" + s.id()));
      Double cie2 = parseNullableDouble(params.get("cie2_" + s.id()));
      Double assign = parseNullableDouble(params.get("assign_" + s.id()));
      Double dcie = parseNullableDouble(params.get("dcie_" + s.id()));
      Double see = parseNullableDouble(params.get("see_" + s.id()));
      if (cie1 != null || cie2 != null || assign != null || dcie != null || see != null) {
        marks.put(s.id(), new MarkInput(cie1, cie2, assign, dcie, see, false));
      }
    }

    List<String> validationErrors = VtuCalculator.validateMarks(subjects, marks);
    SemesterSummary summary =
        validationErrors.isEmpty()
            ? VtuCalculator.calculateSemester(subjects, marks, targetSgpa)
            : VtuCalculator.calculateSemester(subjects, Map.of(), targetSgpa);

    StringBuilder body = new StringBuilder();
    body.append("<div class='card'>");
    body.append("<h1 style='margin:0 0 6px;font-size:22px'>GradeWise — VTU Marks & SGPA Calculator (Pure Java)</h1>");
    body.append("<p class='muted' style='margin:0 0 16px;font-size:13px'>All 4 VTU Schemes (2025, 2022, 2021, 2018), 232 audited combinations, P/C-Cycle support for 1st/2nd semester, and official regulation-compliant marks calculation.</p>");
    body.append("<form method='get' action='/' class='grid4'>");

    body.append("<div><label>VTU Scheme</label><select name='scheme' onchange='this.form.submit()'>");
    for (SchemeId sc : SchemeId.values()) {
      body.append("<option value='").append(sc.name()).append("'").append(sc == scheme ? " selected" : "").append(">")
          .append(esc(sc.displayName)).append("</option>");
    }
    body.append("</select></div>");

    body.append("<div><label>Engineering Branch</label><select name='branch' onchange='this.form.submit()'>");
    for (BranchCode br : BranchCode.values()) {
      body.append("<option value='").append(br.name()).append("'").append(br == branch ? " selected" : "").append(">")
          .append(br.name()).append(" — ").append(esc(br.fullName)).append("</option>");
    }
    body.append("</select></div>");

    body.append("<div><label>Semester</label><select name='semester' onchange='this.form.submit()'>");
    for (int i = 1; i <= 8; i++) {
      body.append("<option value='").append(i).append("'").append(i == sem ? " selected" : "").append(">Semester ")
          .append(i).append("</option>");
    }
    body.append("</select></div>");

    if (sem <= 2) {
      body.append("<div><label>1st Year Cycle (P / C)</label><select name='cycle' onchange='this.form.submit()'>");
      body.append("<option value='PHYSICS'").append(cycle == FirstYearCycle.PHYSICS ? " selected" : "")
          .append(">Physics Cycle (P-Cycle)</option>");
      body.append("<option value='CHEMISTRY'").append(cycle == FirstYearCycle.CHEMISTRY ? " selected" : "")
          .append(">Chemistry Cycle (C-Cycle)</option>");
      body.append("</select></div>");
    } else {
      body.append("<div style='display:flex;align-items:flex-end'><button type='submit' class='btn'>Load Subjects</button></div>");
    }
    body.append("</form>");

    if (verif != null) {
      body.append("<div style='margin-top:14px;padding-top:12px;border-top:1px solid var(--line);font-size:12px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:10px'>");
      body.append("<span><b>Scheme:</b> ").append(esc(verif.schemeYear()))
          .append(" &middot; <b>Branch:</b> ").append(branch.name())
          .append(" &middot; <b>Sem:</b> ").append(sem)
          .append(" &middot; <b>Status:</b> ").append(statusBadge(verif.status()))
          .append(" &middot; <b>Last Checked:</b> <span class='mono'>").append(esc(verif.lastCheckedAt())).append("</span></span>");
      body.append("<span><a href='").append(esc(verif.officialSourcePageUrl())).append("' target='_blank' rel='noopener noreferrer'>Official VTU Portal</a>");
      if (verif.status() == VerificationStatus.VERIFIED && verif.officialPdfUrl() != null) {
        String pdfHref = (scheme == SchemeId.VTU_2025 && sem <= 2 && cycle == FirstYearCycle.CHEMISTRY)
            ? "https://vtu.ac.in/pdf/UG2024/chemcyc.pdf"
            : verif.officialPdfUrl();
        body.append(" &middot; <a href='").append(esc(pdfHref)).append("' target='_blank' rel='noopener noreferrer'><b>Verified Official Syllabus PDF</b></a>");
      }
      body.append("</span></div>");
    }
    body.append("</div>");

    if (subjects.isEmpty()) {
      String boxClass = verif != null && verif.status() == VerificationStatus.VERIFICATION_FAILED ? "failbox" : "notice";
      body.append("<div class='card ").append(boxClass).append("'>");
      body.append("<h2 style='margin:0 0 8px;font-size:18px'>").append(verif != null ? esc(verif.status().label) : "Not Yet Published").append("</h2>");
      body.append("<p style='margin:0 0 10px'>").append(verif != null ? esc(verif.verificationReason()) : "No verified official syllabus PDF available for this combination.").append("</p>");
      if (branch == BranchCode.AIDS && (scheme == SchemeId.VTU_2021 || scheme == SchemeId.VTU_2018)) {
        body.append("<div style='font-size:13px;color:var(--muted)'><b>Branch Note:</b> Artificial Intelligence &amp; Data Science (AIDS) was introduced under the VTU 2022 Scheme. For 2018/2021 Schemes, please select CSE, ISE, or AIML.</div>");
      } else if (branch == BranchCode.AIML && scheme == SchemeId.VTU_2018) {
        body.append("<div style='font-size:13px;color:var(--muted)'><b>Branch Note:</b> Artificial Intelligence &amp; Machine Learning (AIML) was introduced under the VTU 2021 Scheme. For the 2018 Scheme, please select CSE or ISE.</div>");
      } else {
        body.append("<div style='font-size:13px'><b>Official Syllabus PDF Link:</b> Not available (omitted until verified)<br>");
        body.append("<b>Source Page:</b> <a href='https://vtu.ac.in/en/b-e-scheme-syllabus/' target='_blank'>https://vtu.ac.in/en/b-e-scheme-syllabus/</a>");
        if (verif != null && verif.officialNoticeUrl() != null) {
          body.append("<br><b>Official VTU Notice / Draft Scheme (Not Detailed Syllabus):</b> <a href='")
              .append(esc(verif.officialNoticeUrl())).append("' target='_blank'>").append(esc(verif.officialNoticeUrl())).append("</a>");
        }
        body.append("</div>");
      }
      body.append("</div>");
    } else {
      body.append("<div class='grid4'>");
      body.append("<div class='card'><div class='muted' style='font-size:12px'>Calculated SGPA</div><div class='kpi' style='color:")
          .append(summary.hasAnyMarks() ? "var(--blue)" : "var(--muted)").append("'>")
          .append(summary.hasAnyMarks() ? String.format(Locale.US, "%.2f", summary.sgpa()) : "—").append("</div></div>");
      body.append("<div class='card'><div class='muted' style='font-size:12px'>Credits Earned / Applicable</div><div class='kpi'>")
          .append(summary.totalEarnedCredits()).append(" / ").append(summary.totalApplicableCredits()).append("</div></div>");
      body.append("<div class='card'><div class='muted' style='font-size:12px'>Weighted Points</div><div class='kpi'>")
          .append(summary.hasAnyMarks() ? String.valueOf(summary.totalWeightedPoints()) : "—").append("</div></div>");
      String statusLabel = !summary.hasAnyMarks()
          ? "Pending Marks"
          : summary.failedCount() > 0
              ? summary.failedCount() + " Failed"
              : summary.pendingCount() > 0
                  ? "In Progress"
                  : "All Passed";
      String statusCss = !summary.hasAnyMarks()
          ? "muted"
          : summary.failedCount() > 0
              ? "bad"
              : summary.pendingCount() > 0 ? "warn" : "ok";
      body.append("<div class='card'><div class='muted' style='font-size:12px'>Semester Status</div><div class='kpi ").append(statusCss).append("' style='font-size:20px'>")
          .append(esc(statusLabel)).append("</div></div>");
      body.append("</div>");

      if (!validationErrors.isEmpty()) {
        body.append("<div class='card failbox'><b>Invalid marks rejected:</b><ul style='margin:6px 0 0 18px'>");
        for (String err : validationErrors) {
          body.append("<li>").append(esc(err)).append("</li>");
        }
        body.append("</ul></div>");
      }

      if (summary.targetMessage() != null && validationErrors.isEmpty()) {
        body.append("<div class='card' style='border-color:#93c5fd;background:#eff6ff;font-size:14px;font-weight:600'>")
            .append(esc(summary.targetMessage())).append("</div>");
      }

      if (supportsAdditionalSkillLabs) {
        String baseHref = "/?scheme=" + scheme.name() + "&branch=" + branch.name() + "&semester=" + sem + "&cycle=" + cycle.name();
        body.append("<div class='card' style='border-color:#bfdbfe;background:#eff6ff;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;font-size:13px'>");
        body.append("<div><b>VTU 2025 1-Credit Skill Labs (External Exam: CIE 50 + SEE 50):</b> Complete 5 offline 1-credit Skill Labs (30 hrs each) before 7th sem. Leave blank if not taken this semester. ")
            .append("<a href='").append(VtuCatalog.VTU_SKILL_LAB_URL).append("' target='_blank' rel='noopener noreferrer'>Official VTU Circular</a></div>");
        body.append("<div style='display:flex;gap:8px'>");
        if (addSkillLabs < 5) {
          body.append("<a class='btn sec' href='").append(baseHref).append("&addSkillLabs=").append(addSkillLabs + 1)
              .append("'>+ Add Skill Lab (").append(addSkillLabs).append("/5)</a>");
        }
        if (addSkillLabs > 0) {
          body.append("<a class='btn sec' href='").append(baseHref).append("&addSkillLabs=").append(addSkillLabs - 1)
              .append("'>- Remove</a>");
        }
        body.append("</div></div>");
      }

      body.append("<div id='mark-client-error' class='card failbox' style='display:none'></div>");
      body.append("<form method='post' action='/calculate' class='card' onsubmit='return validateMarksForm(this)'>");
      body.append("<input type='hidden' name='scheme' value='").append(scheme.name()).append("'>");
      body.append("<input type='hidden' name='branch' value='").append(branch.name()).append("'>");
      body.append("<input type='hidden' name='semester' value='").append(sem).append("'>");
      body.append("<input type='hidden' name='cycle' value='").append(cycle.name()).append("'>");
      body.append("<input type='hidden' name='addSkillLabs' value='").append(addSkillLabs).append("'>");

      body.append("<div style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px'>");
      body.append("<h2 style='margin:0;font-size:17px'>Subjects &amp; Marks (").append(esc(scheme.yearLabel)).append(" &middot; ").append(branch.name()).append(" Sem ").append(sem).append(")</h2>");
      body.append("<div style='display:flex;gap:8px;align-items:center'>");
      body.append("<span style='font-size:12px;font-weight:600'>Target SGPA:</span>");
      body.append("<input class='num' type='number' step='0.05' min='0' max='10' name='targetSgpa' value='")
          .append(targetSgpa != null ? targetSgpa : "").append("' placeholder='8.50'>");
      body.append("<button type='submit' class='btn'>Calculate SGPA</button>");
      body.append("<a class='btn sec' href='/?scheme=").append(scheme.name()).append("&branch=").append(branch.name()).append("&semester=").append(sem).append("&cycle=").append(cycle.name()).append("&addSkillLabs=").append(addSkillLabs).append("'>Reset</a>");
      body.append("</div></div>");

      body.append("<div style='overflow-x:auto'><table><thead><tr>");
      body.append("<th>Code</th><th>Subject Name</th><th>Cr</th><th>CIE Inputs</th><th>Final CIE</th><th>External / Raw SEE</th><th>Scaled SEE</th><th>Total</th><th>Grade (GP)</th>");
      if (targetSgpa != null) body.append("<th>Min SEE for Target</th>");
      body.append("</tr></thead><tbody>");

      for (SubjectResult r : summary.subjectResults()) {
        VtuSubject s = r.subject();
        MarkInput mi = marks.get(s.id());
        String valCie1 = mi != null && mi.cie1() != null ? formatMarkInput(mi.cie1()) : "";
        String valCie2 = mi != null && mi.cie2() != null ? formatMarkInput(mi.cie2()) : "";
        String valAssign = mi != null && mi.assignment() != null ? formatMarkInput(mi.assignment()) : "";
        String valDcie = mi != null && mi.directCie() != null ? formatMarkInput(mi.directCie()) : "";
        String valSee = mi != null && mi.seeRaw() != null ? formatMarkInput(mi.seeRaw()) : "";

        body.append("<tr>");
        body.append("<td class='mono'><b>").append(esc(s.subjectCode())).append("</b></td>");
        body.append("<td>").append(esc(s.subjectName())).append("<br><span class='muted' style='font-size:11px'>")
            .append(esc(s.category()))
            .append(s.pattern() == AssessmentPattern.SKILL_LAB_50_50 ? " &middot; 1-Cr Skill Lab (External SEE /50)" : "")
            .append("</span></td>");
        body.append("<td class='mono'>").append(s.credits()).append("</td>");

        body.append("<td>");
        if (s.pattern().usesSplitCie()) {
          body.append("CIE1 <input class='num mark-input' data-label='").append(esc(s.subjectCode())).append(" CIE 1' data-max='").append(s.pattern().cie1Max).append("' type='number' step='any' min='0' max='").append(s.pattern().cie1Max).append("' name='cie1_").append(esc(s.id())).append("' value='").append(esc(valCie1)).append("' oninput='enforceMarkBounds(this)'> ")
              .append("CIE2 <input class='num mark-input' data-label='").append(esc(s.subjectCode())).append(" CIE 2' data-max='").append(s.pattern().cie2Max).append("' type='number' step='any' min='0' max='").append(s.pattern().cie2Max).append("' name='cie2_").append(esc(s.id())).append("' value='").append(esc(valCie2)).append("' oninput='enforceMarkBounds(this)'> ")
              .append("Asg <input class='num mark-input' data-label='").append(esc(s.subjectCode())).append(" Assignment' data-max='").append(s.pattern().assignmentMax).append("' type='number' step='any' min='0' max='").append(s.pattern().assignmentMax).append("' name='assign_").append(esc(s.id())).append("' value='").append(esc(valAssign)).append("' oninput='enforceMarkBounds(this)'>");
        } else {
          body.append("Direct CIE <input class='num mark-input' data-label='").append(esc(s.subjectCode())).append(" Direct CIE' data-max='").append(s.pattern().cieMax()).append("' type='number' step='any' min='0' max='").append(s.pattern().cieMax()).append("' name='dcie_").append(esc(s.id())).append("' value='").append(esc(valDcie)).append("' oninput='enforceMarkBounds(this)'> /").append(s.pattern().cieMax());
        }
        body.append("</td>");

        body.append("<td class='mono'>").append(r.hasCieInput() ? r.finalCie() + "/" + s.pattern().cieMax() : "—").append("</td>");
        body.append("<td>");
        if (s.pattern().seeRawMax > 0) {
          body.append("<input class='num mark-input' data-label='").append(esc(s.subjectCode())).append(" External SEE' data-max='").append(s.pattern().seeRawMax).append("' type='number' step='any' min='0' max='").append(s.pattern().seeRawMax).append("' name='see_").append(esc(s.id())).append("' value='").append(esc(valSee)).append("' oninput='enforceMarkBounds(this)'> /").append(s.pattern().seeRawMax);
        } else {
          body.append("<span class='muted'>CIE Only</span>");
        }
        body.append("</td>");
        body.append("<td class='mono'>").append(s.pattern().seeMax > 0 && r.hasSeeInput() ? r.scaledSee() + "/" + s.pattern().seeMax : "—").append("</td>");
        body.append("<td class='mono'><b>").append(r.pending() ? "—" : String.valueOf(r.finalTotal())).append("</b></td>");
        if (r.pending()) {
          body.append("<td class='mono muted'>").append(s.isOptionalAdditional() ? "Optional" : "—").append("</td>");
        } else {
          body.append("<td class='mono ").append(r.passedOverall() ? "ok" : "bad").append("'>")
              .append(esc(r.letterGrade())).append(" (").append(r.gradePoint()).append(")</td>");
        }
        if (targetSgpa != null) {
          body.append("<td class='mono'>").append(r.requiredSeeRawForTarget() != null ? r.requiredSeeRawForTarget() + "/" + s.pattern().seeRawMax : "—").append("</td>");
        }
        body.append("</tr>");
      }
      body.append("</tbody></table></div></form>");

      body.append("<script>")
          .append("function enforceMarkBounds(el){")
          .append("var box=document.getElementById('mark-client-error');")
          .append("var max=Number(el.getAttribute('data-max'));")
          .append("var label=el.getAttribute('data-label')||'Marks';")
          .append("if(el.value===''){if(box)box.style.display='none';el.dataset.lastValid='';return true;}")
          .append("var v=Number(el.value);")
          .append("if(!Number.isFinite(v)||v<0||v>max){")
          .append("if(box){box.style.display='block';box.textContent=label+' cannot exceed maximum marks ('+max+') or be below 0.';}")
          .append("el.value=el.dataset.lastValid||'';return false;")
          .append("}")
          .append("el.dataset.lastValid=el.value;")
          .append("if(box)box.style.display='none';return true;")
          .append("}")
          .append("function validateMarksForm(form){")
          .append("var inputs=form.querySelectorAll('.mark-input');")
          .append("for(var i=0;i<inputs.length;i++){if(!enforceMarkBounds(inputs[i]))return false;}")
          .append("return true;")
          .append("}")
          .append("</script>");

      // Save semester record to SQLite
      if (summary.hasAnyMarks() && validationErrors.isEmpty()) {
        body.append("<form method='post' action='/cgpa/save' class='card' style='display:flex;gap:12px;align-items:flex-end;flex-wrap:wrap'>");
        body.append("<input type='hidden' name='scheme' value='").append(scheme.name()).append("'>");
        body.append("<input type='hidden' name='branch' value='").append(branch.name()).append("'>");
        body.append("<input type='hidden' name='semester' value='").append(sem).append("'>");
        body.append("<input type='hidden' name='cycle' value='").append(cycle.name()).append("'>");
        body.append("<input type='hidden' name='sgpa' value='").append(summary.sgpa()).append("'>");
        body.append("<input type='hidden' name='credits' value='").append(summary.totalApplicableCredits()).append("'>");
        body.append("<input type='hidden' name='points' value='").append(summary.totalWeightedPoints()).append("'>");
        body.append("<input type='hidden' name='passedAll' value='").append(summary.passedAll()).append("'>");
        body.append("<div style='min-width:220px'><label>Student USN</label><input type='text' name='usn' value='1VT25IS001' required></div>");
        body.append("<button type='submit' class='btn'>Save Semester Record to SQLite CGPA Tracker</button>");
        body.append("</form>");
      }
    }

    sendHtml(ex, renderLayout("calculator", "GradeWise Java · VTU Calculator", body.toString()));
  }

  private static void handleSaveCgpa(HttpExchange ex, DatabaseManager db) throws IOException {
    if (!"POST".equalsIgnoreCase(ex.getRequestMethod())) {
      redirect(ex, "/cgpa");
      return;
    }
    Map<String, String> form = parseFormBody(ex);
    SchemeId scheme = SchemeId.fromString(form.get("scheme"));
    BranchCode branch = BranchCode.fromString(form.get("branch"));
    int sem = parseInt(form.get("semester"), 1, 1, 8);
    FirstYearCycle cycle = FirstYearCycle.parse(form.get("cycle"), sem);

    VerificationRecord vr = db.getVerificationRecord(scheme, branch, sem);
    if (scheme == SchemeId.VTU_2025 && (vr == null || vr.status() != VerificationStatus.VERIFIED)) {
      redirect(ex, "/verification");
      return;
    }

    db.saveStudentRecord(new StudentRecord(
        UUID.randomUUID().toString(),
        form.getOrDefault("usn", "1VT25IS001").trim().toUpperCase(Locale.ROOT),
        scheme,
        branch,
        sem,
        cycle,
        parseDouble(form.get("sgpa"), 0),
        parseInt(form.get("credits"), 20, 0, 40),
        parseInt(form.get("points"), 0, 0, 400),
        "true".equalsIgnoreCase(form.get("passedAll")),
        Instant.now().toString()));
    redirect(ex, "/cgpa");
  }

  private static void handleCgpaPage(HttpExchange ex, DatabaseManager db) throws IOException {
    List<StudentRecord> records = db.queryStudentRecords();
    int totalCredits = records.stream().mapToInt(StudentRecord::totalCredits).sum();
    int totalPts = records.stream().mapToInt(StudentRecord::totalWeightedPoints).sum();
    double cgpa = totalCredits > 0 ? Math.round(((double) totalPts / totalCredits) * 100.0) / 100.0 : 0.0;
    double pct = cgpa > 0 ? Math.max(0.0, Math.round((cgpa - 0.75) * 100.0) / 10.0) : 0.0;

    StringBuilder body = new StringBuilder();
    body.append("<div class='grid3'>");
    body.append("<div class='card'><div class='muted' style='font-size:12px'>Cumulative CGPA</div><div class='kpi' style='color:var(--blue)'>").append(String.format(Locale.US, "%.2f", cgpa)).append("</div></div>");
    body.append("<div class='card'><div class='muted' style='font-size:12px'>Total Credits</div><div class='kpi'>").append(totalCredits).append("</div></div>");
    body.append("<div class='card'><div class='muted' style='font-size:12px'>VTU Percentage</div><div class='kpi'>").append(String.format(Locale.US, "%.1f%%", pct)).append("</div></div>");
    body.append("</div>");

    body.append("<div class='card'><h1 style='margin:0 0 14px;font-size:20px'>Saved Semester Records (SQLite)</h1>");
    if (records.isEmpty()) {
      body.append("<p class='muted'>No saved semesters yet. Calculate a verified semester and click Save.</p>");
    } else {
      body.append("<table><thead><tr><th>USN</th><th>Scheme</th><th>Branch</th><th>Semester</th><th>SGPA</th><th>Credits</th><th>Saved At</th></tr></thead><tbody>");
      for (StudentRecord r : records) {
        body.append("<tr><td class='mono'><b>").append(esc(r.usn())).append("</b></td><td>")
            .append(esc(r.schemeId().yearLabel)).append("</td><td class='mono'>")
            .append(r.branchCode().name()).append("</td><td>Sem ").append(r.semester())
            .append(r.semester() <= 2 ? " (" + r.cycle().name() + ")" : "").append("</td><td class='mono'><b>")
            .append(String.format(Locale.US, "%.2f", r.sgpa())).append("</b></td><td class='mono'>")
            .append(r.totalCredits()).append("</td><td class='mono'>").append(esc(r.savedAt())).append("</td></tr>");
      }
      body.append("</tbody></table>");
    }
    body.append("</div>");
    sendHtml(ex, renderLayout("cgpa", "GradeWise Java · CGPA Tracker", body.toString()));
  }

  private static void handleVerificationPage(HttpExchange ex, DatabaseManager db) throws IOException {
    Map<String, String> query = parseQuery(ex.getRequestURI().getRawQuery());
    String schemeParam = query.get("scheme");
    SchemeId filterScheme = (schemeParam != null && !schemeParam.isBlank() && !"ALL".equalsIgnoreCase(schemeParam))
        ? SchemeId.fromString(schemeParam)
        : null;

    List<VerificationRecord> allRows = db.queryAllVerifications(null);
    List<VerificationRecord> rows = db.queryAllVerifications(filterScheme);
    List<VerificationHistoryEntry> hist = db.queryVerificationHistory(40);

    long totalAnalyzed = allRows.size();
    long verified = allRows.stream().filter(r -> r.status() == VerificationStatus.VERIFIED).count();
    long notice = allRows.stream().filter(r -> r.status() == VerificationStatus.OFFICIAL_NOTICE_ONLY).count();
    long notPub = allRows.stream().filter(r -> r.status() == VerificationStatus.NOT_YET_PUBLISHED).count();

    StringBuilder body = new StringBuilder();
    body.append("<div class='card' style='display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px'>");
    body.append("<div><h1 style='margin:0 0 4px;font-size:22px'>VTU Multi-Scheme Official Verification Audit (").append(totalAnalyzed).append(" Entries Analyzed)</h1>");
    body.append("<p class='muted' style='margin:0;font-size:13px'>Strict audit across all 4 VTU Schemes (2025, 2022, 2021, 2018) verified against <a href='https://vtu.ac.in/en/b-e-scheme-syllabus/' target='_blank'>vtu.ac.in</a>.</p></div>");
    body.append("<form method='post' action='/verification/recheck'><button type='submit' class='btn'>Run Live vtu.ac.in PDF Recheck Now</button></form>");
    body.append("</div>");

    body.append("<div class='grid4'>");
    body.append("<div class='card'><div class='muted' style='font-size:12px'>Total Analyzed</div><div class='kpi' style='color:var(--blue)'>").append(totalAnalyzed).append(" Combinations</div></div>");
    body.append("<div class='card'><div class='muted' style='font-size:12px'>Verified (100% of published)</div><div class='kpi ok'>").append(verified).append(" / ").append(totalAnalyzed).append("</div></div>");
    body.append("<div class='card'><div class='muted' style='font-size:12px'>Official Notice Only</div><div class='kpi warn'>").append(notice).append(" (VTU 2025 Drafts)</div></div>");
    body.append("<div class='card'><div class='muted' style='font-size:12px'>Not Yet Published</div><div class='kpi'>").append(notPub).append(" (ME Sem 5–8)</div></div>");
    body.append("</div>");

    body.append("<div class='card' style='display:flex;gap:10px;align-items:center;flex-wrap:wrap'>");
    body.append("<span style='font-size:13px;font-weight:700'>Filter Scheme:</span>");
    body.append("<a class='btn ").append(filterScheme == null ? "" : "sec").append("' href='/verification'>All Schemes (").append(totalAnalyzed).append(")</a>");
    for (SchemeId sc : SchemeId.values()) {
      long scCount = allRows.stream().filter(r -> r.schemeId() == sc).count();
      body.append("<a class='btn ").append(filterScheme == sc ? "" : "sec").append("' href='/verification?scheme=").append(sc.name()).append("'>")
          .append(esc(sc.displayName)).append(" (").append(scCount).append(")</a>");
    }
    body.append("</div>");

    String tableTitle = filterScheme == null
        ? "VTU Multi-Scheme Official Verification Matrix (" + totalAnalyzed + " Entries Analyzed)"
        : filterScheme.displayName + " Verification Matrix (" + rows.size() + " Entries)";

    body.append("<div class='card'><h2 style='margin:0 0 12px;font-size:17px'>").append(esc(tableTitle)).append("</h2><div style='overflow-x:auto'><table>");
    body.append("<thead><tr><th>Scheme Year</th><th>Branch</th><th>Sem</th><th>Status</th><th>Official PDF / VTU Source</th><th>Last Checked</th><th>Reason</th></tr></thead><tbody>");
    for (VerificationRecord r : rows) {
      body.append("<tr><td>").append(esc(r.schemeYear())).append("</td><td class='mono'><b>").append(r.branchCode().name())
          .append("</b></td><td>Sem ").append(r.semester()).append("</td><td>").append(statusBadge(r.status())).append("</td><td>");
      if (r.status() == VerificationStatus.VERIFIED && r.officialPdfUrl() != null) {
        body.append("<a href='").append(esc(r.officialPdfUrl())).append("' target='_blank'>Official Syllabus PDF</a>");
      } else if (r.status() == VerificationStatus.OFFICIAL_NOTICE_ONLY && r.officialNoticeUrl() != null) {
        body.append("<a href='").append(esc(r.officialNoticeUrl())).append("' target='_blank'>Draft / Notice PDF Only</a>");
      } else {
        body.append("<span class='muted'>No Syllabus PDF</span>");
      }
      body.append("<br><a class='muted' style='font-size:11px' href='").append(esc(r.officialSourcePageUrl())).append("' target='_blank'>vtu.ac.in source page</a></td>")
          .append("<td class='mono' style='font-size:11px'>").append(esc(r.lastCheckedAt())).append("</td>")
          .append("<td>").append(esc(r.verificationReason())).append("</td></tr>");
    }
    body.append("</tbody></table></div></div>");

    body.append("<div class='card'><h2 style='margin:0 0 12px;font-size:17px'>Preserved Verification History Log</h2><table>");
    body.append("<thead><tr><th>Checked At</th><th>Target</th><th>Transition</th><th>Trigger</th><th>Reason</th></tr></thead><tbody>");
    for (VerificationHistoryEntry h : hist) {
      body.append("<tr><td class='mono' style='font-size:11px'>").append(esc(h.checkedAt())).append("</td>")
          .append("<td class='mono'>").append(h.branchCode().name()).append(" S").append(h.semester()).append("</td>")
          .append("<td class='mono'>").append(h.previousStatus() != null ? h.previousStatus().name() + " → " : "").append("<b>").append(h.newStatus().name()).append("</b></td>")
          .append("<td class='mono'>").append(esc(h.triggerType())).append("</td>")
          .append("<td>").append(esc(h.reason())).append("</td></tr>");
    }
    body.append("</tbody></table></div>");
    sendHtml(ex, renderLayout("verification", "GradeWise Java · VTU Multi-Scheme Audit", body.toString()));
  }

  private static void handleLiveRecheck(HttpExchange ex, DatabaseManager db, Vtu2025Verifier verifier) throws IOException {
    if ("POST".equalsIgnoreCase(ex.getRequestMethod())) {
      verifier.runLiveAudit(db, "MANUAL_RECHECK");
    }
    redirect(ex, "/verification");
  }

  private static String statusBadge(VerificationStatus vs) {
    return switch (vs) {
      case VERIFIED -> "<span class='ok'>VERIFIED</span>";
      case OFFICIAL_NOTICE_ONLY -> "<span class='warn'>OFFICIAL NOTICE ONLY</span>";
      case NOT_YET_PUBLISHED -> "<span class='muted'><b>NOT YET PUBLISHED</b></span>";
      case VERIFICATION_FAILED -> "<span class='bad'>VERIFICATION FAILED</span>";
    };
  }

  private static String renderLayout(String tab, String title, String content) {
    return "<!DOCTYPE html><html lang='en'><head><meta charset='UTF-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
        + "<title>" + esc(title) + "</title><style>" + CSS + "</style></head><body>"
        + "<header><a class='brand' href='/'>GradeWise Java Edition</a>"
        + "<nav>"
        + "<a href='/' class='" + ("calculator".equals(tab) ? "active" : "") + "'>Calculator &amp; Predictor</a>"
        + "<a href='/cgpa' class='" + ("cgpa".equals(tab) ? "active" : "") + "'>CGPA Tracker</a>"
        + "<a href='/verification' class='" + ("verification".equals(tab) ? "active" : "") + "'>Official Verification Audit (232)</a>"
        + "</nav></header><main>" + content + "</main></body></html>";
  }

  private static void sendHtml(HttpExchange ex, String html) throws IOException {
    byte[] bytes = html.getBytes(StandardCharsets.UTF_8);
    ex.getResponseHeaders().set("Content-Type", "text/html; charset=UTF-8");
    ex.sendResponseHeaders(200, bytes.length);
    try (OutputStream os = ex.getResponseBody()) {
      os.write(bytes);
    }
  }

  private static void redirect(HttpExchange ex, String location) throws IOException {
    ex.getResponseHeaders().set("Location", location);
    ex.sendResponseHeaders(303, -1);
    ex.close();
  }

  private static Map<String, String> parseQuery(String rawQuery) {
    Map<String, String> out = new HashMap<>();
    if (rawQuery == null || rawQuery.isBlank()) return out;
    for (String pair : rawQuery.split("&")) {
      int idx = pair.indexOf('=');
      if (idx > 0) {
        String key = URLDecoder.decode(pair.substring(0, idx), StandardCharsets.UTF_8);
        String val = URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.UTF_8);
        out.put(key, val);
      }
    }
    return out;
  }

  private static Map<String, String> parseFormBody(HttpExchange ex) throws IOException {
    String body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
    return parseQuery(body);
  }

  private static int parseInt(String val, int def, int min, int max) {
    if (val == null) return def;
    try {
      int n = Integer.parseInt(val.trim());
      return Math.max(min, Math.min(max, n));
    } catch (NumberFormatException e) {
      return def;
    }
  }

  private static double parseDouble(String val, double def) {
    if (val == null) return def;
    try {
      return Double.parseDouble(val.trim());
    } catch (NumberFormatException e) {
      return def;
    }
  }

  private static Double parseOptionalDouble(String val) {
    if (val == null || val.isBlank()) return null;
    try {
      double d = Double.parseDouble(val.trim());
      return Double.isFinite(d) ? d : null;
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private static Double parseNullableDouble(String val) {
    if (val == null || val.isBlank()) return null;
    try {
      double d = Double.parseDouble(val.trim());
      return Double.isFinite(d) ? d : null;
    } catch (NumberFormatException e) {
      return null;
    }
  }

  private static String formatMarkInput(double val) {
    if (Math.floor(val) == val) {
      return String.valueOf((long) val);
    }
    return String.format(Locale.US, "%.1f", val);
  }

  private static String esc(String s) {
    if (s == null) return "";
    return s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;")
        .replace("'", "&#39;");
  }
}
