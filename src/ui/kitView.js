/**
 * Trainer Kit View Component (SDA-8085-STA)
 * Renders the authentic LCD, dedicated Command & ASCII/Hex keyboard,
 * Guided Coach bar, Exam Mode toggle, and Inspector (Registers, Flags, Memory, Program Table, 8255 CRO/ADC).
 */

import { assembleProgram, disassembleRange, hex2, hex4 } from "../core/assembler8085.js";
import { KIT_MODES } from "../core/kitController.js";
import { drawCROCanvas } from "./visualizers.js";

const COMMAND_KEYS = [
  { id: "RESET", label: "RESET", sub: "Monitor", tone: "danger" },
  { id: "A", label: "A", sub: "ASM", tone: "cmd" },
  { id: "M", label: "M", sub: "MEM", tone: "cmd" },
  { id: "X", label: "X", sub: "REG", tone: "cmd" },
  { id: "G", label: "G", sub: "GO", tone: "cmd" },
  { id: "NEXT", label: "NEXT", sub: "Key ( , )", tone: "primary" },
  { id: "PREV", label: "PREV", sub: "Key ( - )", tone: "neutral" },
  { id: "STEP", label: "STEP", sub: "1 Inst", tone: "neutral" },
  { id: "ENTER", label: "ENTER", sub: "Confirm", tone: "primary" },
  { id: "ESC", label: "ESC", sub: "Exit", tone: "warn" },
];

const KEYBOARD_ROWS = [
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "BACKSPACE"],
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L", ","],
  ["Z", "X", "C", "V", "B", "N", "M", "SPACE"],
];

const HEX_CHARS = new Set(["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "A", "B", "C", "D", "E", "F"]);

const MEMORY_PRESETS = [
  { label: "8000H", addr: 0x8000 },
  { label: "8100H", addr: 0x8100 },
  { label: "8200H", addr: 0x8200 },
  { label: "8300H", addr: 0x8300 },
  { label: "8400H", addr: 0x8400 },
  { label: "8500H", addr: 0x8500 },
  { label: "8600H", addr: 0x8600 },
  { label: "9000H", addr: 0x9000 },
  { label: "9500H", addr: 0x9500 },
  { label: "9700H", addr: 0x9700 },
  { label: "C050H", addr: 0xc050 },
  { label: "C070H", addr: 0xc070 },
];

export class KitView {
  constructor(container, kit, state, actions) {
    this.container = container;
    this.kit = kit;
    this.state = state;
    this.actions = actions;
    this.inspectorTab = "regs";
    this.memViewBase = 0x8500;
    this.lastFlashedKey = null;
    this.batchModalOpen = false;
    this.batchError = "";
    this.batchSource = `ORG 8000H
MVI A, 90H
MOV C, A
STA 8500H
LXI H, 8600H
MOV M, C
HLT`;
  }

  setMemoryPage(addr) {
    this.memViewBase = addr & 0xfff0;
  }

  setInspectorTab(tab) {
    this.inspectorTab = tab;
  }

  flashKey(keyLabel) {
    this.lastFlashedKey = keyLabel.toUpperCase();
    const btn = this.container.querySelector(`[data-flash="${CSS.escape(this.lastFlashedKey)}"]`);
    if (btn) {
      btn.classList.add("pressed");
      setTimeout(() => btn.classList.remove("pressed"), 140);
    }
  }

  render() {
    const { cpu } = this.kit;
    const lcd = this.kit.getDisplayLines();
    const isExamMode = this.state.examMode;
    const coachTip = this.kit.getCoachTip();
    const snap = cpu.snapshot();
    const walkthrough = this.state.activeWalkthrough;
    const testBanner = this.state.activeTestBanner;

    this.container.innerHTML = `
      <div class="kit-layout ${isExamMode ? "exam-mode" : ""}">
        <div class="kit-main-col">
          <div class="kit-toolbar">
            <div class="kit-toolbar-left">
              <button type="button" class="toggle-pill ${!isExamMode ? "active" : ""}" data-action="toggle-exam" data-mode="guided" title="Show Coach hints and live register/memory sidebars">
                Guided Practice
              </button>
              <button type="button" class="toggle-pill ${isExamMode ? "active warn" : ""}" data-action="toggle-exam" data-mode="exam" title="Hide sidebars & hints — practice purely via M and X keys like an exam">
                Exam Mode (Pure Kit)
              </button>
            </div>
            <div class="kit-toolbar-right">
              <button type="button" class="btn-soft" data-action="toggle-sound">
                ${this.kit.sound.enabled ? "🔊 Beep ON" : "🔇 Beep OFF"}
              </button>
              <button type="button" class="btn-soft" data-action="open-batch">
                Quick ASM Editor
              </button>
              <button type="button" class="btn-soft danger-text" data-action="clear-ram">
                Clear RAM
              </button>
            </div>
          </div>

          ${
            !isExamMode
              ? `<div class="coach-banner ${this.kit.errorMsg ? "error" : ""}">
                  <span class="coach-badge">KIT COACH</span>
                  <span class="coach-text">${this.escape(coachTip)}</span>
                </div>`
              : `<div class="coach-banner exam">
                  <span class="coach-badge">EXAM MODE</span>
                  <span class="coach-text">Hints &amp; sidebars hidden. Use <strong>M</strong> (Memory), <strong>A</strong> (Assembler), <strong>G</strong> (Go), and <strong>X</strong> (Registers) just like the lab exam!</span>
                </div>`
          }

          ${walkthrough ? this.renderWalkthroughStrip(walkthrough) : ""}
          ${testBanner ? this.renderTestBanner(testBanner) : ""}

          <!-- Authentic SDA-8085-STA Trainer Chassis -->
          <section class="trainer-chassis" aria-label="SDA-8085-STA Microprocessor Trainer Kit">
            <div class="chassis-header">
              <div>
                <span class="chassis-brand">ADVANCED ELECTRONIC SYSTEMS · MODEL SDA-85-MEL</span>
                <h2 class="chassis-model">8085 MICROPROCESSOR TRAINER KIT</h2>
              </div>
              <div class="chassis-leds">
                <span class="led-item"><i class="led on green"></i>PWR</span>
                <span class="led-item"><i class="led ${this.kit.mode === KIT_MODES.STEP_TRACE ? "on amber" : ""}"></i>STEP</span>
                <span class="led-item"><i class="led ${cpu.halted ? "on green" : ""}"></i>HLT</span>
                <span class="led-item"><i class="led ${cpu.flags.CY ? "on amber" : ""}"></i>CY</span>
                <span class="led-item"><i class="led ${cpu.flags.Z ? "on sky" : ""}"></i>Z</span>
              </div>
            </div>

            <!-- Backlit 16x2 LCD Display -->
            <div class="lcd-bezel">
              <div class="lcd-screen" role="status" aria-live="polite">
                <div class="lcd-top-meta">
                  <span class="lcd-mode-tag">${this.escape(lcd.badge)}</span>
                  <span class="lcd-cursor-meta">PC:${hex4(cpu.PC)} · ${cpu.tStates}T</span>
                </div>
                <div class="lcd-line lcd-line-1">${this.escape(lcd.line1)}</div>
                <div class="lcd-line lcd-line-2">${this.escape(lcd.line2)}</div>
              </div>
            </div>

            <!-- Dedicated Trainer Kit Command Keys -->
            <div class="keypad-section">
              <div class="keypad-label">Kit Monitor &amp; Procedure Keys (Pages 9–10 Manual)</div>
              <div class="cmd-key-grid">
                ${COMMAND_KEYS.map((k) => {
                  const isSuggested = this.getSuggestedKey() === k.id;
                  return `
                    <button type="button" class="kit-key cmd-key tone-${k.tone} ${isSuggested && !isExamMode ? "suggested" : ""}" data-kit-cmd="${k.id}" data-flash="${k.id}">
                      <span class="key-main">${k.label}</span>
                      <span class="key-sub">${k.sub}</span>
                    </button>
                  `;
                }).join("")}
              </div>
            </div>

            <!-- Dedicated ASCII + Hex Keyboard -->
            <div class="keypad-section">
              <div class="keypad-label">
                <span>Kit ASCII &amp; Hex Keyboard</span>
                <span class="kb-hint">Tip: You can also type directly on your computer keyboard</span>
              </div>
              <div class="qwerty-board">
                ${KEYBOARD_ROWS.map(
                  (row) => `
                  <div class="qwerty-row">
                    ${row
                      .map((k) => {
                        const isHex = HEX_CHARS.has(k);
                        const label = k === "BACKSPACE" ? `⌫<span class="hide-sm"> BKSP</span>` : k === "SPACE" ? "SPACE" : k;
                        const wideClass = k === "SPACE" ? "key-space" : k === "BACKSPACE" ? "key-wide" : "";
                        return `
                          <button type="button" class="kit-key char-key ${isHex ? "hex-accent" : ""} ${wideClass}" data-kit-cmd="${k}" data-flash="${k}">
                            <span>${label}</span>
                            ${isHex ? `<small class="hex-dot">HEX</small>` : ""}
                          </button>
                        `;
                      })
                      .join("")}
                  </div>`
                ).join("")}
              </div>
            </div>
          </section>
        </div>

        ${
          !isExamMode
            ? `<aside class="kit-inspector" aria-label="8085 Internal State Inspector">
                <div class="inspector-tabs">
                  <button type="button" class="ins-tab ${this.inspectorTab === "regs" ? "active" : ""}" data-ins-tab="regs">Registers</button>
                  <button type="button" class="ins-tab ${this.inspectorTab === "mem" ? "active" : ""}" data-ins-tab="mem">Memory</button>
                  <button type="button" class="ins-tab ${this.inspectorTab === "prog" ? "active" : ""}" data-ins-tab="prog">Program Table</button>
                  <button type="button" class="ins-tab ${this.inspectorTab === "io" ? "active" : ""}" data-ins-tab="io">8255 / CRO</button>
                </div>
                <div class="inspector-body">
                  ${this.renderInspectorTab(snap)}
                </div>
              </aside>`
            : ""
        }
      </div>

      ${this.batchModalOpen ? this.renderBatchModal() : ""}
    `;

    this.bindEvents();
    if (this.inspectorTab === "io" && !isExamMode) {
      const cro = this.container.querySelector("#kit-cro-canvas");
      if (cro) drawCROCanvas(cro, cpu.ppi.dacHistory);
    }
  }

  getSuggestedKey() {
    switch (this.kit.mode) {
      case KIT_MODES.ASM_ADDR:
      case KIT_MODES.MEM_ADDR:
        return this.kit.inputBuffer.length === 4 ? "NEXT" : null;
      case KIT_MODES.ASM_OPCODE:
      case KIT_MODES.GO_ADDR:
        return "ENTER";
      default:
        return null;
    }
  }

  renderTestBanner(tb) {
    return `
      <div class="walkthrough-strip test-banner">
        <div class="wt-head">
          <span class="wt-tag">EXAM CHALLENGE · ${this.escape(tb.expCode)}</span>
          <div class="wt-actions">
            <button type="button" class="btn-primary-sm" data-action="return-and-grade">✓ Return &amp; Grade Output</button>
            <button type="button" class="btn-tiny" data-action="dismiss-test-banner">Close</button>
          </div>
        </div>
        <div class="wt-body">
          <div class="wt-title">${this.escape(tb.label)}</div>
          <p class="wt-sub-note">Program origin: <code>${hex4(tb.startAddress)}H</code> · Inputs are already loaded in RAM. Assemble with <code>A</code>, run with <code>G</code>, then click <strong>Return &amp; Grade Output</strong>.</p>
        </div>
      </div>
    `;
  }

  renderWalkthroughStrip(wt) {
    const steps = wt.steps;
    const current = steps[wt.stepIndex];
    return `
      <div class="walkthrough-strip">
        <div class="wt-head">
          <span class="wt-tag">GUIDED PRACTICE · ${this.escape(wt.expCode)}</span>
          <div class="wt-actions">
            <button type="button" class="btn-tiny" data-action="wt-preload">Auto-Load Sample Inputs</button>
            <button type="button" class="btn-tiny" data-action="wt-exit">Close Guide</button>
          </div>
        </div>
        <div class="wt-progress">
          ${steps
            .map(
              (s, i) => `<button type="button" class="wt-dot ${i === wt.stepIndex ? "active" : i < wt.stepIndex ? "done" : ""}" data-wt-goto="${i}" title="${this.escape(s.title)}">${i + 1}</button>`
            )
            .join("")}
        </div>
        <div class="wt-body">
          <div class="wt-title">${this.escape(current.title)}</div>
          <div class="wt-detail">${current.detailHtml}</div>
        </div>
        <div class="wt-nav">
          <button type="button" class="btn-soft" data-action="wt-prev" ${wt.stepIndex === 0 ? "disabled" : ""}>← Previous</button>
          <button type="button" class="btn-primary-sm" data-action="wt-next">${wt.stepIndex === steps.length - 1 ? "Finish & Go to Test →" : "Next Step →"}</button>
        </div>
      </div>
    `;
  }

  renderInspectorTab(snap) {
    const { cpu } = this.kit;

    if (this.inspectorTab === "regs") {
      const regs8 = [
        { k: "A", name: "Accumulator", v: snap.A },
        { k: "B", name: "Reg B", v: snap.B },
        { k: "C", name: "Reg C", v: snap.C },
        { k: "D", name: "Reg D", v: snap.D },
        { k: "E", name: "Reg E", v: snap.E },
        { k: "H", name: "Reg H", v: snap.H },
        { k: "L", name: "Reg L", v: snap.L },
        { k: "F", name: "Flag Reg", v: snap.F },
      ];
      const flagBits = [
        { bit: "D7", name: "S", full: "Sign", val: snap.flags.S },
        { bit: "D6", name: "Z", full: "Zero", val: snap.flags.Z },
        { bit: "D5", name: "-", full: "-", val: 0, dim: true },
        { bit: "D4", name: "AC", full: "Aux Carry", val: snap.flags.AC },
        { bit: "D3", name: "-", full: "-", val: 0, dim: true },
        { bit: "D2", name: "P", full: "Parity", val: snap.flags.P },
        { bit: "D1", name: "-", full: "-", val: 0, dim: true },
        { bit: "D0", name: "CY", full: "Carry", val: snap.flags.CY },
      ];
      return `
        <div class="ins-section">
          <h4>8-Bit &amp; 16-Bit Registers</h4>
          <div class="reg-grid">
            ${regs8
              .map(
                (r) => `
              <div class="reg-card">
                <span class="reg-name">${r.k} <small>${r.name}</small></span>
                <strong class="reg-hex">${hex2(r.v)}H</strong>
                <span class="reg-dec">${r.v} dec</span>
              </div>`
              )
              .join("")}
          </div>
          <div class="reg-grid-16">
            <div class="reg-card wide">
              <span class="reg-name">PC <small>Program Counter</small></span>
              <strong class="reg-hex">${hex4(snap.PC)}H</strong>
            </div>
            <div class="reg-card wide">
              <span class="reg-name">SP <small>Stack Pointer</small></span>
              <strong class="reg-hex">${hex4(snap.SP)}H</strong>
            </div>
          </div>
        </div>

        <div class="ins-section">
          <h4>Flag Register (PDF Page 4 Layout)</h4>
          <div class="flag-strip">
            ${flagBits
              .map(
                (f) => `
              <div class="flag-box ${f.dim ? "dim" : f.val ? "set" : ""}" title="${f.full}">
                <small>${f.bit}</small>
                <strong>${f.val}</strong>
                <span>${f.name}</span>
              </div>`
              )
              .join("")}
          </div>
        </div>

        <div class="ins-section stats-bar">
          <div><span>Instructions</span><strong>${snap.instructionsExecuted}</strong></div>
          <div><span>T-States</span><strong>${snap.tStates}</strong></div>
          <div><span>Status</span><strong>${snap.halted ? "HALTED" : "READY"}</strong></div>
        </div>
      `;
    }

    if (this.inspectorTab === "mem") {
      const rows = [];
      for (let r = 0; r < 8; r++) {
        const rowAddr = (this.memViewBase + r * 8) & 0xffff;
        let cells = "";
        for (let c = 0; c < 8; c++) {
          const addr = (rowAddr + c) & 0xffff;
          const b = cpu.readByte(addr);
          const isCursor = addr === this.kit.cursorAddr && (this.kit.mode === KIT_MODES.MEM_DATA || this.kit.mode === KIT_MODES.ASM_MNEM);
          cells += `<button type="button" class="mem-cell ${b !== 0 ? "nonzero" : ""} ${isCursor ? "cursor" : ""}" data-mem-edit="${addr}" title="Click to edit ${hex4(addr)}H">${hex2(b)}</button>`;
        }
        rows.push(`<div class="mem-row"><span class="mem-row-addr">${hex4(rowAddr)}H</span><div class="mem-row-cells">${cells}</div></div>`);
      }

      return `
        <div class="ins-section">
          <div class="mem-jump-bar">
            <form id="mem-jump-form" class="mem-jump-form">
              <label for="mem-jump-input">Jump:</label>
              <input id="mem-jump-input" type="text" maxlength="4" value="${hex4(this.memViewBase)}" />
              <button type="submit" class="btn-tiny">Go</button>
            </form>
            <div class="mem-pager">
              <button type="button" class="btn-tiny" data-mem-shift="-64">▲ -64</button>
              <button type="button" class="btn-tiny" data-mem-shift="64">▼ +64</button>
            </div>
          </div>
          <div class="mem-presets">
            ${MEMORY_PRESETS.map(
              (p) => `<button type="button" class="preset-chip ${this.memViewBase === p.addr ? "active" : ""}" data-mem-jump="${p.addr}">${p.label}</button>`
            ).join("")}
          </div>
          <div class="mem-grid">${rows.join("")}</div>
          <p class="ins-note">Click any byte cell to edit, or practice with <code>M</code> on the kit keypad.</p>
        </div>
      `;
    }

    if (this.inspectorTab === "prog") {
      const start = this.kit.lastProgramStart;
      const rows = disassembleRange(cpu.memory, start, 64);
      const totalBytes = rows.reduce((s, r) => s + r.bytes.length, 0);
      const nonEmpty = rows.filter((r) => !(r.bytes.length === 1 && r.bytes[0] === 0 && r.rawAddress !== start));
      return `
        <div class="ins-section">
          <div class="prog-header-bar">
            <span>Disassembly from <strong>${hex4(start)}H</strong></span>
            <span>Bytes used: <strong>${totalBytes}</strong></span>
          </div>
          <div class="table-scroll">
            <table class="lab-table compact">
              <thead>
                <tr><th>Address</th><th>Mnemonics</th><th>Opcode</th><th>Operand</th></tr>
              </thead>
              <tbody>
                ${
                  nonEmpty.length > 0
                    ? nonEmpty
                        .map(
                          (r) => `<tr class="${r.rawAddress === cpu.PC ? "pc-row" : ""}">
                          <td><code>${r.address}H</code></td>
                          <td><code>${this.escape(r.mnemonics)}</code></td>
                          <td><code>${r.opcode}</code></td>
                          <td><code>${r.operand || "—"}</code></td>
                        </tr>`
                        )
                        .join("")
                    : `<tr><td colspan="4" class="empty-cell">No instructions entered at ${hex4(start)}H yet. Press A on the kit!</td></tr>`
                }
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    if (this.inspectorTab === "io") {
      const ppi = cpu.ppi;
      const volts = ppi.getAnalogVoltage();
      return `
        <div class="ins-section">
          <h4>8255 PPI Port Configuration</h4>
          <div class="ppi-preset-row">
            <label for="ppi-base-select">Kit 8255 Base Address:</label>
            <select id="ppi-base-select">
              <option value="0" ${ppi.basePort === 0x00 ? "selected" : ""}>00H–03H (Lab Default)</option>
              <option value="224" ${ppi.basePort === 0xe0 ? "selected" : ""}>E0H–E3H (ALS SDA-85)</option>
              <option value="192" ${ppi.basePort === 0xc0 ? "selected" : ""}>C0H–C3H (Alternate)</option>
              <option value="128" ${ppi.basePort === 0x80 ? "selected" : ""}>80H–83H (Alternate)</option>
            </select>
          </div>
          <div class="ppi-ports-grid">
            <div class="reg-card"><span class="reg-name">Port A (${hex2(ppi.basePort)}H)</span><strong class="reg-hex">${hex2(ppi.portA)}H</strong></div>
            <div class="reg-card"><span class="reg-name">Port B (${hex2(ppi.basePort + 1)}H)</span><strong class="reg-hex">${hex2(ppi.portB)}H</strong></div>
            <div class="reg-card"><span class="reg-name">Port C (${hex2(ppi.basePort + 2)}H)</span><strong class="reg-hex">${hex2(ppi.portC)}H</strong></div>
            <div class="reg-card"><span class="reg-name">Ctrl (${hex2(ppi.basePort + 3)}H)</span><strong class="reg-hex">${hex2(ppi.control)}H</strong></div>
          </div>
        </div>
        <div class="ins-section">
          <h4>Virtual CRO (8255 DAC Output)</h4>
          <canvas id="kit-cro-canvas" class="cro-canvas" width="380" height="130"></canvas>
        </div>
        <div class="ins-section">
          <h4>Virtual Analog Voltage (8255 ADC Input)</h4>
          <div class="adc-control-row">
            <input type="range" id="kit-adc-slider" min="0" max="5" step="0.05" value="${volts.toFixed(2)}" />
            <span class="pill pill-ok" id="kit-adc-readout">${volts.toFixed(2)}V → ${hex2(ppi.analogInputByte)}H</span>
          </div>
        </div>
      `;
    }

    return "";
  }

  renderBatchModal() {
    return `
      <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Quick Multi-line 8085 Assembler">
        <div class="modal-card">
          <div class="modal-header">
            <h3>Quick Batch Assembler (Optional Helper)</h3>
            <button type="button" class="btn-tiny" data-action="close-batch">✕</button>
          </div>
          <p class="modal-sub">Supports <code>ORG</code>, labels (<code>LOOP:</code>), and comments (<code>;</code>). Assembles directly into the trainer kit's RAM.</p>
          <textarea id="batch-asm-textarea" rows="12" spellcheck="false">${this.escape(this.batchSource)}</textarea>
          ${this.batchError ? `<div class="modal-error">${this.escape(this.batchError)}</div>` : ""}
          <div class="modal-footer">
            <button type="button" class="btn-soft" data-action="close-batch">Cancel</button>
            <button type="button" class="btn-primary-sm" data-action="assemble-batch">Assemble into Kit RAM</button>
          </div>
        </div>
      </div>
    `;
  }

  bindEvents() {
    // Kit keypad buttons
    this.container.querySelectorAll("[data-kit-cmd]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cmd = btn.dataset.kitCmd;
        this.kit.handleCommand(cmd);
      });
    });

    // Toolbar toggles
    this.container.querySelectorAll("[data-action='toggle-exam']").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.actions.setExamMode(btn.dataset.mode === "exam");
      });
    });

    const soundBtn = this.container.querySelector("[data-action='toggle-sound']");
    if (soundBtn) {
      soundBtn.addEventListener("click", () => {
        this.kit.sound.enabled = !this.kit.sound.enabled;
        this.kit.sound.keyClick();
        this.render();
      });
    }

    const clearBtn = this.container.querySelector("[data-action='clear-ram']");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        this.kit.cpu.clearMemory();
        this.kit.resetKit();
      });
    }

    const openBatch = this.container.querySelector("[data-action='open-batch']");
    if (openBatch) {
      openBatch.addEventListener("click", () => {
        this.batchModalOpen = true;
        this.batchError = "";
        this.render();
      });
    }

    const closeBatchBtns = this.container.querySelectorAll("[data-action='close-batch']");
    closeBatchBtns.forEach((b) =>
      b.addEventListener("click", () => {
        this.batchModalOpen = false;
        this.render();
      })
    );

    const assembleBatch = this.container.querySelector("[data-action='assemble-batch']");
    if (assembleBatch) {
      assembleBatch.addEventListener("click", () => {
        const ta = this.container.querySelector("#batch-asm-textarea");
        this.batchSource = ta.value;
        const res = assembleProgram(this.batchSource, 0x8000);
        if (!res.ok) {
          this.batchError = res.errors.join("\n");
          this.render();
          return;
        }
        for (const chunk of res.chunks) {
          chunk.bytes.forEach((b, i) => this.kit.cpu.writeByte(chunk.addr + i, b));
        }
        this.kit.lastProgramStart = res.startAddress;
        this.kit.statusNote = `Batch assembled ${res.totalBytes} bytes at ${hex4(res.startAddress)}H. Press G ${hex4(res.startAddress)} ENTER to run!`;
        this.batchModalOpen = false;
        this.inspectorTab = "prog";
        this.render();
      });
    }

    // Inspector tabs
    this.container.querySelectorAll("[data-ins-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.inspectorTab = btn.dataset.insTab;
        this.render();
      });
    });

    // Memory presets & jump
    this.container.querySelectorAll("[data-mem-jump]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.memViewBase = Number(btn.dataset.memJump);
        this.render();
      });
    });

    this.container.querySelectorAll("[data-mem-shift]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.memViewBase = (this.memViewBase + Number(btn.dataset.memShift)) & 0xfff0;
        this.render();
      });
    });

    const jumpForm = this.container.querySelector("#mem-jump-form");
    if (jumpForm) {
      jumpForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const val = parseInt(this.container.querySelector("#mem-jump-input").value, 16);
        if (!Number.isNaN(val)) {
          this.memViewBase = val & 0xfff0;
          this.render();
        }
      });
    }

    // Inline memory byte quick-edit
    this.container.querySelectorAll("[data-mem-edit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const addr = Number(btn.dataset.memEdit);
        const cur = hex2(this.kit.cpu.readByte(addr));
        const input = window.prompt(`Enter new 2-digit hex byte for ${hex4(addr)}H:`, cur);
        if (input !== null) {
          const val = parseInt(input.trim(), 16);
          if (!Number.isNaN(val)) {
            this.kit.cpu.writeByte(addr, val & 0xff);
            this.render();
          }
        }
      });
    });

    // 8255 PPI base & ADC slider
    const ppiSelect = this.container.querySelector("#ppi-base-select");
    if (ppiSelect) {
      ppiSelect.addEventListener("change", (e) => {
        this.kit.cpu.ppi.setBasePort(Number(e.target.value));
        this.render();
      });
    }

    const adcSlider = this.container.querySelector("#kit-adc-slider");
    if (adcSlider) {
      adcSlider.addEventListener("input", (e) => {
        this.kit.cpu.ppi.setAnalogVoltage(parseFloat(e.target.value));
        const ro = this.container.querySelector("#kit-adc-readout");
        if (ro) {
          ro.textContent = `${this.kit.cpu.ppi.getAnalogVoltage().toFixed(2)}V → ${hex2(this.kit.cpu.ppi.analogInputByte)}H`;
        }
      });
    }

    // Walkthrough controls
    const wtPrev = this.container.querySelector("[data-action='wt-prev']");
    if (wtPrev) wtPrev.addEventListener("click", () => this.actions.stepWalkthrough(-1));

    const wtNext = this.container.querySelector("[data-action='wt-next']");
    if (wtNext) wtNext.addEventListener("click", () => this.actions.stepWalkthrough(1));

    const wtExit = this.container.querySelector("[data-action='wt-exit']");
    if (wtExit) wtExit.addEventListener("click", () => this.actions.exitWalkthrough());

    const wtPreload = this.container.querySelector("[data-action='wt-preload']");
    if (wtPreload) wtPreload.addEventListener("click", () => this.actions.preloadWalkthroughInputs());

    this.container.querySelectorAll("[data-wt-goto]").forEach((dot) => {
      dot.addEventListener("click", () => this.actions.gotoWalkthrough(Number(dot.dataset.wtGoto)));
    });

    const retGrade = this.container.querySelector("[data-action='return-and-grade']");
    if (retGrade) retGrade.addEventListener("click", () => this.actions.returnAndGradeTest());

    const dismissTb = this.container.querySelector("[data-action='dismiss-test-banner']");
    if (dismissTb) dismissTb.addEventListener("click", () => this.actions.dismissTestBanner());
  }

  escape(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}
