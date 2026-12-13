/**
 * SDA-8085-STA Trainer Kit Monitor & Keyboard Controller
 * Accurately replicates the Aliah University / ALS SDA-8085-STA procedure:
 * RESET -> A (Assembler) -> M (Memory) -> X (Register) -> G (Go/Execute) + Single Step.
 */

import { assembleInstruction, disassembleAt, hex2, hex4 } from "./assembler8085.js";

const REG_ORDER = ["A", "B", "C", "D", "E", "H", "L", "F", "SP", "PC"];

export const KIT_MODES = {
  IDLE: "IDLE",
  ASM_ADDR: "ASM_ADDR",
  ASM_MNEM: "ASM_MNEM",
  ASM_OPCODE: "ASM_OPCODE",
  MEM_ADDR: "MEM_ADDR",
  MEM_DATA: "MEM_DATA",
  REG_SELECT: "REG_SELECT",
  REG_DATA: "REG_DATA",
  GO_ADDR: "GO_ADDR",
  STEP_TRACE: "STEP_TRACE",
  ERROR: "ERROR",
};

export class KitSound {
  constructor() {
    this.enabled = false;
    this.ctx = null;
  }

  playTone(freq = 880, durationMs = 28, volume = 0.03) {
    if (!this.enabled || typeof window === "undefined") return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state === "suspended") this.ctx.resume();

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      gain.gain.value = volume;
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + durationMs / 1000);
    } catch {
      // Ignore audio restrictions in headless or muted browsers
    }
  }

  keyClick() { this.playTone(1040, 18, 0.02); }
  confirm() { this.playTone(1320, 45, 0.03); }
  error() { this.playTone(320, 110, 0.04); }
  done() {
    this.playTone(880, 45, 0.025);
    setTimeout(() => this.playTone(1320, 65, 0.025), 55);
  }
}

export class KitController {
  constructor(cpu, onChange = () => {}) {
    this.cpu = cpu;
    this.onChange = onChange;
    this.sound = new KitSound();

    this.mode = KIT_MODES.IDLE;
    this.inputBuffer = "";
    this.cursorAddr = 0x8000;
    this.lastProgramStart = 0x8000;
    this.lastAssembledBytes = [];
    this.lastAssembledText = "";
    this.activeRegIndex = 0;
    this.statusNote = "READY — Press A (Asm), M (Mem), X (Reg), or G (Go)";
    this.lastRunSummary = null;
    this.errorMsg = "";
    this.stepActive = false;
    this.assembledRanges = []; // { start, end } for Program Table view
  }

  notify() {
    this.onChange(this);
  }

  resetKit() {
    this.cpu.resetCPU();
    this.mode = KIT_MODES.IDLE;
    this.inputBuffer = "";
    this.errorMsg = "";
    this.stepActive = false;
    this.statusNote = "SYSTEM RESET — Display showing SDA-8085-STA";
    this.sound.confirm();
    this.notify();
  }

  handleCommand(cmd) {
    const key = cmd.toUpperCase();
    if (key === "RESET") {
      this.resetKit();
      return;
    }

    if (key === "ESC") {
      this.mode = KIT_MODES.IDLE;
      this.inputBuffer = "";
      this.errorMsg = "";
      this.stepActive = false;
      this.statusNote = "Returned to SDA-8085-STA monitor";
      this.sound.keyClick();
      this.notify();
      return;
    }

    // Mode entry triggers allowed from IDLE (or switching cleanly from monitor prompts)
    if (this.mode === KIT_MODES.IDLE || this.mode === KIT_MODES.ERROR) {
      if (key === "A") {
        this.mode = KIT_MODES.ASM_ADDR;
        this.inputBuffer = "";
        this.errorMsg = "";
        this.statusNote = "Assembler Mode: Type 4-digit start address, then press NEXT (,)";
        this.sound.keyClick();
        this.notify();
        return;
      }
      if (key === "M") {
        this.mode = KIT_MODES.MEM_ADDR;
        this.inputBuffer = "";
        this.errorMsg = "";
        this.statusNote = "Memory Mode: Type 4-digit memory address, then press NEXT (,)";
        this.sound.keyClick();
        this.notify();
        return;
      }
      if (key === "X") {
        this.mode = KIT_MODES.REG_SELECT;
        this.inputBuffer = "";
        this.errorMsg = "";
        this.statusNote = "Register Mode: Press A, B, C, D, E, H, L, F, S (SP), or P (PC)";
        this.sound.keyClick();
        this.notify();
        return;
      }
      if (key === "G") {
        this.mode = KIT_MODES.GO_ADDR;
        this.inputBuffer = "";
        this.errorMsg = "";
        this.statusNote = `Execute Mode: Type start address (e.g. ${hex4(this.lastProgramStart)}), then ENTER`;
        this.sound.keyClick();
        this.notify();
        return;
      }
      if (key === "STEP") {
        this.startOrAdvanceStep();
        return;
      }
    }

    // Active mode navigation keys
    if (key === "NEXT" || key === ",") {
      if (this.mode === KIT_MODES.ASM_MNEM) {
        // Comma is part of mnemonic operands like "MVI A, 90"
        this.inputBuffer += ",";
        this.sound.keyClick();
        this.notify();
        return;
      }
      this.handleNext();
      return;
    }

    if (key === "PREV" || key === "-") {
      if (this.mode === KIT_MODES.MEM_DATA) {
        this.commitMemoryEditIfAny();
        this.cursorAddr = (this.cursorAddr - 1) & 0xffff;
        this.inputBuffer = "";
        this.statusNote = `Stepped back to ${hex4(this.cursorAddr)}H`;
        this.sound.keyClick();
        this.notify();
        return;
      }
    }

    if (key === "ENTER") {
      this.handleEnter();
      return;
    }

    if (key === "BACKSPACE") {
      if (this.inputBuffer.length > 0) {
        this.inputBuffer = this.inputBuffer.slice(0, -1);
        this.errorMsg = "";
        this.sound.keyClick();
        this.notify();
      }
      return;
    }

    if (key === "STEP" && this.mode === KIT_MODES.STEP_TRACE) {
      this.startOrAdvanceStep();
      return;
    }

    // Otherwise treat single character or SPACE as text input
    this.handleCharacter(cmd);
  }

  handleCharacter(rawChar) {
    const ch = rawChar === "SPACE" ? " " : rawChar;

    // 4-hex address entry modes
    if (
      this.mode === KIT_MODES.ASM_ADDR ||
      this.mode === KIT_MODES.MEM_ADDR ||
      this.mode === KIT_MODES.GO_ADDR
    ) {
      const upper = ch.toUpperCase();
      if (/^[0-9A-F]$/.test(upper)) {
        if (this.inputBuffer.length < 4) {
          this.inputBuffer += upper;
        } else {
          // Shift left like a real 4-digit hex monitor buffer
          this.inputBuffer = this.inputBuffer.slice(1) + upper;
        }
        this.errorMsg = "";
        this.sound.keyClick();
        this.notify();
      }
      return;
    }

    // Memory data entry (2 hex digits)
    if (this.mode === KIT_MODES.MEM_DATA) {
      const upper = ch.toUpperCase();
      if (/^[0-9A-F]$/.test(upper)) {
        if (this.inputBuffer.length < 2) {
          this.inputBuffer += upper;
        } else {
          this.inputBuffer = this.inputBuffer.slice(1) + upper;
        }
        this.errorMsg = "";
        this.sound.keyClick();
        this.notify();
      }
      return;
    }

    // Register selection
    if (this.mode === KIT_MODES.REG_SELECT) {
      const upper = ch.toUpperCase();
      const map = {
        A: 0, B: 1, C: 2, D: 3, E: 4, H: 5, L: 6, F: 7, S: 8, P: 9,
      };
      if (Object.prototype.hasOwnProperty.call(map, upper)) {
        this.activeRegIndex = map[upper];
        this.mode = KIT_MODES.REG_DATA;
        this.inputBuffer = "";
        this.errorMsg = "";
        this.statusNote = `Viewing ${REG_ORDER[this.activeRegIndex]} — type hex to edit or press NEXT (,)`;
        this.sound.keyClick();
        this.notify();
      }
      return;
    }

    // Register data edit (2 hex digits for 8-bit, 4 for SP/PC)
    if (this.mode === KIT_MODES.REG_DATA) {
      const upper = ch.toUpperCase();
      const regName = REG_ORDER[this.activeRegIndex];
      const maxLen = regName === "SP" || regName === "PC" ? 4 : 2;
      if (/^[0-9A-F]$/.test(upper)) {
        if (this.inputBuffer.length < maxLen) {
          this.inputBuffer += upper;
        } else {
          this.inputBuffer = this.inputBuffer.slice(1) + upper;
        }
        this.sound.keyClick();
        this.notify();
      }
      return;
    }

    // Assembler mnemonic entry
    if (this.mode === KIT_MODES.ASM_MNEM) {
      if (ch.length === 1 && /^[A-Za-z0-9 ,;_]$/.test(ch)) {
        if (this.inputBuffer.length < 24) {
          this.inputBuffer += ch.toUpperCase();
          this.errorMsg = "";
          this.sound.keyClick();
          this.notify();
        }
      }
      return;
    }

    // Convenience: in ASM_OPCODE, pressing ENTER advances, or pressing a letter auto-advances and starts typing next instruction
    if (this.mode === KIT_MODES.ASM_OPCODE) {
      if (ch.length === 1 && /^[A-Za-z]$/.test(ch)) {
        this.cursorAddr = (this.cursorAddr + this.lastAssembledBytes.length) & 0xffff;
        this.mode = KIT_MODES.ASM_MNEM;
        this.inputBuffer = ch.toUpperCase();
        this.errorMsg = "";
        this.sound.keyClick();
        this.notify();
      }
    }
  }

  handleNext() {
    if (this.mode === KIT_MODES.ASM_ADDR) {
      const addr = this.parseAddressOrDefault(this.inputBuffer, this.lastProgramStart);
      this.cursorAddr = addr;
      this.lastProgramStart = addr;
      this.inputBuffer = "";
      this.errorMsg = "";
      this.mode = KIT_MODES.ASM_MNEM;
      this.statusNote = `Assembler at ${hex4(addr)}H: Type instruction (e.g. MVI A, 90) and press ENTER`;
      this.sound.confirm();
      this.notify();
      return;
    }

    if (this.mode === KIT_MODES.ASM_OPCODE) {
      this.cursorAddr = (this.cursorAddr + this.lastAssembledBytes.length) & 0xffff;
      this.inputBuffer = "";
      this.mode = KIT_MODES.ASM_MNEM;
      this.statusNote = `Next address ${hex4(this.cursorAddr)}H ready — type instruction or press ESC`;
      this.sound.keyClick();
      this.notify();
      return;
    }

    if (this.mode === KIT_MODES.MEM_ADDR) {
      const addr = this.parseAddressOrDefault(this.inputBuffer, 0x8200);
      this.cursorAddr = addr;
      this.inputBuffer = "";
      this.errorMsg = "";
      this.mode = KIT_MODES.MEM_DATA;
      this.statusNote = `Memory ${hex4(addr)}H: Type 2-digit hex to modify, or NEXT (,) for next location`;
      this.sound.confirm();
      this.notify();
      return;
    }

    if (this.mode === KIT_MODES.MEM_DATA) {
      this.commitMemoryEditIfAny();
      this.cursorAddr = (this.cursorAddr + 1) & 0xffff;
      this.inputBuffer = "";
      this.statusNote = `Memory ${hex4(this.cursorAddr)}H: Type new data or NEXT (,) — ESC when done`;
      this.sound.keyClick();
      this.notify();
      return;
    }

    if (this.mode === KIT_MODES.REG_DATA) {
      this.commitRegisterEditIfAny();
      this.activeRegIndex = (this.activeRegIndex + 1) % REG_ORDER.length;
      this.inputBuffer = "";
      this.statusNote = `Register ${REG_ORDER[this.activeRegIndex]} — press NEXT (,) for next or ESC to exit`;
      this.sound.keyClick();
      this.notify();
    }
  }

  handleEnter() {
    if (this.mode === KIT_MODES.ASM_ADDR) {
      // Allow ENTER on address too for smooth usability
      this.handleNext();
      return;
    }

    if (this.mode === KIT_MODES.ASM_MNEM) {
      const text = this.inputBuffer.trim();
      if (!text) {
        this.errorMsg = "Type an 8085 instruction (e.g. MVI A, 90 or HLT)";
        this.sound.error();
        this.notify();
        return;
      }
      const res = assembleInstruction(text);
      if (res.error) {
        this.errorMsg = res.error;
        this.sound.error();
        this.notify();
        return;
      }
      if (res.unresolvedLabel) {
        this.errorMsg = `In Kit Line-Assembler, enter hex address instead of label '${res.unresolvedLabel}'.`;
        this.sound.error();
        this.notify();
        return;
      }

      // Write machine bytes into CPU memory
      for (let i = 0; i < res.bytes.length; i++) {
        this.cpu.writeByte((this.cursorAddr + i) & 0xffff, res.bytes[i]);
      }
      this.lastAssembledBytes = res.bytes;
      this.lastAssembledText = res.operandStr ? `${res.mnemonic} ${res.operandStr}` : res.mnemonic;
      this.trackAssembledRange(this.cursorAddr, res.bytes.length);
      this.mode = KIT_MODES.ASM_OPCODE;
      this.inputBuffer = "";
      this.errorMsg = "";
      this.statusNote = `Assembled ${this.lastAssembledText} -> ${res.bytes.map(hex2).join(" ")} (Press ENTER for next address)`;
      this.sound.confirm();
      this.notify();
      return;
    }

    if (this.mode === KIT_MODES.ASM_OPCODE) {
      this.cursorAddr = (this.cursorAddr + this.lastAssembledBytes.length) & 0xffff;
      this.mode = KIT_MODES.ASM_MNEM;
      this.inputBuffer = "";
      this.statusNote = `Address ${hex4(this.cursorAddr)}H: Type next instruction or press ESC to finish`;
      this.sound.keyClick();
      this.notify();
      return;
    }

    if (this.mode === KIT_MODES.MEM_ADDR) {
      this.handleNext();
      return;
    }

    if (this.mode === KIT_MODES.MEM_DATA) {
      const wrote = this.commitMemoryEditIfAny();
      this.inputBuffer = "";
      this.statusNote = wrote
        ? `Saved ${hex2(this.cpu.readByte(this.cursorAddr))}H at ${hex4(this.cursorAddr)}H (Press NEXT , or ESC)`
        : `Memory ${hex4(this.cursorAddr)}H unchanged (Press NEXT , or ESC)`;
      this.sound.confirm();
      this.notify();
      return;
    }

    if (this.mode === KIT_MODES.REG_DATA) {
      this.commitRegisterEditIfAny();
      this.inputBuffer = "";
      this.statusNote = `Updated ${REG_ORDER[this.activeRegIndex]} (Press NEXT , or ESC)`;
      this.sound.confirm();
      this.notify();
      return;
    }

    if (this.mode === KIT_MODES.GO_ADDR) {
      const startAddr = this.parseAddressOrDefault(this.inputBuffer, this.lastProgramStart);
      this.lastProgramStart = startAddr;
      this.executeProgram(startAddr);
      return;
    }

    if (this.mode === KIT_MODES.STEP_TRACE) {
      this.startOrAdvanceStep();
    }
  }

  executeProgram(startAddr) {
    const result = this.cpu.run(startAddr);
    this.lastRunSummary = {
      ...result,
      startAddr,
      timestamp: Date.now(),
    };
    this.inputBuffer = "";
    this.stepActive = false;

    if (result.ok) {
      this.mode = KIT_MODES.IDLE;
      this.errorMsg = "";
      this.statusNote = `Executed from ${hex4(startAddr)}H (${result.instructions} inst, ${result.tStates} T-states). Returned to SDA-8085-STA.`;
      this.sound.done();
    } else {
      this.mode = KIT_MODES.ERROR;
      this.errorMsg = result.message;
      this.statusNote = result.message;
      this.sound.error();
    }
    this.notify();
    return result;
  }

  startOrAdvanceStep() {
    if (this.mode !== KIT_MODES.STEP_TRACE) {
      const addr = this.mode === KIT_MODES.GO_ADDR && this.inputBuffer
        ? this.parseAddressOrDefault(this.inputBuffer, this.lastProgramStart)
        : this.lastProgramStart;
      this.cpu.resetCPU();
      this.cpu.PC = addr;
      this.cpu.ppi.dacHistory = [];
      this.mode = KIT_MODES.STEP_TRACE;
      this.stepActive = true;
      this.inputBuffer = "";
      const nextInst = disassembleAt(this.cpu.memory, this.cpu.PC);
      this.statusNote = `Single-Step ready at ${hex4(this.cpu.PC)}H -> ${nextInst.text}. Press STEP again.`;
      this.sound.keyClick();
      this.notify();
      return;
    }

    if (this.cpu.halted) {
      this.mode = KIT_MODES.IDLE;
      this.stepActive = false;
      this.statusNote = `Program halted cleanly (${this.cpu.instructionsExecuted} instructions, ${this.cpu.tStates} T-states).`;
      this.sound.done();
      this.notify();
      return;
    }

    const stepRes = this.cpu.step();
    const upcoming = disassembleAt(this.cpu.memory, this.cpu.PC);
    if (stepRes.halted) {
      this.statusNote = `Executed HLT at ${hex4(stepRes.pcBefore)}H — Press STEP or ESC to return to SDA-8085-STA.`;
      this.sound.done();
    } else {
      this.statusNote = `Executed @ ${hex4(stepRes.pcBefore)}H | Next: ${hex4(this.cpu.PC)}H ${upcoming.text}`;
      this.sound.keyClick();
    }
    this.notify();
  }

  parseAddressOrDefault(buf, fallback) {
    if (!buf) return fallback & 0xffff;
    const val = parseInt(buf, 16);
    return Number.isNaN(val) ? fallback & 0xffff : val & 0xffff;
  }

  commitMemoryEditIfAny() {
    if (!this.inputBuffer) return false;
    const val = parseInt(this.inputBuffer, 16);
    if (!Number.isNaN(val)) {
      this.cpu.writeByte(this.cursorAddr, val & 0xff);
      return true;
    }
    return false;
  }

  commitRegisterEditIfAny() {
    if (!this.inputBuffer) return false;
    const val = parseInt(this.inputBuffer, 16);
    if (Number.isNaN(val)) return false;
    const reg = REG_ORDER[this.activeRegIndex];
    switch (reg) {
      case "A": this.cpu.A = val & 0xff; break;
      case "B": this.cpu.B = val & 0xff; break;
      case "C": this.cpu.C = val & 0xff; break;
      case "D": this.cpu.D = val & 0xff; break;
      case "E": this.cpu.E = val & 0xff; break;
      case "H": this.cpu.H = val & 0xff; break;
      case "L": this.cpu.L = val & 0xff; break;
      case "F": this.cpu.setF(val & 0xff); break;
      case "SP": this.cpu.SP = val & 0xffff; break;
      case "PC": this.cpu.PC = val & 0xffff; break;
    }
    return true;
  }

  getRegValue(regName) {
    switch (regName) {
      case "A": return hex2(this.cpu.A);
      case "B": return hex2(this.cpu.B);
      case "C": return hex2(this.cpu.C);
      case "D": return hex2(this.cpu.D);
      case "E": return hex2(this.cpu.E);
      case "H": return hex2(this.cpu.H);
      case "L": return hex2(this.cpu.L);
      case "F": return hex2(this.cpu.getF());
      case "SP": return hex4(this.cpu.SP);
      case "PC": return hex4(this.cpu.PC);
      default: return "00";
    }
  }

  trackAssembledRange(addr, len) {
    // Keep track of program start for disassembly table
    if (this.assembledRanges.length === 0) {
      this.assembledRanges.push({ start: addr, end: (addr + len) & 0xffff });
      return;
    }
    const last = this.assembledRanges[this.assembledRanges.length - 1];
    if (addr === last.end) {
      last.end = (addr + len) & 0xffff;
    } else if (addr < this.lastProgramStart || addr > last.end + 16) {
      this.assembledRanges.push({ start: addr, end: (addr + len) & 0xffff });
    } else {
      last.end = Math.max(last.end, (addr + len) & 0xffff);
    }
  }

  /**
   * Computes authentic 16x2 LCD lines mirroring the SDA-8085-STA kit.
   */
  getDisplayLines() {
    switch (this.mode) {
      case KIT_MODES.IDLE:
        return {
          line1: "SDA-8085-STA",
          line2: this.lastRunSummary && this.lastRunSummary.ok
            ? `OK ${hex4(this.lastRunSummary.startAddr)} ${this.lastRunSummary.tStates}T`
            : "READY  A M X G",
          badge: "MONITOR",
        };
      case KIT_MODES.ASM_ADDR:
        return {
          line1: "ASSEMBLER ADDR:",
          line2: `${this.inputBuffer.padEnd(4, "_")}  [NEXT (,)]`,
          badge: "ASM",
        };
      case KIT_MODES.ASM_MNEM:
        return {
          line1: `${hex4(this.cursorAddr)}:`,
          line2: this.errorMsg
            ? `ERR! ${this.inputBuffer || "..."}`
            : `${this.inputBuffer || ""}_`,
          badge: "ASM",
        };
      case KIT_MODES.ASM_OPCODE:
        return {
          line1: `${hex4(this.cursorAddr)}: ${this.lastAssembledText}`,
          line2: `OP: ${this.lastAssembledBytes.map(hex2).join(" ")}  [ENT]`,
          badge: "OPCODE",
        };
      case KIT_MODES.MEM_ADDR:
        return {
          line1: "MEMORY ADDR:",
          line2: `${this.inputBuffer.padEnd(4, "_")}  [NEXT (,)]`,
          badge: "MEM",
        };
      case KIT_MODES.MEM_DATA: {
        const cur = hex2(this.cpu.readByte(this.cursorAddr));
        const edit = this.inputBuffer ? ` -> ${this.inputBuffer.padEnd(2, "_")}` : "";
        return {
          line1: `${hex4(this.cursorAddr)} : ${cur}${edit}`,
          line2: "NEXT(,) PREV(-) ESC",
          badge: "MEM",
        };
      }
      case KIT_MODES.REG_SELECT:
        return {
          line1: "WHICH REGISTER?",
          line2: "A B C D E H L F S P",
          badge: "REG",
        };
      case KIT_MODES.REG_DATA: {
        const reg = REG_ORDER[this.activeRegIndex];
        const cur = this.getRegValue(reg);
        const edit = this.inputBuffer ? ` -> ${this.inputBuffer}` : "";
        const flagInfo = reg === "F"
          ? `S${this.cpu.flags.S} Z${this.cpu.flags.Z} A${this.cpu.flags.AC} P${this.cpu.flags.P} C${this.cpu.flags.CY}`
          : "NEXT(,) TO CYCLE";
        return {
          line1: `REG ${reg} = ${cur}${edit}`,
          line2: flagInfo,
          badge: "REG",
        };
      }
      case KIT_MODES.GO_ADDR:
        return {
          line1: "GO EXEC ADDR:",
          line2: `${(this.inputBuffer || "").padEnd(4, "_")}  [ENTER]`,
          badge: "GO",
        };
      case KIT_MODES.STEP_TRACE: {
        const nextInst = this.cpu.halted
          ? "HALTED [ESC]"
          : disassembleAt(this.cpu.memory, this.cpu.PC).text;
        return {
          line1: `PC:${hex4(this.cpu.PC)} A:${hex2(this.cpu.A)}`,
          line2: `> ${nextInst}`,
          badge: "STEP",
        };
      }
      case KIT_MODES.ERROR:
        return {
          line1: "EXECUTION HALTED",
          line2: "TIMEOUT [RESET/ESC]",
          badge: "ERR",
        };
      default:
        return { line1: "SDA-8085-STA", line2: "READY", badge: "MON" };
    }
  }

  /**
   * Returns contextual guidance for Guided Mode.
   */
  getCoachTip() {
    switch (this.mode) {
      case KIT_MODES.IDLE:
        return "Press A to enter instructions, M to enter/check memory bytes, X to inspect registers, or G to run a program.";
      case KIT_MODES.ASM_ADDR:
        return `Type a 4-digit hex start address (e.g. ${hex4(this.lastProgramStart)}), then press NEXT (,).`;
      case KIT_MODES.ASM_MNEM:
        return this.errorMsg
          ? `Fix syntax: ${this.errorMsg}`
          : `Type an 8085 mnemonic (e.g. MVI A, 90 or HLT) and press ENTER. Press ESC when finished.`;
      case KIT_MODES.ASM_OPCODE:
        return `Kit generated opcode ${this.lastAssembledBytes.map(hex2).join(" ")}. Note it down for your lab table, then press ENTER for address ${hex4((this.cursorAddr + this.lastAssembledBytes.length) & 0xffff)}H (or ESC to exit).`;
      case KIT_MODES.MEM_ADDR:
        return "Type the 4-digit hex memory address (e.g. 8200 or 8500), then press NEXT (,).";
      case KIT_MODES.MEM_DATA:
        return `Currently viewing ${hex4(this.cursorAddr)}H (${hex2(this.cpu.readByte(this.cursorAddr))}H). Type 2 hex digits to edit, press NEXT (,) for ${hex4((this.cursorAddr + 1) & 0xffff)}H, or ESC to finish.`;
      case KIT_MODES.REG_SELECT:
        return "Press the register key to inspect: A, B, C, D, E, H, L, F (Flags), S (SP), or P (PC).";
      case KIT_MODES.REG_DATA:
        return `Inspecting ${REG_ORDER[this.activeRegIndex]}. Press NEXT (,) to step to the next register, or ESC to return.`;
      case KIT_MODES.GO_ADDR:
        return `Type your program's start address (e.g. ${hex4(this.lastProgramStart)}) and press ENTER to execute!`;
      case KIT_MODES.STEP_TRACE:
        return "Single-Step mode: Press STEP again to run the highlighted instruction and watch registers/flags update.";
      case KIT_MODES.ERROR:
        return `${this.errorMsg} Press RESET or ESC to return to the monitor.`;
      default:
        return "";
    }
  }
}
