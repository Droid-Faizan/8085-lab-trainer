/**
 * Intel 8085 Microprocessor Core Emulator
 * Accurate 246-opcode execution, flag arithmetic (S, Z, AC, P, CY),
 * 64KB memory space, T-state timing, and 8255 PPI I/O bus support.
 */

export const FLAG_MASKS = {
  S: 0x80,
  Z: 0x40,
  AC: 0x10,
  P: 0x04,
  CY: 0x01,
};

const PARITY_TABLE = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  let ones = 0;
  let v = i;
  while (v) {
    ones += v & 1;
    v >>= 1;
  }
  PARITY_TABLE[i] = ones % 2 === 0 ? 1 : 0; // 1 = Even parity
}

export class PPI8255 {
  constructor(basePort = 0x00) {
    this.basePort = basePort & 0xfc;
    this.reset();
  }

  reset() {
    this.portA = 0x00;
    this.portB = 0x00;
    this.portC = 0x00;
    this.control = 0x9b; // Default all ports input on reset
    this.dacHistory = []; // { tState, value, port }
    this.analogInputByte = 0x80; // 2.50V default (0x00 - 0xFF)
    this.socState = 0;
    this.eocReady = 1;
    this.adcConversionRemaining = 0;
  }

  setBasePort(basePort) {
    this.basePort = basePort & 0xfc;
  }

  setAnalogVoltage(volts) {
    const clamped = Math.max(0, Math.min(5, Number(volts) || 0));
    this.analogInputByte = Math.round((clamped / 5) * 255) & 0xff;
  }

  getAnalogVoltage() {
    return (this.analogInputByte / 255) * 5;
  }

  handlesPort(port) {
    const p = port & 0xff;
    return p >= this.basePort && p <= this.basePort + 3;
  }

  readPort(port) {
    const offset = (port & 0xff) - this.basePort;
    if (offset === 0) {
      // Port A: if configured as input (bit 4 of control == 1), return ADC data
      const portAIsInput = (this.control & 0x10) !== 0;
      return portAIsInput ? this.analogInputByte : this.portA;
    }
    if (offset === 1) {
      const portBIsInput = (this.control & 0x02) !== 0;
      return portBIsInput ? this.analogInputByte : this.portB;
    }
    if (offset === 2) {
      // Port C: upper/lower nibbles reflect EOC status when configured as input
      const upperInput = (this.control & 0x08) !== 0;
      const lowerInput = (this.control & 0x01) !== 0;
      let val = this.portC;
      if (upperInput) {
        // Bit 7 (PC7) = EOC, Bit 4 = EOC mirror for lab versatility
        val = (val & 0x0f) | (this.eocReady ? 0x90 : 0x00);
      }
      if (lowerInput) {
        // Bit 0 (PC0) = EOC mirror when lower port C is input
        val = (val & 0xf0) | (this.eocReady ? 0x01 : 0x00);
      }
      return val & 0xff;
    }
    if (offset === 3) {
      return this.control;
    }
    return 0xff;
  }

  writePort(port, value, tStates = 0) {
    const byte = value & 0xff;
    const offset = (port & 0xff) - this.basePort;

    if (offset === 0) {
      this.portA = byte;
      if ((this.control & 0x10) === 0) {
        this.recordDac(tStates, byte, "A");
      }
    } else if (offset === 1) {
      this.portB = byte;
      if ((this.control & 0x02) === 0) {
        this.recordDac(tStates, byte, "B");
      }
    } else if (offset === 2) {
      const prev = this.portC;
      this.portC = byte;
      // Detect SOC edge (bit 0 or bit 4 rising or high->low trigger)
      const socBit = (byte & 0x01) || (byte & 0x10);
      const prevSoc = (prev & 0x01) || (prev & 0x10);
      if (socBit && !prevSoc) {
        this.eocReady = 0;
        this.adcConversionRemaining = 2; // Ready after 2 instructions
      } else if (!socBit && prevSoc) {
        this.eocReady = 1;
        this.adcConversionRemaining = 0;
      }
    } else if (offset === 3) {
      if ((byte & 0x80) !== 0) {
        // Mode set control word
        this.control = byte;
      } else {
        // Bit Set/Reset (BSR) mode on Port C
        const bit = (byte >> 1) & 0x07;
        const set = byte & 0x01;
        const prev = this.portC;
        if (set) {
          this.portC |= 1 << bit;
        } else {
          this.portC &= ~(1 << bit) & 0xff;
        }
        if (bit === 0 || bit === 4) {
          if (set && !(prev & (1 << bit))) {
            this.eocReady = 0;
            this.adcConversionRemaining = 2;
          } else if (!set) {
            this.eocReady = 1;
            this.adcConversionRemaining = 0;
          }
        }
      }
    }
  }

  tickInstruction() {
    if (this.adcConversionRemaining > 0) {
      this.adcConversionRemaining -= 1;
      if (this.adcConversionRemaining === 0) {
        this.eocReady = 1;
      }
    }
  }

  recordDac(tState, value, port) {
    if (this.dacHistory.length >= 4000) {
      this.dacHistory.shift();
    }
    this.dacHistory.push({ tState, value: value & 0xff, port });
  }
}

export class CPU8085 {
  constructor() {
    this.memory = new Uint8Array(65536);
    this.ppi = new PPI8255(0x00);
    this.ioPorts = new Uint8Array(256);
    this.monitorReturnVectors = new Set([1, 5]); // RST 1 / RST 5 act as kit return if unmapped
    this.resetCPU();
  }

  resetCPU() {
    this.A = 0x00;
    this.B = 0x00;
    this.C = 0x00;
    this.D = 0x00;
    this.E = 0x00;
    this.H = 0x00;
    this.L = 0x00;
    this.SP = 0xfffe;
    this.PC = 0x8000;
    this.flags = { S: 0, Z: 0, AC: 0, P: 0, CY: 0 };
    this.halted = false;
    this.interruptsEnabled = false;
    this.tStates = 0;
    this.instructionsExecuted = 0;
    this.lastError = null;
  }

  clearMemory() {
    this.memory.fill(0x00);
    this.ppi.reset();
    this.ioPorts.fill(0x00);
  }

  getF() {
    return (
      (this.flags.S ? FLAG_MASKS.S : 0) |
      (this.flags.Z ? FLAG_MASKS.Z : 0) |
      (this.flags.AC ? FLAG_MASKS.AC : 0) |
      (this.flags.P ? FLAG_MASKS.P : 0) |
      (this.flags.CY ? FLAG_MASKS.CY : 0)
    );
  }

  setF(val) {
    this.flags.S = (val & FLAG_MASKS.S) !== 0 ? 1 : 0;
    this.flags.Z = (val & FLAG_MASKS.Z) !== 0 ? 1 : 0;
    this.flags.AC = (val & FLAG_MASKS.AC) !== 0 ? 1 : 0;
    this.flags.P = (val & FLAG_MASKS.P) !== 0 ? 1 : 0;
    this.flags.CY = (val & FLAG_MASKS.CY) !== 0 ? 1 : 0;
  }

  readByte(addr) {
    return this.memory[addr & 0xffff];
  }

  writeByte(addr, val) {
    this.memory[addr & 0xffff] = val & 0xff;
  }

  readWord(addr) {
    const low = this.readByte(addr);
    const high = this.readByte((addr + 1) & 0xffff);
    return (high << 8) | low;
  }

  writeWord(addr, val) {
    this.writeByte(addr, val & 0xff);
    this.writeByte((addr + 1) & 0xffff, (val >> 8) & 0xff);
  }

  getHL() {
    return (this.H << 8) | this.L;
  }

  setHL(val) {
    this.H = (val >> 8) & 0xff;
    this.L = val & 0xff;
  }

  getBC() {
    return (this.B << 8) | this.C;
  }

  setBC(val) {
    this.B = (val >> 8) & 0xff;
    this.C = val & 0xff;
  }

  getDE() {
    return (this.D << 8) | this.E;
  }

  setDE(val) {
    this.D = (val >> 8) & 0xff;
    this.E = val & 0xff;
  }

  getRegByCode(code) {
    switch (code & 7) {
      case 0: return this.B;
      case 1: return this.C;
      case 2: return this.D;
      case 3: return this.E;
      case 4: return this.H;
      case 5: return this.L;
      case 6: return this.readByte(this.getHL());
      case 7: return this.A;
      default: return 0;
    }
  }

  setRegByCode(code, val) {
    const byte = val & 0xff;
    switch (code & 7) {
      case 0: this.B = byte; break;
      case 1: this.C = byte; break;
      case 2: this.D = byte; break;
      case 3: this.E = byte; break;
      case 4: this.H = byte; break;
      case 5: this.L = byte; break;
      case 6: this.writeByte(this.getHL(), byte); break;
      case 7: this.A = byte; break;
    }
  }

  getRP(rpCode, allowPSW = false) {
    switch (rpCode & 3) {
      case 0: return this.getBC();
      case 1: return this.getDE();
      case 2: return this.getHL();
      case 3: return allowPSW ? ((this.A << 8) | this.getF()) : this.SP;
      default: return 0;
    }
  }

  setRP(rpCode, val, allowPSW = false) {
    const word = val & 0xffff;
    switch (rpCode & 3) {
      case 0: this.setBC(word); break;
      case 1: this.setDE(word); break;
      case 2: this.setHL(word); break;
      case 3:
        if (allowPSW) {
          this.A = (word >> 8) & 0xff;
          this.setF(word & 0xff);
        } else {
          this.SP = word;
        }
        break;
    }
  }

  updateSZP(val) {
    const byte = val & 0xff;
    this.flags.S = (byte & 0x80) !== 0 ? 1 : 0;
    this.flags.Z = byte === 0 ? 1 : 0;
    this.flags.P = PARITY_TABLE[byte];
  }

  addByte(val, carryIn = 0) {
    const a = this.A;
    const b = val & 0xff;
    const sum = a + b + carryIn;
    const ac = (a & 0x0f) + (b & 0x0f) + carryIn > 0x0f ? 1 : 0;
    const res = sum & 0xff;
    this.A = res;
    this.flags.CY = sum > 0xff ? 1 : 0;
    this.flags.AC = ac;
    this.updateSZP(res);
  }

  subByte(val, borrowIn = 0, storeResult = true) {
    const a = this.A;
    const b = val & 0xff;
    const diff = a - b - borrowIn;
    const res = diff & 0xff;
    // Intel 8085: AC is set if there is NO borrow from bit 4 (complement of half-borrow)
    const ac = (a & 0x0f) + ((~b) & 0x0f) + (1 - borrowIn) > 0x0f ? 1 : 0;
    if (storeResult) {
      this.A = res;
    }
    this.flags.CY = diff < 0 ? 1 : 0;
    this.flags.AC = ac;
    this.updateSZP(res);
  }

  checkCondition(condCode) {
    switch (condCode & 7) {
      case 0: return this.flags.Z === 0;  // NZ
      case 1: return this.flags.Z === 1;  // Z
      case 2: return this.flags.CY === 0; // NC
      case 3: return this.flags.CY === 1; // C
      case 4: return this.flags.P === 0;  // PO
      case 5: return this.flags.P === 1;  // PE
      case 6: return this.flags.S === 0;  // P (Plus)
      case 7: return this.flags.S === 1;  // M (Minus)
      default: return false;
    }
  }

  pushWord(val) {
    this.SP = (this.SP - 1) & 0xffff;
    this.writeByte(this.SP, (val >> 8) & 0xff);
    this.SP = (this.SP - 1) & 0xffff;
    this.writeByte(this.SP, val & 0xff);
  }

  popWord() {
    const low = this.readByte(this.SP);
    this.SP = (this.SP + 1) & 0xffff;
    const high = this.readByte(this.SP);
    this.SP = (this.SP + 1) & 0xffff;
    return (high << 8) | low;
  }

  fetchByte() {
    const val = this.readByte(this.PC);
    this.PC = (this.PC + 1) & 0xffff;
    return val;
  }

  fetchWord() {
    const low = this.fetchByte();
    const high = this.fetchByte();
    return (high << 8) | low;
  }

  step() {
    if (this.halted) {
      return { halted: true, opcode: 0x76, tStates: 0 };
    }

    const pcBefore = this.PC;
    const opcode = this.fetchByte();
    let cycles = 4;

    // 1. MOV block (0x40 - 0x7F, except 0x76 HLT)
    if (opcode >= 0x40 && opcode <= 0x7f) {
      if (opcode === 0x76) {
        this.halted = true;
        cycles = 5;
      } else {
        const dst = (opcode >> 3) & 7;
        const src = opcode & 7;
        this.setRegByCode(dst, this.getRegByCode(src));
        cycles = dst === 6 || src === 6 ? 7 : 4;
      }
    }
    // 2. ALU register/memory block (0x80 - 0xBF)
    else if (opcode >= 0x80 && opcode <= 0xbf) {
      const op = (opcode >> 3) & 7;
      const src = opcode & 7;
      const val = this.getRegByCode(src);
      cycles = src === 6 ? 7 : 4;
      switch (op) {
        case 0: this.addByte(val, 0); break;
        case 1: this.addByte(val, this.flags.CY); break;
        case 2: this.subByte(val, 0, true); break;
        case 3: this.subByte(val, this.flags.CY, true); break;
        case 4: // ANA
          this.A = this.A & val;
          this.flags.CY = 0;
          this.flags.AC = 1; // Intel 8085 sets AC=1 on ANA
          this.updateSZP(this.A);
          break;
        case 5: // XRA
          this.A = this.A ^ val;
          this.flags.CY = 0;
          this.flags.AC = 0;
          this.updateSZP(this.A);
          break;
        case 6: // ORA
          this.A = this.A | val;
          this.flags.CY = 0;
          this.flags.AC = 0;
          this.updateSZP(this.A);
          break;
        case 7: // CMP
          this.subByte(val, 0, false);
          break;
      }
    }
    // 3. Remaining opcodes (0x00 - 0x3F and 0xC0 - 0xFF)
    else {
      switch (opcode) {
        case 0x00: cycles = 4; break; // NOP
        case 0x08: case 0x10: case 0x18: case 0x28: case 0x38:
        case 0xcb: case 0xd9: case 0xdd: case 0xed: case 0xfd:
          cycles = 4; // Undocumented NOPs
          break;

        // LXI rp, d16
        case 0x01: case 0x11: case 0x21: case 0x31:
          this.setRP(opcode >> 4, this.fetchWord(), false);
          cycles = 10;
          break;

        // STAX B / D
        case 0x02:
          this.writeByte(this.getBC(), this.A);
          cycles = 7;
          break;
        case 0x12:
          this.writeByte(this.getDE(), this.A);
          cycles = 7;
          break;
        case 0x22: // SHLD a16
          this.writeWord(this.fetchWord(), this.getHL());
          cycles = 16;
          break;
        case 0x32: // STA a16
          this.writeByte(this.fetchWord(), this.A);
          cycles = 13;
          break;

        // LDAX B / D, LHLD, LDA
        case 0x0a:
          this.A = this.readByte(this.getBC());
          cycles = 7;
          break;
        case 0x1a:
          this.A = this.readByte(this.getDE());
          cycles = 7;
          break;
        case 0x2a: // LHLD a16
          this.setHL(this.readWord(this.fetchWord()));
          cycles = 16;
          break;
        case 0x3a: // LDA a16
          this.A = this.readByte(this.fetchWord());
          cycles = 13;
          break;

        // INX / DCX rp (no flags)
        case 0x03: case 0x13: case 0x23: case 0x33: {
          const rp = opcode >> 4;
          this.setRP(rp, (this.getRP(rp, false) + 1) & 0xffff, false);
          cycles = 6;
          break;
        }
        case 0x0b: case 0x1b: case 0x2b: case 0x3b: {
          const rp = opcode >> 4;
          this.setRP(rp, (this.getRP(rp, false) - 1) & 0xffff, false);
          cycles = 6;
          break;
        }

        // INR r
        case 0x04: case 0x0c: case 0x14: case 0x1c:
        case 0x24: case 0x2c: case 0x34: case 0x3c: {
          const reg = (opcode >> 3) & 7;
          const oldVal = this.getRegByCode(reg);
          const newVal = (oldVal + 1) & 0xff;
          this.flags.AC = (oldVal & 0x0f) + 1 > 0x0f ? 1 : 0;
          this.setRegByCode(reg, newVal);
          this.updateSZP(newVal);
          cycles = reg === 6 ? 10 : 4;
          break;
        }

        // DCR r
        case 0x05: case 0x0d: case 0x15: case 0x1d:
        case 0x25: case 0x2d: case 0x35: case 0x3d: {
          const reg = (opcode >> 3) & 7;
          const oldVal = this.getRegByCode(reg);
          const newVal = (oldVal - 1) & 0xff;
          this.flags.AC = (oldVal & 0x0f) !== 0 ? 1 : 0;
          this.setRegByCode(reg, newVal);
          this.updateSZP(newVal);
          cycles = reg === 6 ? 10 : 4;
          break;
        }

        // MVI r, d8
        case 0x06: case 0x0e: case 0x16: case 0x1e:
        case 0x26: case 0x2e: case 0x36: case 0x3e: {
          const reg = (opcode >> 3) & 7;
          this.setRegByCode(reg, this.fetchByte());
          cycles = reg === 6 ? 10 : 7;
          break;
        }

        // Rotates & Accumulator/Carry ops
        case 0x07: { // RLC
          const bit7 = (this.A >> 7) & 1;
          this.A = ((this.A << 1) | bit7) & 0xff;
          this.flags.CY = bit7;
          cycles = 4;
          break;
        }
        case 0x0f: { // RRC
          const bit0 = this.A & 1;
          this.A = ((this.A >> 1) | (bit0 << 7)) & 0xff;
          this.flags.CY = bit0;
          cycles = 4;
          break;
        }
        case 0x17: { // RAL
          const bit7 = (this.A >> 7) & 1;
          this.A = ((this.A << 1) | this.flags.CY) & 0xff;
          this.flags.CY = bit7;
          cycles = 4;
          break;
        }
        case 0x1f: { // RAR
          const bit0 = this.A & 1;
          this.A = ((this.A >> 1) | (this.flags.CY << 7)) & 0xff;
          this.flags.CY = bit0;
          cycles = 4;
          break;
        }
        case 0x27: { // DAA
          let correction = 0;
          let cy = this.flags.CY;
          let ac = this.flags.AC;
          const lsn = this.A & 0x0f;
          const msn = (this.A >> 4) & 0x0f;

          if (lsn > 9 || ac === 1) {
            correction += 0x06;
            ac = lsn + 6 > 0x0f ? 1 : 0;
          } else {
            ac = 0;
          }
          if (msn > 9 || cy === 1 || (msn >= 9 && lsn > 9)) {
            correction += 0x60;
            cy = 1;
          }
          this.A = (this.A + correction) & 0xff;
          this.flags.CY = cy;
          this.flags.AC = ac;
          this.updateSZP(this.A);
          cycles = 4;
          break;
        }
        case 0x2f: // CMA
          this.A = (~this.A) & 0xff;
          cycles = 4;
          break;
        case 0x37: // STC
          this.flags.CY = 1;
          cycles = 4;
          break;
        case 0x3f: // CMC
          this.flags.CY = this.flags.CY ? 0 : 1;
          cycles = 4;
          break;

        // DAD rp
        case 0x09: case 0x19: case 0x29: case 0x39: {
          const rpVal = this.getRP(opcode >> 4, false);
          const sum = this.getHL() + rpVal;
          this.flags.CY = sum > 0xffff ? 1 : 0;
          this.setHL(sum & 0xffff);
          cycles = 10;
          break;
        }

        // RIM / SIM
        case 0x20:
          this.A = this.interruptsEnabled ? 0x08 : 0x00;
          cycles = 4;
          break;
        case 0x30:
          cycles = 4;
          break;

        // Conditional Return
        case 0xc0: case 0xc8: case 0xd0: case 0xd8:
        case 0xe0: case 0xe8: case 0xf0: case 0xf8:
          if (this.checkCondition(opcode >> 3)) {
            this.PC = this.popWord();
            cycles = 12;
          } else {
            cycles = 6;
          }
          break;

        case 0xc9: // RET
          this.PC = this.popWord();
          cycles = 10;
          break;

        // POP rp (including PSW)
        case 0xc1: case 0xd1: case 0xe1: case 0xf1:
          this.setRP((opcode >> 4) & 3, this.popWord(), true);
          cycles = 10;
          break;

        // PUSH rp (including PSW)
        case 0xc5: case 0xd5: case 0xe5: case 0xf5:
          this.pushWord(this.getRP((opcode >> 4) & 3, true));
          cycles = 12;
          break;

        // Conditional Jump
        case 0xc2: case 0xca: case 0xd2: case 0xda:
        case 0xe2: case 0xea: case 0xf2: case 0xfa: {
          const target = this.fetchWord();
          if (this.checkCondition(opcode >> 3)) {
            this.PC = target;
            cycles = 10;
          } else {
            cycles = 7;
          }
          break;
        }

        case 0xc3: // JMP
          this.PC = this.fetchWord();
          cycles = 10;
          break;

        // Conditional Call
        case 0xc4: case 0xcc: case 0xd4: case 0xdc:
        case 0xe4: case 0xec: case 0xf4: case 0xfc: {
          const target = this.fetchWord();
          if (this.checkCondition(opcode >> 3)) {
            this.pushWord(this.PC);
            this.PC = target;
            cycles = 18;
          } else {
            cycles = 9;
          }
          break;
        }

        case 0xcd: { // CALL
          const target = this.fetchWord();
          this.pushWord(this.PC);
          this.PC = target;
          cycles = 18;
          break;
        }

        // Immediate ALU
        case 0xc6: this.addByte(this.fetchByte(), 0); cycles = 7; break; // ADI
        case 0xce: this.addByte(this.fetchByte(), this.flags.CY); cycles = 7; break; // ACI
        case 0xd6: this.subByte(this.fetchByte(), 0, true); cycles = 7; break; // SUI
        case 0xde: this.subByte(this.fetchByte(), this.flags.CY, true); cycles = 7; break; // SBI
        case 0xe6: // ANI
          this.A = this.A & this.fetchByte();
          this.flags.CY = 0;
          this.flags.AC = 1;
          this.updateSZP(this.A);
          cycles = 7;
          break;
        case 0xee: // XRI
          this.A = this.A ^ this.fetchByte();
          this.flags.CY = 0;
          this.flags.AC = 0;
          this.updateSZP(this.A);
          cycles = 7;
          break;
        case 0xf6: // ORI
          this.A = this.A | this.fetchByte();
          this.flags.CY = 0;
          this.flags.AC = 0;
          this.updateSZP(this.A);
          cycles = 7;
          break;
        case 0xfe: // CPI
          this.subByte(this.fetchByte(), 0, false);
          cycles = 7;
          break;

        // RST 0 - RST 7
        case 0xc7: case 0xcf: case 0xd7: case 0xdf:
        case 0xe7: case 0xef: case 0xf7: case 0xff: {
          const rstNum = (opcode >> 3) & 7;
          const vector = rstNum * 8;
          // On SDA-8085 kits, RST 1 (CFH) or RST 5 (EFH) returns to monitor if vector is blank
          if (this.monitorReturnVectors.has(rstNum) && this.readByte(vector) === 0x00) {
            this.halted = true;
            cycles = 12;
          } else {
            this.pushWord(this.PC);
            this.PC = vector;
            cycles = 12;
          }
          break;
        }

        // I/O
        case 0xd3: { // OUT d8
          const port = this.fetchByte();
          if (this.ppi.handlesPort(port)) {
            this.ppi.writePort(port, this.A, this.tStates);
          } else {
            this.ioPorts[port] = this.A;
          }
          cycles = 10;
          break;
        }
        case 0xdb: { // IN d8
          const port = this.fetchByte();
          if (this.ppi.handlesPort(port)) {
            this.A = this.ppi.readPort(port);
          } else {
            this.A = this.ioPorts[port];
          }
          cycles = 10;
          break;
        }

        // Stack / Pointer / Interrupt ops
        case 0xe3: { // XTHL
          const low = this.readByte(this.SP);
          const high = this.readByte((this.SP + 1) & 0xffff);
          this.writeByte(this.SP, this.L);
          this.writeByte((this.SP + 1) & 0xffff, this.H);
          this.L = low;
          this.H = high;
          cycles = 16;
          break;
        }
        case 0xe9: // PCHL
          this.PC = this.getHL();
          cycles = 6;
          break;
        case 0xeb: { // XCHG
          const h = this.H, l = this.L;
          this.H = this.D; this.L = this.E;
          this.D = h; this.E = l;
          cycles = 4;
          break;
        }
        case 0xf9: // SPHL
          this.SP = this.getHL();
          cycles = 6;
          break;
        case 0xf3: // DI
          this.interruptsEnabled = false;
          cycles = 4;
          break;
        case 0xfb: // EI
          this.interruptsEnabled = true;
          cycles = 4;
          break;
      }
    }

    this.tStates += cycles;
    this.instructionsExecuted += 1;
    this.ppi.tickInstruction();

    return {
      halted: this.halted,
      pcBefore,
      pcAfter: this.PC,
      opcode,
      tStates: cycles,
    };
  }

  run(startAddr, maxInstructions = 250000) {
    this.PC = startAddr & 0xffff;
    this.halted = false;
    this.lastError = null;
    this.tStates = 0;
    this.instructionsExecuted = 0;
    this.ppi.dacHistory = [];

    while (!this.halted && this.instructionsExecuted < maxInstructions) {
      this.step();
    }

    if (!this.halted && this.instructionsExecuted >= maxInstructions) {
      this.lastError = `Execution stopped after ${maxInstructions.toLocaleString()} instructions (possible infinite loop — check HLT or loop counter).`;
      return {
        ok: false,
        reason: "TIMEOUT",
        message: this.lastError,
        instructions: this.instructionsExecuted,
        tStates: this.tStates,
      };
    }

    return {
      ok: true,
      reason: "HLT",
      instructions: this.instructionsExecuted,
      tStates: this.tStates,
    };
  }

  snapshot() {
    return {
      A: this.A, B: this.B, C: this.C, D: this.D,
      E: this.E, H: this.H, L: this.L,
      SP: this.SP, PC: this.PC, F: this.getF(),
      flags: { ...this.flags },
      halted: this.halted,
      tStates: this.tStates,
      instructionsExecuted: this.instructionsExecuted,
    };
  }
}
