/**
 * Guided Experiments & Level-by-Level Exam Prep View
 * - Open access to all 9 levels and experiments (zero forced progression)
 * - 3 tabs per experiment:
 *   1. Understand & Visualize (plain English, visual widget, SVG flowchart, PDF-style Program & I/O tables)
 *   2. Guided Walkthrough (launches step-by-step coaching right on the SDA-8085-STA kit)
 *   3. Guided Test (Viva Concept Check + Live Practical Challenge graded against kit RAM/registers)
 */

import { assembleProgram, disassembleAt, hex2, hex4 } from "../core/assembler8085.js";
import { LEVELS, getExperimentById } from "../data/experiments.js";
import { renderExperimentVisual, renderFlowchartSVG } from "./visualizers.js";

export class LabsView {
  constructor(container, kit, state, actions) {
    this.container = container;
    this.kit = kit;
    this.state = state;
    this.actions = actions;
    this.activeTab = "explain"; // "explain" | "test"
    this.activeMethodIdx = 0;
    this.vivaSelections = {}; // { expId: { qIdx: optIdx } }
    this.challenges = {}; // { expId: challengeObj }
    this.gradeResults = {}; // { expId: { passed, checks } }
    this.showTestHint = false;
    this.mobileLevelsOpen = false;
  }

  selectExperiment(expId, tab = "explain") {
    this.state.selectedExpId = expId;
    this.activeTab = tab;
    this.activeMethodIdx = 0;
    this.showTestHint = false;
    this.mobileLevelsOpen = false;
    if (tab === "test" && !this.challenges[expId]) {
      this.newChallenge(expId);
    }
    this.render();
  }

  newChallenge(expId) {
    const found = getExperimentById(expId);
    if (!found) return;
    const ch = found.exp.generateChallenge(this.kit.cpu);
    this.challenges[expId] = ch;
    delete this.gradeResults[expId];
    // Write challenge inputs cleanly into kit RAM so user can jump straight to coding/executing
    this.kit.cpu.resetCPU();
    for (const [addrHex, val] of Object.entries(ch.inputs || {})) {
      this.kit.cpu.writeByte(parseInt(addrHex, 16), val);
    }
    this.kit.lastProgramStart = found.exp.startAddress;
  }

  render() {
    const found = getExperimentById(this.state.selectedExpId) || { level: LEVELS[0], exp: LEVELS[0].experiments[0] };
    const { level, exp } = found;
    const completedMap = this.state.completed || {};
    const totalExps = LEVELS.reduce((s, l) => s + l.experiments.length, 0);
    const doneCount = Object.keys(completedMap).filter((k) => completedMap[k]).length;

    const methods = [{ label: "Standard Method", code: exp.code }, ...(exp.altMethods || [])];
    const currentMethod = methods[this.activeMethodIdx] || methods[0];
    const assembled = assembleProgram(currentMethod.code, exp.startAddress);

    this.container.innerHTML = `
      <div class="labs-layout">
        <!-- Mobile / Tablet Compact Level Switcher -->
        <button type="button" class="mobile-level-picker" data-action="toggle-mobile-levels" aria-expanded="${this.mobileLevelsOpen}">
          <span class="mlp-left">
            <span class="level-badge">L${level.id}</span>
            <span><strong>${this.escape(exp.expCode)}</strong> · ${this.escape(exp.title)}</span>
          </span>
          <span class="mlp-right">${this.mobileLevelsOpen ? "Close ▲" : "Browse Levels ▾"}</span>
        </button>

        <!-- Level & Sublevel Selector Sidebar (Open Access — No Locks) -->
        <aside class="labs-sidebar ${this.mobileLevelsOpen ? "open" : ""}" aria-label="Experiment Levels">
          <div class="labs-progress-card">
            <div class="lp-top">
              <strong>Lab Curriculum</strong>
              <span>${doneCount} / ${totalExps} Practiced</span>
            </div>
            <div class="lp-bar"><div class="lp-fill" style="width:${Math.round((doneCount / totalExps) * 100)}%"></div></div>
            <small class="lp-note">Open Access: Jump to any level or sublevel freely.</small>
          </div>

          <div class="levels-list">
            ${LEVELS.map((lvl) => {
              const isCurrentLevel = lvl.id === level.id;
              return `
                <div class="level-group ${isCurrentLevel ? "expanded" : ""}">
                  <div class="level-header">
                    <span class="level-badge">L${lvl.id}</span>
                    <div class="level-titles">
                      <strong>${this.escape(lvl.title.replace(/^Level \d+:\s*/, ""))}</strong>
                      <small>${this.escape(lvl.sourceTag)}</small>
                    </div>
                  </div>
                  <div class="sublevel-list">
                    ${lvl.experiments
                      .map((item) => {
                        const active = item.id === exp.id;
                        const done = Boolean(completedMap[item.id]);
                        return `
                          <button type="button" class="sublevel-btn ${active ? "active" : ""} ${done ? "done" : ""}" data-select-exp="${item.id}">
                            <span class="sub-id">${item.id}</span>
                            <span class="sub-name">${this.escape(item.title)}</span>
                            <span class="sub-status">${done ? "✓" : ""}</span>
                          </button>
                        `;
                      })
                      .join("")}
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </aside>

        <!-- Main Experiment Content -->
        <section class="labs-main">
          <header class="exp-hero">
            <div class="exp-hero-meta">
              <span class="pill pill-info">${this.escape(level.title)}</span>
              <span class="pill pill-neutral">${this.escape(level.sourceTag)} · ${this.escape(exp.expCode)}</span>
              ${completedMap[exp.id] ? `<span class="pill pill-ok">✓ Practiced</span>` : ""}
            </div>
            <h1>${this.escape(exp.title)}</h1>
            <p class="exp-short-desc">${this.escape(exp.shortDesc)}</p>
            <div class="exp-mode-tabs">
              <button type="button" class="exp-tab ${this.activeTab === "explain" ? "active" : ""}" data-exp-tab="explain">
                1. Explain &amp; Visualize
              </button>
              <button type="button" class="exp-tab" data-action="launch-walkthrough">
                2. Guided Walkthrough on Kit →
              </button>
              <button type="button" class="exp-tab ${this.activeTab === "test" ? "active" : ""}" data-exp-tab="test">
                3. Guided Test (Viva + Practical)
              </button>
            </div>
          </header>

          ${this.activeTab === "explain" ? this.renderExplainTab(exp, methods, currentMethod, assembled) : this.renderTestTab(exp, assembled)}
        </section>
      </div>
    `;

    // Mount dynamic interactive visual widget
    if (this.activeTab === "explain") {
      const visualSlot = this.container.querySelector("#exp-visual-slot");
      if (visualSlot) {
        visualSlot.appendChild(renderExperimentVisual(exp, this.kit.cpu));
      }
    }

    this.bindEvents(exp, methods, assembled);
  }

  renderExplainTab(exp, methods, currentMethod, assembled) {
    // Disassemble assembled bytes so students see exact hex jump targets (what they type on the real SDA-8085-STA kit!)
    const resolvedRows = this.getResolvedRows(assembled, exp.startAddress);
    const inputEntries = Object.entries(exp.sampleInputs || {}).filter(([k]) => k !== "analogVolts");

    return `
      <div class="explain-grid">
        <div class="explain-left">
          <article class="card">
            <h3>Plain-English Explanation</h3>
            <p class="plain-text">${this.formatRichText(exp.plainExplain)}</p>
            <div class="analogy-box">
              <strong>Real-World Analogy:</strong> ${this.formatRichText(exp.analogy)}
            </div>
          </article>

          <article class="card" id="exp-visual-slot">
            <h3>Visual Context</h3>
          </article>

          <article class="card">
            <div class="card-head-row">
              <h3>Program Table (Lab Record Format)</h3>
              <span class="pill pill-neutral">Bytes used: ${assembled.ok ? assembled.totalBytes : "—"}</span>
            </div>

            ${
              methods.length > 1
                ? `<div class="method-tabs">
                    ${methods
                      .map(
                        (m, idx) => `<button type="button" class="method-btn ${idx === this.activeMethodIdx ? "active" : ""}" data-method-idx="${idx}">${this.escape(m.label)}</button>`
                      )
                      .join("")}
                  </div>`
                : ""
            }

            <div class="table-scroll">
              <table class="lab-table">
                <thead>
                  <tr>
                    <th>Address</th>
                    <th>Kit Mnemonic (Hex Addr)</th>
                    <th>Opcode</th>
                    <th>Operand</th>
                    <th>Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  ${resolvedRows
                    .map(
                      (r) => `
                    <tr>
                      <td><code>${r.address}H</code></td>
                      <td><code>${this.escape(r.kitMnemonic)}</code></td>
                      <td><code>${r.opcode}</code></td>
                      <td><code>${r.operand || "—"}</code></td>
                      <td class="remark-cell">${this.escape(r.remarks || "")}</td>
                    </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>

            <div class="exp-action-row">
              <button type="button" class="btn-primary-sm" data-action="launch-walkthrough">
                Practice Step-by-Step on Kit →
              </button>
              <button type="button" class="btn-soft" data-action="preload-and-open">
                Auto-Load Program &amp; Inputs into Kit
              </button>
            </div>
          </article>

          <article class="card">
            <h3>Sample Input &amp; Output Table</h3>
            <div class="io-pair-grid">
              <div>
                <h4>Inputs</h4>
                <table class="lab-table compact">
                  <thead><tr><th>Address</th><th>Sample Data</th></tr></thead>
                  <tbody>
                    ${
                      exp.sampleInputs?.analogVolts !== undefined
                        ? `<tr><td>ADC Analog In</td><td><code>${exp.sampleInputs.analogVolts}V (${hex2(Math.round((exp.sampleInputs.analogVolts / 5) * 255))}H)</code></td></tr>`
                        : inputEntries.length > 0
                        ? inputEntries.map(([a, v]) => `<tr><td><code>${a.toUpperCase()}H</code></td><td><code>${hex2(v)}H</code></td></tr>`).join("")
                        : `<tr><td colspan="2">No external RAM inputs required (immediate/fixed data)</td></tr>`
                    }
                  </tbody>
                </table>
              </div>
              <div>
                <h4>Expected Outputs</h4>
                <table class="lab-table compact">
                  <thead><tr><th>Register / Address</th><th>Expected Result</th></tr></thead>
                  <tbody>
                    ${exp.sampleOutputs
                      .map((o) => `<tr><td><code>${this.escape(o.addr)}</code></td><td><code>${this.escape(o.val)}</code></td></tr>`)
                      .join("")}
                  </tbody>
                </table>
              </div>
            </div>
          </article>
        </div>

        <div class="explain-right">
          <article class="card flowchart-card">
            <h3>Flowchart (Manual p. 34)</h3>
            <p class="fc-sub">Use this exact structure in your lab notebook and practical exam sheet:</p>
            <div class="fc-wrap">
              ${renderFlowchartSVG(exp.flowchart)}
            </div>
          </article>
        </div>
      </div>
    `;
  }

  renderTestTab(exp, assembled) {
    const ch = this.challenges[exp.id] || exp.generateChallenge(this.kit.cpu);
    this.challenges[exp.id] = ch;
    const vivaAns = this.vivaSelections[exp.id] || {};
    const grade = this.gradeResults[exp.id];
    const inputEntries = Object.entries(ch.inputs || {});
    const resolvedRows = this.getResolvedRows(assembled, exp.startAddress);

    return `
      <div class="test-grid">
        <!-- Part 1: Viva Questions -->
        <article class="card">
          <div class="card-head-row">
            <h3>Part 1: Examiner Viva Check</h3>
            <span class="pill pill-info">${exp.viva.length} Question${exp.viva.length > 1 ? "s" : ""}</span>
          </div>
          <p class="plain-text">Quick questions a teacher commonly asks to check if you understand how your code works:</p>
          <div class="viva-list">
            ${exp.viva
              .map((qItem, qIdx) => {
                const chosen = vivaAns[qIdx];
                const answered = chosen !== undefined;
                return `
                  <div class="viva-card">
                    <div class="viva-q">Q${qIdx + 1}. ${this.formatRichText(qItem.q)}</div>
                    <div class="viva-opts">
                      ${qItem.options
                        .map((opt, oIdx) => {
                          let cls = "";
                          if (answered) {
                            if (oIdx === qItem.answer) cls = "correct";
                            else if (oIdx === chosen) cls = "wrong";
                          }
                          return `<button type="button" class="viva-opt ${cls}" data-viva-q="${qIdx}" data-viva-opt="${oIdx}">${this.formatRichText(opt)}</button>`;
                        })
                        .join("")}
                    </div>
                    ${
                      answered
                        ? `<div class="viva-explain ${chosen === qItem.answer ? "ok" : "bad"}">
                            <strong>${chosen === qItem.answer ? "Correct!" : "Not quite —"}</strong> ${this.formatRichText(qItem.explain)}
                          </div>`
                        : ""
                    }
                  </div>
                `;
              })
              .join("")}
          </div>
        </article>

        <!-- Part 2: Practical Kit Test -->
        <article class="card">
          <div class="card-head-row">
            <h3>Part 2: Live Practical Kit Challenge</h3>
            <button type="button" class="btn-tiny" data-action="new-challenge">↻ New Random Values</button>
          </div>

          <div class="challenge-prompt-box">
            <strong>Your Task:</strong>
            <p>${this.escape(ch.label)}</p>
          </div>

          ${
            inputEntries.length > 0
              ? `<div class="challenge-inputs">
                  <span>Pre-loaded Test Inputs in Kit RAM:</span>
                  <div class="chip-wrap">
                    ${inputEntries.map(([a, v]) => `<span class="data-chip"><code>${a.toUpperCase()}H</code> = <strong>${hex2(v)}H</strong></span>`).join("")}
                  </div>
                </div>`
              : ""
          }

          <div class="test-steps-guide">
            <ol>
              <li>Click <strong>Open Kit in Exam Mode</strong> below (test inputs are already loaded in RAM, or inspect/verify them with <code>M</code>).</li>
              <li>Enter your 8085 program at <code>${hex4(exp.startAddress)}H</code> using <code>A</code>, then run it with <code>G ${hex4(exp.startAddress)} ENTER</code>.</li>
              <li>Return here and click <strong>Grade My Kit Output</strong> to verify your solution!</li>
            </ol>
          </div>

          <div class="exp-action-row">
            <button type="button" class="btn-primary-sm" data-action="open-kit-exam">
              Open Trainer Kit (Exam Mode) →
            </button>
            <button type="button" class="btn-success" data-action="grade-test">
              ✓ Grade My Kit Output
            </button>
            <button type="button" class="btn-soft" data-action="toggle-hint">
              ${this.showTestHint ? "Hide Solution Hint" : "Show Solution Hint"}
            </button>
          </div>

          ${
            this.showTestHint
              ? `<div class="hint-drawer">
                  <strong>Reference Sequence (Start ${hex4(exp.startAddress)}H):</strong>
                  <pre class="code-hint">${resolvedRows.map((r) => `${r.address}H: ${r.kitMnemonic}`).join("\n")}</pre>
                </div>`
              : ""
          }

          ${
            grade
              ? `<div class="grade-report ${grade.passed ? "pass" : "fail"}">
                  <div class="grade-title">${grade.passed ? "🎉 PASSED! All outputs match the 8085 specification." : "⚠️ Not matching yet — inspect your kit memory/registers and try again."}</div>
                  <table class="lab-table compact">
                    <thead><tr><th>Check</th><th>Your Kit</th><th>Expected</th><th>Status</th></tr></thead>
                    <tbody>
                      ${grade.checks
                        .map(
                          (c) => `
                        <tr>
                          <td>${this.escape(c.name)}</td>
                          <td><code>${this.escape(c.got)}</code></td>
                          <td><code>${this.escape(c.want)}</code></td>
                          <td><span class="pill ${c.ok ? "pill-ok" : "pill-warn"}">${c.ok ? "PASS" : "MISS"}</span></td>
                        </tr>`
                        )
                        .join("")}
                    </tbody>
                  </table>
                </div>`
              : ""
          }
        </article>
      </div>
    `;
  }

  getResolvedRows(assembled) {
    if (!assembled.ok) return [];
    const temp = new Uint8Array(65536);
    for (const c of assembled.chunks) {
      c.bytes.forEach((b, i) => {
        temp[(c.addr + i) & 0xffff] = b;
      });
    }
    return assembled.rows.map((row) => {
      const addr = parseInt(row.address, 16);
      const dis = row.mnemonics === "DB" ? null : disassembleAt(temp, addr);
      return {
        ...row,
        kitMnemonic: dis ? dis.text : row.mnemonics,
      };
    });
  }

  buildWalkthroughData(exp, assembled) {
    const startHex = hex4(exp.startAddress);
    const resolvedRows = this.getResolvedRows(assembled, exp.startAddress);
    const inputEntries = Object.entries(exp.sampleInputs || {}).filter(([k]) => k !== "analogVolts");

    const steps = [];
    if (inputEntries.length > 0) {
      const inputList = inputEntries
        .slice(0, 6)
        .map(([a, v]) => `<code>${a.toUpperCase()}H → ${hex2(v)}H</code>`)
        .join(", ");
      const firstAddr = inputEntries[0][0].toUpperCase();
      steps.push({
        title: "Step 1: Enter Input Data into Memory (M Mode)",
        detailHtml: `Press <strong>M</strong>, type <code>${firstAddr}</code>, press <strong>NEXT (,)</strong>, enter ${inputList}${inputEntries.length > 6 ? " ..." : ""}, and press <strong>ESC</strong>. <em>(Or click "Auto-Load Sample Inputs" above!)</em>`,
      });
    } else if (exp.sampleInputs?.analogVolts !== undefined) {
      steps.push({
        title: "Step 1: Set Virtual ADC Voltage (8255 Tab)",
        detailHtml: `Open the <strong>8255 / CRO</strong> inspector tab on the right and set the Analog Voltage slider (e.g. <code>2.50V = 80H</code>).`,
      });
    } else {
      steps.push({
        title: "Step 1: Reset the Trainer Kit",
        detailHtml: `Press <strong>RESET</strong> so the LCD displays <code>SDA-8085-STA</code>. This experiment uses immediate/fixed values, so no RAM input setup is needed!`,
      });
    }

    steps.push({
      title: `Step 2: Open Assembler at ${startHex}H (A Mode)`,
      detailHtml: `Press <strong>A</strong> on the kit, type start address <code>${startHex}</code>, then press <strong>NEXT (,)</strong>. The LCD will show <code>${startHex}:</code> waiting for your first instruction.`,
    });

    const instList = resolvedRows
      .map((r) => `<code>${r.address}H: ${this.escape(r.kitMnemonic)}</code> <small>(opcode ${r.opcode}${r.operand ? " " + r.operand : ""})</small>`)
      .join("<br/>");
    steps.push({
      title: "Step 3: Type Each Instruction & Confirm Opcode",
      detailHtml: `Type each line below, press <strong>ENTER</strong> to see its opcode, then press <strong>ENTER</strong> again for the next address. Press <strong>ESC</strong> after <code>HLT</code>:<div class="wt-code-list">${instList}</div>`,
    });

    steps.push({
      title: `Step 4: Execute Program (G ${startHex} ENTER)`,
      detailHtml: `Press <strong>G</strong>, type <code>${startHex}</code>, and press <strong>ENTER</strong>. The program executes and the display returns to <code>SDA-8085-STA</code>.`,
    });

    const verifyStr = exp.sampleOutputs.map((o) => `<code>${this.escape(o.addr)} = ${this.escape(o.val)}</code>`).join(" · ");
    steps.push({
      title: "Step 5: Verify Output via Memory (M) or Registers (X)",
      detailHtml: `Check results on the kit using <strong>M</strong> (for memory) or <strong>X</strong> (for registers). Expected outputs: ${verifyStr}`,
    });

    return {
      expId: exp.id,
      expCode: exp.expCode,
      sampleInputs: exp.sampleInputs,
      startAddress: exp.startAddress,
      steps,
      stepIndex: 0,
    };
  }

  bindEvents(exp, methods, assembled) {
    this.container.querySelectorAll("[data-select-exp]").forEach((btn) => {
      btn.addEventListener("click", () => this.selectExperiment(btn.dataset.selectExp, "explain"));
    });

    const mobToggle = this.container.querySelector("[data-action='toggle-mobile-levels']");
    if (mobToggle) {
      mobToggle.addEventListener("click", () => {
        this.mobileLevelsOpen = !this.mobileLevelsOpen;
        this.render();
      });
    }

    this.container.querySelectorAll("[data-exp-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.activeTab = btn.dataset.expTab;
        if (this.activeTab === "test" && !this.challenges[exp.id]) {
          this.newChallenge(exp.id);
        }
        this.render();
      });
    });

    this.container.querySelectorAll("[data-method-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.activeMethodIdx = Number(btn.dataset.methodIdx);
        this.render();
      });
    });

    this.container.querySelectorAll("[data-action='launch-walkthrough']").forEach((btn) => {
      btn.addEventListener("click", () => {
        const wt = this.buildWalkthroughData(exp, assembled);
        this.actions.startWalkthrough(wt);
      });
    });

    const preloadOpen = this.container.querySelector("[data-action='preload-and-open']");
    if (preloadOpen) {
      preloadOpen.addEventListener("click", () => {
        this.actions.preloadExperimentIntoKit(exp, assembled);
      });
    }

    // Viva answers
    this.container.querySelectorAll("[data-viva-q]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qIdx = Number(btn.dataset.vivaQ);
        const optIdx = Number(btn.dataset.vivaOpt);
        if (!this.vivaSelections[exp.id]) this.vivaSelections[exp.id] = {};
        this.vivaSelections[exp.id][qIdx] = optIdx;
        this.render();
      });
    });

    const newChallengeBtn = this.container.querySelector("[data-action='new-challenge']");
    if (newChallengeBtn) {
      newChallengeBtn.addEventListener("click", () => {
        this.newChallenge(exp.id);
        this.render();
      });
    }

    const openKitExam = this.container.querySelector("[data-action='open-kit-exam']");
    if (openKitExam) {
      openKitExam.addEventListener("click", () => {
        const ch = this.challenges[exp.id];
        this.actions.openKitForTest(exp, ch);
      });
    }

    const gradeBtn = this.container.querySelector("[data-action='grade-test']");
    if (gradeBtn) {
      gradeBtn.addEventListener("click", () => {
        const ch = this.challenges[exp.id];
        const result = exp.grade(this.kit.cpu, ch);
        this.gradeResults[exp.id] = result;
        if (result.passed) {
          this.actions.markCompleted(exp.id);
        }
        this.render();
      });
    }

    const hintBtn = this.container.querySelector("[data-action='toggle-hint']");
    if (hintBtn) {
      hintBtn.addEventListener("click", () => {
        this.showTestHint = !this.showTestHint;
        this.render();
      });
    }
  }

  formatRichText(str) {
    return this.escape(str)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\n/g, "<br/>");
  }

  escape(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}
