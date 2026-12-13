/**
 * Main Application Entry & State Coordinator
 * Connects CPU8085, KitController, KitView, LabsView, Quick Reference Modal,
 * physical keyboard routing, and localStorage progress persistence.
 */

import { CPU8085 } from "./core/cpu8085.js";
import { KitController } from "./core/kitController.js";
import { hex4 } from "./core/assembler8085.js";
import { KitView } from "./ui/kitView.js";
import { LabsView } from "./ui/labsView.js";
import { getExperimentById } from "./data/experiments.js";

const STORAGE_KEY = "sda8085_lab_trainer_v2";
const LEGACY_STORAGE_KEY = "sda8085_lab_trainer_v1";

function remapLegacyExperimentId(id) {
  const match = /^9\.(\d+)$/.exec(id || "");
  if (!match) return id;
  const number = Number(match[1]);
  return number >= 2 ? `9.${number + 1}` : id;
}

function loadPersistedState() {
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current) return JSON.parse(current);

    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacy) return {};
    const state = JSON.parse(legacy);
    const migrated = {
      ...state,
      selectedExpId: remapLegacyExperimentId(state.selectedExpId),
      completed: Object.fromEntries(
        Object.entries(state.completed || {}).map(([id, completed]) => [remapLegacyExperimentId(id), completed])
      ),
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
    } catch {
      // Keep the migrated state available in memory if storage is unavailable.
    }
    return migrated;
  } catch {
    return {};
  }
}

function savePersistedState(state) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        completed: state.completed,
        selectedExpId: state.selectedExpId,
        theme: state.theme,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

const persisted = loadPersistedState();

const state = {
  activeWorkspace: "kit", // "kit" | "labs"
  examMode: false,
  selectedExpId: persisted.selectedExpId || "1.1",
  completed: persisted.completed || {},
  theme: persisted.theme || "dark",
  activeWalkthrough: null,
  activeTestBanner: null,
  refModalOpen: false,
};

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const icon = document.getElementById("theme-icon");
  if (icon) icon.textContent = theme === "dark" ? "☀️" : "🌙";
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", theme === "dark" ? "#090d16" : "#f8fafc");
}
applyTheme(state.theme);

const cpu = new CPU8085();
const kit = new KitController(cpu, () => {
  if (state.activeWorkspace === "kit") {
    kitView.render();
  }
});

const kitContainer = document.getElementById("view-kit");
const labsContainer = document.getElementById("view-labs");
const refModalContainer = document.getElementById("ref-modal-root");

const actions = {
  setWorkspace(ws) {
    state.activeWorkspace = ws;
    document.querySelectorAll("[data-nav-ws]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.navWs === ws);
    });
    kitContainer.hidden = ws !== "kit";
    labsContainer.hidden = ws !== "labs";
    if (ws === "kit") kitView.render();
    else labsView.render();
  },

  setExamMode(isExam) {
    state.examMode = Boolean(isExam);
    kitView.render();
  },

  markCompleted(expId) {
    state.completed[expId] = true;
    savePersistedState(state);
  },

  startWalkthrough(wt) {
    state.activeWalkthrough = wt;
    state.activeTestBanner = null;
    state.examMode = false;
    kit.resetKit();
    kit.lastProgramStart = wt.startAddress;
    this.setWorkspace("kit");
  },

  preloadWalkthroughInputs() {
    const wt = state.activeWalkthrough;
    if (!wt) return;
    for (const [k, v] of Object.entries(wt.sampleInputs || {})) {
      if (k === "analogVolts") {
        cpu.ppi.setAnalogVoltage(v);
      } else {
        cpu.writeByte(parseInt(k, 16), v);
      }
    }
    const keys = Object.keys(wt.sampleInputs || {}).filter((k) => k !== "analogVolts");
    if (keys.length > 0) {
      kitView.setMemoryPage(parseInt(keys[0], 16));
      kitView.setInspectorTab("mem");
    }
    kit.statusNote = "Sample inputs pre-loaded into RAM! Ready for Assembler (A).";
    kitView.render();
  },

  stepWalkthrough(delta) {
    const wt = state.activeWalkthrough;
    if (!wt) return;
    const next = wt.stepIndex + delta;
    if (next >= wt.steps.length) {
      const expId = wt.expId;
      state.activeWalkthrough = null;
      labsView.selectExperiment(expId, "test");
      this.setWorkspace("labs");
      return;
    }
    if (next >= 0) {
      wt.stepIndex = next;
      kitView.render();
    }
  },

  gotoWalkthrough(idx) {
    const wt = state.activeWalkthrough;
    if (!wt) return;
    if (idx >= 0 && idx < wt.steps.length) {
      wt.stepIndex = idx;
      kitView.render();
    }
  },

  exitWalkthrough() {
    state.activeWalkthrough = null;
    kitView.render();
  },

  preloadExperimentIntoKit(exp, assembled) {
    cpu.resetCPU();
    for (const [k, v] of Object.entries(exp.sampleInputs || {})) {
      if (k === "analogVolts") cpu.ppi.setAnalogVoltage(v);
      else cpu.writeByte(parseInt(k, 16), v);
    }
    if (assembled && assembled.ok) {
      for (const chunk of assembled.chunks) {
        chunk.bytes.forEach((b, i) => cpu.writeByte(chunk.addr + i, b));
      }
      kit.lastProgramStart = assembled.startAddress;
    }
    state.activeWalkthrough = null;
    state.activeTestBanner = null;
    state.examMode = false;
    kit.statusNote = `Loaded ${exp.expCode} at ${hex4(exp.startAddress)}H. Press G ${hex4(exp.startAddress)} ENTER to execute!`;
    kitView.setInspectorTab(exp.id.startsWith("8.") ? "io" : "prog");
    this.setWorkspace("kit");
  },

  openKitForTest(exp, challenge) {
    cpu.resetCPU();
    cpu.clearMemory();
    for (const [k, v] of Object.entries(challenge.inputs || {})) {
      cpu.writeByte(parseInt(k, 16), v);
    }
    if (challenge.targetVolts !== undefined) {
      cpu.ppi.setAnalogVoltage(challenge.targetVolts);
    }
    kit.resetKit();
    kit.lastProgramStart = exp.startAddress;
    state.activeWalkthrough = null;
    state.activeTestBanner = {
      expId: exp.id,
      expCode: exp.expCode,
      label: challenge.label,
      startAddress: exp.startAddress,
    };
    state.examMode = !exp.id.startsWith("8."); // Keep 8255 CRO/ADC accessible for Assignment 8
    this.setWorkspace("kit");
  },

  returnAndGradeTest() {
    const tb = state.activeTestBanner;
    if (!tb) return;
    const found = getExperimentById(tb.expId);
    if (found) {
      const ch = labsView.challenges[tb.expId] || found.exp.generateChallenge(cpu);
      labsView.challenges[tb.expId] = ch;
      const res = found.exp.grade(cpu, ch);
      labsView.gradeResults[tb.expId] = res;
      if (res.passed) {
        this.markCompleted(tb.expId);
      }
      state.activeTestBanner = null;
      labsView.selectExperiment(tb.expId, "test");
      this.setWorkspace("labs");
    }
  },

  dismissTestBanner() {
    state.activeTestBanner = null;
    kitView.render();
  },
};

const kitView = new KitView(kitContainer, kit, state, actions);
const labsView = new LabsView(labsContainer, kit, state, actions);

// Header workspace nav
document.querySelectorAll("[data-nav-ws]").forEach((btn) => {
  btn.addEventListener("click", () => actions.setWorkspace(btn.dataset.navWs));
});

// 8085 Quick Instruction Reference Modal
function renderRefModal() {
  if (!state.refModalOpen) {
    refModalContainer.innerHTML = "";
    return;
  }
  refModalContainer.innerHTML = `
    <div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="8085 Instruction Set Reference">
      <div class="modal-card wide-modal">
        <div class="modal-header">
          <h3>8085 Quick Instruction Reference (Manual pp. 6–8)</h3>
          <button type="button" class="btn-tiny" id="close-ref-modal">✕</button>
        </div>
        <div class="ref-grid">
          <div>
            <h4>Data Transfer</h4>
            <ul>
              <li><code>MOV Rd, Rs</code> — Copy register/M to register/M</li>
              <li><code>MVI R, 8bit</code> — Load immediate 8-bit hex</li>
              <li><code>LXI Rp, 16bit</code> — Load B/D/H/SP 16-bit pair</li>
              <li><code>LDA addr</code> / <code>STA addr</code> — Direct A ↔ RAM</li>
              <li><code>LHLD addr</code> / <code>SHLD addr</code> — Direct HL ↔ RAM</li>
              <li><code>LDAX B/D</code> / <code>STAX B/D</code> — Indirect A ↔ [RP]</li>
              <li><code>XCHG</code> — Exchange HL ↔ DE</li>
              <li><code>PUSH</code> / <code>POP</code> — Stack B, D, H, PSW</li>
              <li><code>IN port</code> / <code>OUT port</code> — I/O read/write</li>
            </ul>
          </div>
          <div>
            <h4>Arithmetic &amp; Logic</h4>
            <ul>
              <li><code>ADD R</code> / <code>ADC R</code> / <code>ADI d8</code> — Add to A</li>
              <li><code>SUB R</code> / <code>SBB R</code> / <code>SUI d8</code> — Subtract from A</li>
              <li><code>DAD Rp</code> — HL = HL + Rp (sets CY)</li>
              <li><code>INR R</code> / <code>DCR R</code> — +1 / -1 (no CY change)</li>
              <li><code>INX Rp</code> / <code>DCX Rp</code> — 16-bit +1 / -1</li>
              <li><code>DAA</code> — Decimal adjust A after BCD add</li>
              <li><code>CMP R</code> / <code>CPI d8</code> — Compare (Z=1 eq, CY=1 less)</li>
              <li><code>ANA</code> / <code>ANI</code>, <code>ORA</code> / <code>ORI</code>, <code>XRA</code> / <code>XRI</code></li>
              <li><code>RLC</code>, <code>RRC</code>, <code>RAL</code>, <code>RAR</code>, <code>CMA</code>, <code>CMC</code>, <code>STC</code></li>
            </ul>
          </div>
          <div>
            <h4>Branching &amp; Control</h4>
            <ul>
              <li><code>JMP addr</code> — Unconditional jump</li>
              <li><code>JZ</code> / <code>JNZ addr</code> — Jump Zero / Not Zero</li>
              <li><code>JC</code> / <code>JNC addr</code> — Jump Carry / No Carry</li>
              <li><code>JP</code> / <code>JM addr</code> — Jump Plus (S=0) / Minus (S=1)</li>
              <li><code>JPE</code> / <code>JPO addr</code> — Parity Even / Odd</li>
              <li><code>CALL addr</code> / <code>RET</code> — Subroutine call &amp; return</li>
              <li><code>HLT</code> (or <code>RST 1</code>) — Halt / Monitor return</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  `;
  document.getElementById("close-ref-modal").addEventListener("click", () => {
    state.refModalOpen = false;
    renderRefModal();
  });
}

document.getElementById("open-ref-btn").addEventListener("click", () => {
  state.refModalOpen = !state.refModalOpen;
  renderRefModal();
});

document.getElementById("toggle-theme-btn").addEventListener("click", () => {
  state.theme = state.theme === "dark" ? "light" : "dark";
  applyTheme(state.theme);
  savePersistedState(state);
});

// Physical Keyboard listener for seamless Trainer Kit typing
window.addEventListener("keydown", (e) => {
  if (state.activeWorkspace !== "kit") return;
  if (kitView.batchModalOpen || state.refModalOpen) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

  let cmd = null;
  if (e.key === "Enter") cmd = "ENTER";
  else if (e.key === "Escape") cmd = "ESC";
  else if (e.key === "Backspace") cmd = "BACKSPACE";
  else if (e.key === ",") cmd = "NEXT";
  else if (e.key === "-") cmd = "PREV";
  else if (e.key === " ") cmd = "SPACE";
  else if (/^[a-zA-Z0-9]$/.test(e.key)) cmd = e.key.toUpperCase();

  if (cmd) {
    e.preventDefault();
    kit.handleCommand(cmd);
    if (cmd === "NEXT") {
      kitView.flashKey("NEXT");
      kitView.flashKey(",");
    } else {
      kitView.flashKey(cmd);
    }
  }
});

// Initial Render
actions.setWorkspace("kit");
