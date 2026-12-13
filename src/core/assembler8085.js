/**
 * Intel 8085 Line Assembler, Multi-line Label Assembler & Complete Disassembler
 * Accepts flexible student lab syntax (optional 'H' suffix, BC/B, DE/D, HL/H, spaces around commas).
 */

const REG_MAP = { B: 0, C: 1, D: 2, E: 3, H: 4, L: 5, M: 6, A: 7 };
const REG_NAMES = ["B", "C", "D", "E", "H", "L", "M", "A"];

const RP_MAP = { B: 0, BC: 0, D: 1, DE: 1, H: 2, HL: 2, SP: 3 };
const RP_PUSH_MAP = { B: 0, BC: 0, D: 1, DE: 1, H: 2, HL: 2, PSW: 3, AF: 3 };
const RP_NAMES = ["B", "D", "H", "SP"];
const RP_PUSH_NAMES = ["B", "D", "H", "PSW"];

const ZERO_OP_OPCODES = {
  NOP: 0x00,
  RLC: 0x07,
  RRC: 0x0f,
  RAL: 0x17,
  RAR: 0x1f,
  RIM: 0x20,
  DAA: 0x27,
  CMA: 0x2f,
  SIM: 0x30,
  STC: 0x37,
  CMC: 0x3f,
  HLT: 0x76,
  RNZ: 0xc0,
  RZ: 0xc8,
  RET: 0xc9,
  RNC: 0xd0,
  RC: 0xd8,
  RPO: 0xe0,
  XTHL: 0xe3,
  RPE: 0xe8,
  PCHL: 0xe9,
  XCHG: 0xeb,
  RP: 0xf0,
  DI: 0xf3,
  RM: 0xf8,
  SPHL: 0xf9,
  EI: 0xfb,
};

const ALU_REG_OPCODES = {
  ADD: 0x80,
  ADC: 0x88,
  SUB: 0x90,
  SBB: 0x98,
  ANA: 0xa0,
  XRA: 0xa8,
  ORA: 0xb0,
  CMP: 0xb8,
};

const ALU_IMM_OPCODES = {
  ADI: 0xc6,
  ACI: 0xce,
  SUI: 0xd6,
  SBI: 0xde,
  ANI: 0xe6,
  XRI: 0xee,
  ORI: 0xf6,
  CPI: 0xfe,
};

const ADDR16_OPCODES = {
  SHLD: 0x22,
  LHLD: 0x2a,
  STA: 0x32,
  LDA: 0x3a,
  JNZ: 0xc2,
  JMP: 0xc3,
  CNZ: 0xc4,
  JZ: 0xca,
  CZ: 0xcc,
  CALL: 0xcd,
  JNC: 0xd2,
  CNC: 0xd4,
  JC: 0xda,
  CC: 0xdc,
  JPO: 0xe2,
  CPO: 0xe4,
  JPE: 0xea,
  CPE: 0xec,
  JP: 0xf2,
  CP: 0xf4,
  JM: 0xfa,
  CM: 0xfc,
};

export function hex2(n) {
  return (n & 0xff).toString(16).toUpperCase().padStart(2, "0");
}

export function hex4(n) {
  return (n & 0xffff).toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Parses an 8-bit or 16-bit numeric literal.
 * On 8085 trainer kits, numbers without suffix are hexadecimal by default (e.g., 90 or 90H = 0x90).
 * Supports optional 0x prefix, trailing H, or trailing D (explicit decimal).
 */
export function parseNumber(token, maxBits = 16, labels = null) {
  if (!token) return null;
  let clean = token.trim().toUpperCase();
  if (labels && Object.prototype.hasOwnProperty.call(labels, clean)) {
    const val = labels[clean];
    return maxBits === 8 ? val & 0xff : val & 0xffff;
  }

  let value = NaN;
  if (/^0X[0-9A-F]+$/.test(clean)) {
    value = parseInt(clean.slice(2), 16);
  } else if (/^[0-9][0-9A-F]*H$/.test(clean) || /^[A-F][0-9A-F]*H$/.test(clean)) {
    value = parseInt(clean.slice(0, -1), 16);
  } else if (/^[0-9]+D$/.test(clean)) {
    value = parseInt(clean.slice(0, -1), 10);
  } else if (/^[0-9A-F]+$/.test(clean)) {
    value = parseInt(clean, 16);
  } else {
    return null;
  }

  if (Number.isNaN(value) || value < 0) return null;
  const maxVal = maxBits === 8 ? 0xff : 0xffff;
  if (value > maxVal) return { overflow: true, value, maxVal };
  return value;
}

function splitOperands(rest) {
  if (!rest) return [];
  return rest
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Assembles one 8085 instruction line.
 */
export function assembleInstruction(rawLine, labels = null) {
  // Strip inline comments (; or //)
  let line = rawLine.split(";")[0].split("//")[0].trim();
  if (!line) return { empty: true, bytes: [] };

  // Handle RST1..RST7 compact forms
  line = line.replace(/^RST([0-7])$/i, "RST $1");

  const firstSpace = line.search(/\s/);
  const mnemonic = (firstSpace === -1 ? line : line.slice(0, firstSpace)).toUpperCase();
  const rest = firstSpace === -1 ? "" : line.slice(firstSpace + 1).trim();
  const ops = splitOperands(rest);

  // 1. Zero-operand instructions
  if (Object.prototype.hasOwnProperty.call(ZERO_OP_OPCODES, mnemonic)) {
    if (ops.length > 0) {
      return { error: `${mnemonic} takes no operands.` };
    }
    const op = ZERO_OP_OPCODES[mnemonic];
    return { bytes: [op], mnemonic, operandStr: "" };
  }

  // 2. MOV dst, src
  if (mnemonic === "MOV") {
    if (ops.length !== 2) {
      return { error: "MOV needs 2 operands, e.g. MOV C, A" };
    }
    const dst = REG_MAP[ops[0].toUpperCase()];
    const src = REG_MAP[ops[1].toUpperCase()];
    if (dst === undefined || src === undefined) {
      return { error: `Invalid register in MOV ${ops[0]}, ${ops[1]}. Use A, B, C, D, E, H, L, or M.` };
    }
    if (dst === 6 && src === 6) {
      return { error: "MOV M, M is invalid (opcode 76H is HLT)." };
    }
    return {
      bytes: [0x40 | (dst << 3) | src],
      mnemonic: "MOV",
      operandStr: `${REG_NAMES[dst]}, ${REG_NAMES[src]}`,
    };
  }

  // 3. MVI reg, d8
  if (mnemonic === "MVI") {
    if (ops.length !== 2) {
      return { error: "MVI needs register and 8-bit hex data, e.g. MVI A, 90" };
    }
    const dst = REG_MAP[ops[0].toUpperCase()];
    if (dst === undefined) {
      return { error: `Invalid register '${ops[0]}' in MVI.` };
    }
    const val = parseNumber(ops[1], 8, labels);
    if (val === null) {
      return { error: `Invalid 8-bit hex data '${ops[1]}' (expected 00–FF).` };
    }
    if (typeof val === "object" && val.overflow) {
      return { error: `Data '${ops[1]}' exceeds 8-bit range (00–FF).` };
    }
    return {
      bytes: [0x06 | (dst << 3), val],
      mnemonic: "MVI",
      operandStr: `${REG_NAMES[dst]}, ${hex2(val)}H`,
    };
  }

  // 4. LXI rp, d16
  if (mnemonic === "LXI") {
    if (ops.length !== 2) {
      return { error: "LXI needs register pair and 16-bit address, e.g. LXI H, 8500" };
    }
    const rp = RP_MAP[ops[0].toUpperCase()];
    if (rp === undefined) {
      return { error: `Invalid register pair '${ops[0]}' in LXI (use B, D, H, or SP).` };
    }
    const val = parseNumber(ops[1], 16, labels);
    if (val === null) {
      if (labels === null && /^[A-Z_][A-Z0-9_]*$/i.test(ops[1])) {
        return { unresolvedLabel: ops[1].toUpperCase(), size: 3 };
      }
      return { error: `Invalid 16-bit hex value '${ops[1]}' (expected 0000–FFFF).` };
    }
    if (typeof val === "object" && val.overflow) {
      return { error: `Value '${ops[1]}' exceeds 16-bit range (0000–FFFF).` };
    }
    return {
      bytes: [0x01 | (rp << 4), val & 0xff, (val >> 8) & 0xff],
      mnemonic: "LXI",
      operandStr: `${RP_NAMES[rp]}, ${hex4(val)}H`,
    };
  }

  // 5. INR / DCR
  if (mnemonic === "INR" || mnemonic === "DCR") {
    if (ops.length !== 1) return { error: `${mnemonic} takes 1 register, e.g. ${mnemonic} C` };
    const r = REG_MAP[ops[0].toUpperCase()];
    if (r === undefined) return { error: `Invalid register '${ops[0]}' for ${mnemonic}.` };
    const base = mnemonic === "INR" ? 0x04 : 0x05;
    return {
      bytes: [base | (r << 3)],
      mnemonic,
      operandStr: REG_NAMES[r],
    };
  }

  // 6. INX / DCX / DAD
  if (mnemonic === "INX" || mnemonic === "DCX" || mnemonic === "DAD") {
    if (ops.length !== 1) return { error: `${mnemonic} takes 1 register pair (B, D, H, or SP).` };
    const rp = RP_MAP[ops[0].toUpperCase()];
    if (rp === undefined) return { error: `Invalid register pair '${ops[0]}' for ${mnemonic}.` };
    const base = mnemonic === "INX" ? 0x03 : mnemonic === "DCX" ? 0x0b : 0x09;
    return {
      bytes: [base | (rp << 4)],
      mnemonic,
      operandStr: RP_NAMES[rp],
    };
  }

  // 7. LDAX / STAX
  if (mnemonic === "LDAX" || mnemonic === "STAX") {
    if (ops.length !== 1) return { error: `${mnemonic} takes B or D register pair.` };
    const rp = RP_MAP[ops[0].toUpperCase()];
    if (rp !== 0 && rp !== 1) {
      return { error: `${mnemonic} only supports B (BC) or D (DE).` };
    }
    const base = mnemonic === "STAX" ? 0x02 : 0x0a;
    return {
      bytes: [base | (rp << 4)],
      mnemonic,
      operandStr: RP_NAMES[rp],
    };
  }

  // 8. PUSH / POP
  if (mnemonic === "PUSH" || mnemonic === "POP") {
    if (ops.length !== 1) return { error: `${mnemonic} takes B, D, H, or PSW.` };
    const rp = RP_PUSH_MAP[ops[0].toUpperCase()];
    if (rp === undefined) return { error: `Invalid register pair '${ops[0]}' for ${mnemonic} (use B, D, H, or PSW).` };
    const base = mnemonic === "PUSH" ? 0xc5 : 0xc1;
    return {
      bytes: [base | (rp << 4)],
      mnemonic,
      operandStr: RP_PUSH_NAMES[rp],
    };
  }

  // 9. ALU Register ops
  if (Object.prototype.hasOwnProperty.call(ALU_REG_OPCODES, mnemonic)) {
    if (ops.length !== 1) return { error: `${mnemonic} takes 1 register (A–M), e.g. ${mnemonic} B` };
    const r = REG_MAP[ops[0].toUpperCase()];
    if (r === undefined) return { error: `Invalid register '${ops[0]}' for ${mnemonic}.` };
    return {
      bytes: [ALU_REG_OPCODES[mnemonic] | r],
      mnemonic,
      operandStr: REG_NAMES[r],
    };
  }

  // 10. ALU Immediate ops + IN / OUT
  if (Object.prototype.hasOwnProperty.call(ALU_IMM_OPCODES, mnemonic) || mnemonic === "IN" || mnemonic === "OUT") {
    if (ops.length !== 1) return { error: `${mnemonic} needs an 8-bit hex value, e.g. ${mnemonic} 01` };
    const val = parseNumber(ops[0], 8, labels);
    if (val === null) return { error: `Invalid 8-bit hex value '${ops[0]}' for ${mnemonic}.` };
    if (typeof val === "object" && val.overflow) return { error: `Operand '${ops[0]}' exceeds 8-bit range (00–FF).` };
    const op = mnemonic === "IN" ? 0xdb : mnemonic === "OUT" ? 0xd3 : ALU_IMM_OPCODES[mnemonic];
    return {
      bytes: [op, val],
      mnemonic,
      operandStr: `${hex2(val)}H`,
    };
  }

  // 11. 16-bit Address instructions (LDA, STA, LHLD, SHLD, JMP, J*, CALL, C*)
  if (Object.prototype.hasOwnProperty.call(ADDR16_OPCODES, mnemonic)) {
    if (ops.length !== 1) return { error: `${mnemonic} needs a 16-bit address, e.g. ${mnemonic} 8500` };
    const val = parseNumber(ops[0], 16, labels);
    if (val === null) {
      if (labels === null && /^[A-Z_][A-Z0-9_]*$/i.test(ops[0])) {
        return { unresolvedLabel: ops[0].toUpperCase(), size: 3 };
      }
      return { error: `Invalid 16-bit address '${ops[0]}' for ${mnemonic}.` };
    }
    if (typeof val === "object" && val.overflow) return { error: `Address '${ops[0]}' exceeds 16-bit range.` };
    return {
      bytes: [ADDR16_OPCODES[mnemonic], val & 0xff, (val >> 8) & 0xff],
      mnemonic,
      operandStr: `${hex4(val)}H`,
    };
  }

  // 12. RST 0..7
  if (mnemonic === "RST") {
    if (ops.length !== 1) return { error: "RST needs a number 0–7, e.g. RST 1" };
    const n = parseInt(ops[0], 10);
    if (Number.isNaN(n) || n < 0 || n > 7) {
      return { error: "RST operand must be 0 through 7." };
    }
    return {
      bytes: [0xc7 | (n << 3)],
      mnemonic: "RST",
      operandStr: String(n),
    };
  }

  return { error: `Unknown 8085 mnemonic '${mnemonic}'.` };
}

/**
 * Multi-line assembler supporting ORG, labels, EQU, DB, and comments.
 */
export function assembleProgram(sourceText, defaultOrigin = 0x8000) {
  const rawLines = sourceText.split(/\r?\n/);
  const labels = {};
  const parsedItems = [];
  const errors = [];
  let pc = defaultOrigin & 0xffff;
  let firstOrg = null;

  // Pass 1: collect labels & compute sizes
  for (let idx = 0; idx < rawLines.length; idx++) {
    const lineNo = idx + 1;
    const raw = rawLines[idx];
    let codePart = raw.split(";")[0].split("//")[0].trim();
    const remark = raw.includes(";") ? raw.split(";").slice(1).join(";").trim() : "";
    if (!codePart) continue;

    // Label prefix: e.g. LOOP: MVI A, 00
    while (codePart.includes(":")) {
      const colonIdx = codePart.indexOf(":");
      const label = codePart.slice(0, colonIdx).trim().toUpperCase();
      if (!/^[A-Z_][A-Z0-9_]*$/.test(label)) {
        errors.push(`Line ${lineNo}: Invalid label '${label}'.`);
        break;
      }
      labels[label] = pc;
      codePart = codePart.slice(colonIdx + 1).trim();
    }
    if (!codePart) continue;

    const parts = codePart.split(/\s+/);
    const first = parts[0].toUpperCase();

    if (first === "ORG") {
      const addr = parseNumber(parts[1], 16);
      if (addr === null || typeof addr === "object") {
        errors.push(`Line ${lineNo}: Invalid ORG address '${parts[1] || ""}'.`);
      } else {
        pc = addr;
        if (firstOrg === null) firstOrg = addr;
      }
      continue;
    }

    if (parts.length >= 3 && parts[1].toUpperCase() === "EQU") {
      const val = parseNumber(parts.slice(2).join(" "), 16);
      if (val === null || typeof val === "object") {
        errors.push(`Line ${lineNo}: Invalid EQU value.`);
      } else {
        labels[first] = val;
      }
      continue;
    }

    if (first === "DB") {
      const byteTokens = splitOperands(codePart.slice(2));
      parsedItems.push({ lineNo, addr: pc, kind: "DB", tokens: byteTokens, raw: codePart, remark });
      pc = (pc + byteTokens.length) & 0xffff;
      continue;
    }

    const res = assembleInstruction(codePart, null);
    if (res.error) {
      // Retry knowing pass 2 could resolve a label in 3-byte instruction
      const maybeLabelRes = assembleInstruction(codePart, {});
      if (maybeLabelRes.error) {
        errors.push(`Line ${lineNo}: ${res.error}`);
        continue;
      }
    }
    const size = res.size || res.bytes.length;
    if (firstOrg === null) firstOrg = pc;
    parsedItems.push({ lineNo, addr: pc, kind: "INST", raw: codePart, remark, size });
    pc = (pc + size) & 0xffff;
  }

  if (errors.length > 0) {
    return { ok: false, errors, rows: [], chunks: [] };
  }

  // Pass 2: emit exact machine bytes
  const rows = [];
  const chunks = []; // { addr, bytes }

  for (const item of parsedItems) {
    if (item.kind === "DB") {
      const dbBytes = [];
      for (const tok of item.tokens) {
        const val = parseNumber(tok, 8, labels);
        if (val === null || typeof val === "object") {
          errors.push(`Line ${item.lineNo}: Invalid DB byte '${tok}'.`);
          break;
        }
        dbBytes.push(val);
      }
      if (errors.length) break;
      chunks.push({ addr: item.addr, bytes: dbBytes });
      rows.push({
        address: hex4(item.addr),
        mnemonics: "DB",
        opcode: dbBytes.map(hex2).join(" "),
        operand: item.tokens.join(", "),
        bytes: dbBytes,
        remarks: item.remark,
      });
      continue;
    }

    const res = assembleInstruction(item.raw, labels);
    if (res.error) {
      errors.push(`Line ${item.lineNo}: ${res.error}`);
      break;
    }
    chunks.push({ addr: item.addr, bytes: res.bytes });
    rows.push({
      address: hex4(item.addr),
      mnemonics: res.operandStr ? `${res.mnemonic} ${res.operandStr}` : res.mnemonic,
      opcode: hex2(res.bytes[0]),
      operand: res.bytes.slice(1).map(hex2).join(" "),
      bytes: res.bytes,
      remarks: item.remark,
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors, rows: [], chunks: [] };
  }

  return {
    ok: true,
    startAddress: firstOrg ?? defaultOrigin,
    endAddress: pc,
    chunks,
    rows,
    labels,
    totalBytes: chunks.reduce((acc, c) => acc + c.bytes.length, 0),
  };
}

/**
 * Disassembles one instruction at `addr` in `memory` (Uint8Array).
 */
export function disassembleAt(memory, addr) {
  const a = addr & 0xffff;
  const op = memory[a];
  const b1 = memory[(a + 1) & 0xffff];
  const b2 = memory[(a + 2) & 0xffff];
  const w16 = hex4((b2 << 8) | b1);
  const d8 = hex2(b1);

  if (op >= 0x40 && op <= 0x7f) {
    if (op === 0x76) return { length: 1, mnemonic: "HLT", operand: "", bytes: [op], text: "HLT" };
    const dst = REG_NAMES[(op >> 3) & 7];
    const src = REG_NAMES[op & 7];
    return { length: 1, mnemonic: "MOV", operand: `${dst}, ${src}`, bytes: [op], text: `MOV ${dst}, ${src}` };
  }

  if (op >= 0x80 && op <= 0xbf) {
    const aluNames = ["ADD", "ADC", "SUB", "SBB", "ANA", "XRA", "ORA", "CMP"];
    const name = aluNames[(op >> 3) & 7];
    const reg = REG_NAMES[op & 7];
    return { length: 1, mnemonic: name, operand: reg, bytes: [op], text: `${name} ${reg}` };
  }

  const zeroReverse = {
    0x00: "NOP", 0x07: "RLC", 0x0f: "RRC", 0x17: "RAL", 0x1f: "RAR",
    0x20: "RIM", 0x27: "DAA", 0x2f: "CMA", 0x30: "SIM", 0x37: "STC",
    0x3f: "CMC", 0xc0: "RNZ", 0xc8: "RZ", 0xc9: "RET", 0xd0: "RNC",
    0xd8: "RC", 0xe0: "RPO", 0xe3: "XTHL", 0xe8: "RPE", 0xe9: "PCHL",
    0xeb: "XCHG", 0xf0: "RP", 0xf3: "DI", 0xf8: "RM", 0xf9: "SPHL", 0xfb: "EI",
  };
  if (zeroReverse[op]) {
    const m = zeroReverse[op];
    return { length: 1, mnemonic: m, operand: "", bytes: [op], text: m };
  }

  const addrReverse = {
    0x22: "SHLD", 0x2a: "LHLD", 0x32: "STA", 0x3a: "LDA",
    0xc2: "JNZ", 0xc3: "JMP", 0xc4: "CNZ", 0xca: "JZ",
    0xcc: "CZ", 0xcd: "CALL", 0xd2: "JNC", 0xd4: "CNC",
    0xda: "JC", 0xdc: "CC", 0xe2: "JPO", 0xe4: "CPO",
    0xea: "JPE", 0xec: "CPE", 0xf2: "JP", 0xf4: "CP",
    0xfa: "JM", 0xfc: "CM",
  };
  if (addrReverse[op]) {
    const m = addrReverse[op];
    return { length: 3, mnemonic: m, operand: `${w16}H`, bytes: [op, b1, b2], text: `${m} ${w16}H` };
  }

  const immReverse = {
    0xc6: "ADI", 0xce: "ACI", 0xd3: "OUT", 0xd6: "SUI",
    0xdb: "IN", 0xde: "SBI", 0xe6: "ANI", 0xee: "XRI",
    0xf6: "ORI", 0xfe: "CPI",
  };
  if (immReverse[op]) {
    const m = immReverse[op];
    return { length: 2, mnemonic: m, operand: `${d8}H`, bytes: [op, b1], text: `${m} ${d8}H` };
  }

  // Patterned opcodes
  if ((op & 0xc7) === 0x06) {
    const reg = REG_NAMES[(op >> 3) & 7];
    return { length: 2, mnemonic: "MVI", operand: `${reg}, ${d8}H`, bytes: [op, b1], text: `MVI ${reg}, ${d8}H` };
  }
  if ((op & 0xcf) === 0x01) {
    const rp = RP_NAMES[(op >> 4) & 3];
    return { length: 3, mnemonic: "LXI", operand: `${rp}, ${w16}H`, bytes: [op, b1, b2], text: `LXI ${rp}, ${w16}H` };
  }
  if ((op & 0xcf) === 0x03) {
    const rp = RP_NAMES[(op >> 4) & 3];
    return { length: 1, mnemonic: "INX", operand: rp, bytes: [op], text: `INX ${rp}` };
  }
  if ((op & 0xcf) === 0x0b) {
    const rp = RP_NAMES[(op >> 4) & 3];
    return { length: 1, mnemonic: "DCX", operand: rp, bytes: [op], text: `DCX ${rp}` };
  }
  if ((op & 0xcf) === 0x09) {
    const rp = RP_NAMES[(op >> 4) & 3];
    return { length: 1, mnemonic: "DAD", operand: rp, bytes: [op], text: `DAD ${rp}` };
  }
  if ((op & 0xc7) === 0x04) {
    const reg = REG_NAMES[(op >> 3) & 7];
    return { length: 1, mnemonic: "INR", operand: reg, bytes: [op], text: `INR ${reg}` };
  }
  if ((op & 0xc7) === 0x05) {
    const reg = REG_NAMES[(op >> 3) & 7];
    return { length: 1, mnemonic: "DCR", operand: reg, bytes: [op], text: `DCR ${reg}` };
  }
  if (op === 0x02 || op === 0x12) {
    const rp = op === 0x02 ? "B" : "D";
    return { length: 1, mnemonic: "STAX", operand: rp, bytes: [op], text: `STAX ${rp}` };
  }
  if (op === 0x0a || op === 0x1a) {
    const rp = op === 0x0a ? "B" : "D";
    return { length: 1, mnemonic: "LDAX", operand: rp, bytes: [op], text: `LDAX ${rp}` };
  }
  if ((op & 0xcf) === 0xc5) {
    const rp = RP_PUSH_NAMES[(op >> 4) & 3];
    return { length: 1, mnemonic: "PUSH", operand: rp, bytes: [op], text: `PUSH ${rp}` };
  }
  if ((op & 0xcf) === 0xc1) {
    const rp = RP_PUSH_NAMES[(op >> 4) & 3];
    return { length: 1, mnemonic: "POP", operand: rp, bytes: [op], text: `POP ${rp}` };
  }
  if ((op & 0xc7) === 0xc7) {
    const n = (op >> 3) & 7;
    return { length: 1, mnemonic: "RST", operand: String(n), bytes: [op], text: `RST ${n}` };
  }

  return { length: 1, mnemonic: "DB", operand: `${hex2(op)}H`, bytes: [op], text: `DB ${hex2(op)}H` };
}

export function disassembleRange(memory, startAddr, maxBytes = 64) {
  const rows = [];
  let addr = startAddr & 0xffff;
  let consumed = 0;

  while (consumed < maxBytes) {
    const info = disassembleAt(memory, addr);
    rows.push({
      address: hex4(addr),
      rawAddress: addr,
      mnemonics: info.text,
      opcode: hex2(info.bytes[0]),
      operand: info.bytes.slice(1).map(hex2).join(" "),
      bytes: info.bytes,
    });
    addr = (addr + info.length) & 0xffff;
    consumed += info.length;
    if (info.mnemonic === "HLT") break;
  }

  return rows;
}
