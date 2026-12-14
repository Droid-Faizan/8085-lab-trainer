import { hex2, hex4, randByte, randBcdByte } from "./experimentHelpers.js";

export const LEVELS_1_3 = [
  {
    id: 1,
    title: "Level 1: Kit Basics & Data Transfer",
    sourceTag: "Assignment 1",
    summary: "Learn the SDA-8085-STA monitor workflow and move bytes using immediate, direct, and indirect addressing.",
    experiments: [
      {
        id: "1.1",
        expCode: "EXP 1.1",
        title: "Store 90H & Copy via Direct and Indirect Addressing",
        shortDesc: "Load 90H into Accumulator, copy to Register C, store at 8500H (Direct) and 8600H (Indirect via HL).",
        plainExplain:
          "Think of the Accumulator (A) as your main workbench. First we place the value 90H on the workbench (`MVI A, 90H`). Then we make a backup copy in Register C (`MOV C, A`), save it directly to memory room 8500H (`STA 8500H`), and finally use HL as a street-address pointer (`LXI H, 8600H`) so `MOV M, C` drops Register C's value into 8600H.",
        analogy: "Direct addressing (`STA 8500H`) says 'Go straight to Room 8500'. Indirect addressing (`LXI H, 8600H` + `MOV M, C`) writes '8600' on a sticky note (HL) and tells the CPU 'Deliver to whatever room is written on the sticky note (M)'.",
        visualType: "memory-flow",
        visualConfig: {
          inputs: [{ label: "Immediate Data", addr: "MVI A", val: "90H" }],
          outputs: [
            { label: "Reg A & C", addr: "A / C", val: "90H" },
            { label: "Direct Store", addr: "8500H", val: "90H" },
            { label: "Indirect Store (M)", addr: "8600H", val: "90H" },
          ],
          highlights: ["Direct = 3-byte instruction (STA 8500H)", "Indirect = HL holds 8600H, M means [HL]"],
        },
        flowchart: [
          "START",
          "Load 90H into Accumulator (A)",
          "Copy A into Register C",
          "Store A directly at 8500H",
          "Point HL pair to 8600H",
          "Copy C into memory [HL] (8600H)",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
MVI A, 90H   ; Load 90H immediately into A
MOV C, A     ; Copy A into register C
STA 8500H    ; Store A directly at 8500H
LXI H, 8600H ; Point HL pair to 8600H
MOV M, C     ; Store C indirectly to [HL] = 8600H
HLT          ; Stop execution`,
        sampleInputs: {},
        sampleOutputs: [
          { addr: "Reg A", val: "90H" },
          { addr: "Reg C", val: "90H" },
          { addr: "8500H", val: "90H" },
          { addr: "8600H", val: "90H" },
        ],
        viva: [
          {
            q: "In `MOV M, C`, what does `M` actually refer to?",
            options: [
              "The memory byte pointed to by the HL register pair",
              "Any random free memory address",
              "The Stack Pointer register",
            ],
            answer: 0,
            explain: "In 8085, `M` always represents the memory location whose 16-bit address is inside `H` and `L` (`[HL]`).",
          },
          {
            q: "Why does `STA 8500H` take 3 bytes in memory while `MOV M, C` takes only 1 byte?",
            options: [
              "STA carries a 1-byte opcode plus a 2-byte 16-bit address; MOV M, C gets its address from HL",
              "STA is slower so it pads zeros",
              "MOV instructions are always 2 bytes",
            ],
            answer: 0,
            explain: "`STA` embeds the 16-bit address (`00 85`) right inside the instruction (3 bytes total). `MOV M, C` uses `HL` already loaded, so its opcode `71H` is just 1 byte.",
          },
        ],
        generateChallenge: () => ({
          label: "Execute the data transfer program from 8000H so A=90H, C=90H, [8500H]=90H, and [8600H]=90H.",
          inputs: {},
          expectedNote: "A=90H, C=90H, [8500H]=90H, [8600H]=90H",
        }),
        grade: (cpu) => {
          const checks = [
            { name: "Register A", got: hex2(cpu.A), want: "90", ok: cpu.A === 0x90 },
            { name: "Register C", got: hex2(cpu.C), want: "90", ok: cpu.C === 0x90 },
            { name: "Memory 8500H", got: hex2(cpu.readByte(0x8500)), want: "90", ok: cpu.readByte(0x8500) === 0x90 },
            { name: "Memory 8600H", got: hex2(cpu.readByte(0x8600)), want: "90", ok: cpu.readByte(0x8600) === 0x90 },
          ];
          return { passed: checks.every((c) => c.ok), checks };
        },
      },
    ],
  },
  {
    id: 2,
    title: "Level 2: 8-Bit Arithmetic",
    sourceTag: "Assignment 2",
    summary: "Master 8-bit addition with carry and 8-bit subtraction using both SUB and the 2's complement method.",
    experiments: [
      {
        id: "2.1",
        expCode: "EXP 2.1",
        title: "8-Bit Addition of Two Memory Bytes",
        shortDesc: "Add [8200H] + [8300H]. Store 8-bit Sum at 8500H and Carry (00H/01H) at 8501H.",
        plainExplain:
          "When two 8-bit numbers add up past FFH (255), the extra bit spills out into the Carry Flag (CY). Register C starts at 00H to catch that carry: if `JNC` (Jump if No Carry) doesn't trigger, `INR C` turns C into 01H. Then we save the sum at `8500H` and carry at `8501H`.",
        analogy: "Just like adding 85 + 37 on paper: `5+7=12` writes `2` in the ones column (`8500H`) and carries `1` to the next column (`8501H`).",
        visualType: "alu-carry",
        visualConfig: { op: "+", addrA: "8200H", addrB: "8300H", outSum: "8500H", outCarry: "8501H", valA: 0x95, valB: 0x8a },
        flowchart: [
          "START",
          "Initialize Carry counter C = 00H",
          "Load first number from 8200H into B",
          "Load second number from 8300H into A",
          "Add B to A (A = A + B)",
          "Is Carry Flag CY = 1? If Yes -> C = C + 1",
          "Store Sum (A) at 8500H and Carry (C) at 8501H",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
MVI C, 00H   ; Clear carry counter C
LDA 8200H    ; Load first byte into A
MOV B, A     ; Move first byte to B
LDA 8300H    ; Load second byte into A
ADD B        ; A = A + B
JNC SAVE     ; If CY = 0, skip incrementing C
INR C        ; Carry occurred, C = 01H
SAVE: STA 8500H ; Store lower 8-bit sum at 8500H
MOV A, C     ; Move carry (00 or 01) to A
STA 8501H    ; Store carry at 8501H
HLT`,
        sampleInputs: { "8200": 0x95, "8300": 0x8a },
        sampleOutputs: [
          { addr: "8500H (Sum)", val: "1FH" },
          { addr: "8501H (Carry)", val: "01H" },
        ],
        viva: [
          {
            q: "If [8200H] = A0H and [8300H] = 70H, what are [8500H] and [8501H]?",
            options: ["8500H = 10H, 8501H = 01H", "8500H = 10H, 8501H = 00H", "8500H = F0H, 8501H = 01H"],
            answer: 0,
            explain: "A0H + 70H = 110H. The 8-bit sum `10H` goes to `8500H`, and carry `01H` goes to `8501H`.",
          },
          {
            q: "Why did we write `MVI C, 00H` at the start instead of clearing A?",
            options: [
              "Because A is needed for ADD, while C counts the carry without interfering with A",
              "Because MVI C clears the Carry Flag",
              "Because 8085 cannot store A directly",
            ],
            answer: 0,
            explain: "`MVI C, 00H` initializes a clean carry counter register; `MVI` does not modify any flags.",
          },
        ],
        generateChallenge: () => {
          const a = randByte(0x60, 0xef);
          const b = randByte(0x60, 0xef);
          return {
            label: `Add [8200H]=${hex2(a)}H and [8300H]=${hex2(b)}H -> store Sum at 8500H, Carry at 8501H.`,
            inputs: { "8200": a, "8300": b },
            expectedSum: (a + b) & 0xff,
            expectedCarry: a + b > 0xff ? 1 : 0,
          };
        },
        grade: (cpu, ch) => {
          const gotSum = cpu.readByte(0x8500);
          const gotCarry = cpu.readByte(0x8501);
          const checks = [
            { name: "Sum at 8500H", got: hex2(gotSum), want: hex2(ch.expectedSum), ok: gotSum === ch.expectedSum },
            { name: "Carry at 8501H", got: hex2(gotCarry), want: hex2(ch.expectedCarry), ok: gotCarry === ch.expectedCarry },
          ];
          return { passed: checks.every((c) => c.ok), checks };
        },
      },
      {
        id: "2.2",
        expCode: "EXP 2.2",
        title: "8-Bit Subtraction (SUB & 2's Complement)",
        shortDesc: "Subtract [8200H] from [8300H] ([8300H] - [8200H]). Store Difference at 8500H & Borrow at 8501H.",
        plainExplain:
          "Read the wording carefully: 'subtract [8200H] FROM [8300H]' means `[8300H] - [8200H]`. Method A uses `SUB B` directly, where `CY = 1` indicates a borrow occurred (`8300H < 8200H`). Method B uses 2's Complement (`CMA` + `INR A` + `ADD`): here the hardware carry is inverted (`CY = 0` means borrow occurred, so `CMC` flips it into the true borrow bit!).",
        analogy: "Think of 2's complement like paying with a $100 note: instead of subtracting 35, you invert & add 1 (65) and add it. If it overflows 100 (CY=1), you had enough money (no borrow)!",
        visualType: "alu-carry",
        visualConfig: { op: "-", addrA: "8300H", addrB: "8200H", outSum: "8500H", outCarry: "8501H", valA: 0x45, valB: 0x72 },
        flowchart: [
          "START",
          "Initialize Borrow counter C = 00H",
          "Load [8200H] into B and [8300H] into A",
          "Compute A = A - B (SUB B) OR A + (~B + 1)",
          "If Borrow occurred -> set C = 01H",
          "Store Difference at 8500H, Borrow at 8501H",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
MVI C, 00H   ; Clear borrow register C
LDA 8200H    ; Load subtrahend [8200H]
MOV B, A     ; Store subtrahend in B
LDA 8300H    ; Load minuend [8300H] into A
SUB B        ; A = [8300H] - [8200H]
JNC STORE    ; If CY = 0, no borrow occurred
INR C        ; Borrow occurred -> C = 01H
STORE: STA 8500H ; Difference -> 8500H
MOV A, C
STA 8501H    ; Borrow (00 or 01) -> 8501H
HLT`,
        altMethods: [
          {
            label: "Method 2: 2's Complement (CMA + INR A + ADD)",
            code: `ORG 8000H
MVI C, 00H   ; Clear borrow register C
LDA 8200H    ; Load subtrahend [8200H]
CMA          ; 1's complement of subtrahend
INR A        ; 2's complement = ~[8200H] + 1
LXI H, 8300H ; Point HL to minuend [8300H]
ADD M        ; Add minuend + 2's comp
JC DONE      ; In 2's comp add, CY=1 means NO borrow!
INR C        ; CY=0 means borrow occurred -> C = 01H
DONE: STA 8500H ; Store difference at 8500H
MOV A, C
STA 8501H    ; Store borrow (00 or 01) at 8501H
HLT`,
          },
        ],
        sampleInputs: { "8200": 0x25, "8300": 0x68 },
        sampleOutputs: [
          { addr: "8500H (Diff)", val: "43H" },
          { addr: "8501H (Borrow)", val: "00H" },
        ],
        viva: [
          {
            q: "In 2's complement subtraction (`A + (~B + 1)`), what does `CY = 1` mean?",
            options: [
              "There is NO borrow (result is positive or zero)",
              "There IS a borrow (result is negative)",
              "Overflow happened in register C",
            ],
            answer: 0,
            explain: "Unlike `SUB`, 2's complement addition sets `CY = 1` when no borrow was needed, and `CY = 0` when a borrow occurred.",
          },
          {
            q: "Why does `SUB B` store `D0H` when subtracting `50H` from `20H`?",
            options: [
              "Because 20H - 50H = -30H, whose 8-bit 2's complement representation is D0H with Borrow=1",
              "Because 8085 converts negative numbers to ASCII",
              "Because 50H - 20H = 30H is inverted",
            ],
            answer: 0,
            explain: "8-bit wrap-around `(0x20 - 0x50) & 0xFF = 0xD0` (2's complement of `0x30`), and `CY` becomes `1`.",
          },
        ],
        generateChallenge: () => {
          const x8200 = randByte(0x20, 0xd0);
          const x8300 = randByte(0x15, 0xc5);
          const diff = (x8300 - x8200) & 0xff;
          const borrow = x8300 < x8200 ? 1 : 0;
          return {
            label: `Compute [8300H] (${hex2(x8300)}H) - [8200H] (${hex2(x8200)}H) -> Diff at 8500H, Borrow at 8501H.`,
            inputs: { "8200": x8200, "8300": x8300 },
            expectedDiff: diff,
            expectedBorrow: borrow,
          };
        },
        grade: (cpu, ch) => {
          const gotDiff = cpu.readByte(0x8500);
          const gotBorrow = cpu.readByte(0x8501);
          const checks = [
            { name: "Difference at 8500H", got: hex2(gotDiff), want: hex2(ch.expectedDiff), ok: gotDiff === ch.expectedDiff },
            { name: "Borrow at 8501H", got: hex2(gotBorrow), want: hex2(ch.expectedBorrow), ok: gotBorrow === ch.expectedBorrow },
          ];
          return { passed: checks.every((c) => c.ok), checks };
        },
      },
    ],
  },
  {
    id: 3,
    title: "Level 3: Logic Gates, Series & BCD Sum",
    sourceTag: "Assignment 3",
    summary: "Perform bitwise OR/XOR/AND, sum a 10-byte array, and add 8 BCD numbers using DAA.",
    experiments: [
      {
        id: "3.1",
        expCode: "EXP 3.1",
        title: "Logical OR, XOR, and AND of Two Numbers",
        shortDesc: "Inputs at 8500H & 8501H. Store OR at 8600H, XOR at 8601H, and AND at 8602H.",
        plainExplain:
          "Logical instructions compare each pair of bits (`D7..D0`) independently with no carry between bits. Keep one number safe in register `B` (`MOV B, A`), and keep reloading the second number from `8501H` into `A` (or keep it in `C`) before running `ORA B`, `XRA B`, and `ANA B`.",
        analogy: "Think of 8 parallel light switches: OR turns on if either is ON; XOR turns on if they differ; AND turns on only if both are ON.",
        visualType: "bitwise-gates",
        visualConfig: { a: 0xaa, b: 0x3c },
        flowchart: [
          "START",
          "Load [8500H] into B and [8501H] into C",
          "A = C; A = A OR B -> Store at 8600H",
          "A = C; A = A XOR B -> Store at 8601H",
          "A = C; A = A AND B -> Store at 8602H",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LXI H, 8500H ; Point HL to first input
MOV B, M     ; B = [8500H]
INX H        ; Point HL to 8501H
MOV C, M     ; C = [8501H]
MOV A, C     ; Load second byte into A
ORA B        ; Bitwise OR
STA 8600H    ; Store OR result
MOV A, C     ; Reload second byte
XRA B        ; Bitwise XOR
STA 8601H    ; Store XOR result
MOV A, C     ; Reload second byte
ANA B        ; Bitwise AND
STA 8602H    ; Store AND result
HLT`,
        sampleInputs: { "8500": 0xaa, "8501": 0x3c },
        sampleOutputs: [
          { addr: "8600H (OR)", val: "BEH" },
          { addr: "8601H (XOR)", val: "96H" },
          { addr: "8602H (AND)", val: "28H" },
        ],
        viva: [
          {
            q: "What happens to the Carry Flag (CY) after `ANA`, `ORA`, or `XRA`?",
            options: ["CY is always reset to 0", "CY becomes 1 if result is non-zero", "CY stays unchanged"],
            answer: 0,
            explain: "All bitwise logic instructions (`ANA`, `ORA`, `XRA`, `ANI`, `ORI`, `XRI`) clear the Carry Flag (`CY = 0`).",
          },
          {
            q: "What quick trick clears the Accumulator to 00H in just 1 byte?",
            options: ["XRA A", "ORA A", "CMA"],
            answer: 0,
            explain: "XORing any byte with itself (`XRA A`) always gives `00H` in 1 byte (4 T-states), faster and smaller than `MVI A, 00H` (2 bytes).",
          },
        ],
        generateChallenge: () => {
          const a = randByte(0x10, 0xff);
          const b = randByte(0x10, 0xff);
          return {
            label: `Find OR (8600H), XOR (8601H), AND (8602H) of [8500H]=${hex2(a)}H and [8501H]=${hex2(b)}H.`,
            inputs: { "8500": a, "8501": b },
            a, b,
          };
        },
        grade: (cpu, ch) => {
          const orVal = ch.a | ch.b;
          const xorVal = ch.a ^ ch.b;
          const andVal = ch.a & ch.b;
          const checks = [
            { name: "OR at 8600H", got: hex2(cpu.readByte(0x8600)), want: hex2(orVal), ok: cpu.readByte(0x8600) === orVal },
            { name: "XOR at 8601H", got: hex2(cpu.readByte(0x8601)), want: hex2(xorVal), ok: cpu.readByte(0x8601) === xorVal },
            { name: "AND at 8602H", got: hex2(cpu.readByte(0x8602)), want: hex2(andVal), ok: cpu.readByte(0x8602) === andVal },
          ];
          return { passed: checks.every((c) => c.ok), checks };
        },
      },
      {
        id: "3.2",
        expCode: "EXP 3.2",
        title: "Addition of 10 Successive Bytes",
        shortDesc: "Add 10 bytes starting at 8100H (8100H–8109H). Store 16-bit Sum in 8200H (LSB) & 8201H (MSB).",
        plainExplain:
          "Use `HL` as a moving pointer starting at `8100H`, `B` as a countdown loop counter (`0AH` = 10), `A` for the running 8-bit sum, and `C` for carries/overflows. Every `ADD M` adds the current array element; if `CY = 1`, increment `C`. Then `INX H` moves to the next byte and `DCR B` + `JNZ` repeats until all 10 numbers are summed.",
        analogy: "Like adding 10 receipts with a pocket calculator that only shows 2 digits—every time it wraps past FFH, you add 1 tally mark in Register C.",
        visualType: "array-loop",
        visualConfig: { startAddr: "8100H", count: 10, outLow: "8200H", outHigh: "8201H" },
        flowchart: [
          "START",
          "Set HL = 8100H, Counter B = 0AH (10), Sum A = 00H, Carry C = 00H",
          "Add [HL] to A (ADD M)",
          "If CY = 1, increment C (INR C)",
          "Increment pointer HL (INX H), Decrement counter B (DCR B)",
          "Is B == 0? If No, repeat loop",
          "Store Sum (A) at 8200H and Carry (C) at 8201H",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LXI H, 8100H ; Start of 10-byte array
MVI B, 0AH   ; Counter = 10 decimal (0AH)
MVI C, 00H   ; High byte (carry tally) = 0
MVI A, 00H   ; Running sum = 0
LOOP: ADD M  ; A = A + [HL]
JNC NEXT     ; Skip carry tally if CY = 0
INR C        ; Carry occurred -> C = C + 1
NEXT: INX H  ; Next memory address
DCR B        ; Decrement loop counter
JNZ LOOP     ; Repeat while B != 0
STA 8200H    ; Store LSB of sum at 8200H
MOV A, C
STA 8201H    ; Store MSB (carry) at 8201H
HLT`,
        sampleInputs: {
          "8100": 0x20, "8101": 0x35, "8102": 0x40, "8103": 0x55, "8104": 0x10,
          "8105": 0x80, "8106": 0x25, "8107": 0x15, "8108": 0x30, "8109": 0x45,
        },
        sampleOutputs: [
          { addr: "8200H (LSB)", val: "B9H" },
          { addr: "8201H (MSB)", val: "02H" },
        ],
        viva: [
          {
            q: "Why do we use `INX H` instead of `INR L` when traversing arrays?",
            options: [
              "INX H updates the full 16-bit HL pair (handles page boundary crossings like 81FFH -> 8200H) without changing flags",
              "INX H clears the Carry Flag",
              "INR L is invalid in 8085",
            ],
            answer: 0,
            explain: "`INX H` safely increments the 16-bit pair and leaves the Carry Flag untouched for our loop/math!",
          },
        ],
        generateChallenge: () => {
          const inputs = {};
          let total = 0;
          for (let i = 0; i < 10; i++) {
            const v = randByte(0x10, 0x90);
            inputs[hex4(0x8100 + i)] = v;
            total += v;
          }
          return {
            label: "Sum the 10 bytes from 8100H..8109H and store LSB at 8200H, MSB at 8201H.",
            inputs,
            expectedTotal: total,
          };
        },
        grade: (cpu, ch) => {
          const lsb = cpu.readByte(0x8200);
          const msb = cpu.readByte(0x8201);
          const wantLsb = ch.expectedTotal & 0xff;
          const wantMsb = (ch.expectedTotal >> 8) & 0xff;
          const checks = [
            { name: "LSB at 8200H", got: hex2(lsb), want: hex2(wantLsb), ok: lsb === wantLsb },
            { name: "MSB at 8201H", got: hex2(msb), want: hex2(wantMsb), ok: msb === wantMsb },
          ];
          return { passed: checks.every((c) => c.ok), checks };
        },
      },
      {
        id: "3.3",
        expCode: "EXP 3.3",
        title: "Addition of 8 BCD Numbers (with DAA)",
        shortDesc: "Add 8 packed BCD numbers starting at 8500H. Store BCD result in 8600H (LSB) & 8601H (MSB).",
        plainExplain:
          "In BCD (Binary Coded Decimal), each nibble represents digits `0–9` (so `29H` means decimal 29, never `2AH`). Normal binary addition (`29H + 18H = 41H`) gives invalid hex nibbles (`9+8=11H`? Actually `29+18=41H` instead of `47`!). Running **`DAA`** right after `ADD M` fixes any digit > 9 by adding `06H` / `60H` and sets `CY=1` when the 2-digit BCD sum crosses 99!",
        analogy: "`DAA` is like a decimal translator that says: 'Wait, 0x1A isn't a real decimal score—add 6 to carry into the tens place (`0x20`)!'",
        visualType: "bcd-daa",
        visualConfig: { startAddr: "8500H", count: 8, outLow: "8600H", outHigh: "8601H" },
        flowchart: [
          "START",
          "HL = 8500H, Counter B = 08H, A = 00H, Carry C = 00H",
          "ADD M (binary add next BCD byte)",
          "DAA (Decimal Adjust Accumulator to valid BCD)",
          "If CY = 1 -> increment BCD carry C",
          "INX H, DCR B; loop while B != 0",
          "Store A at 8600H and C at 8601H",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LXI H, 8500H ; Point HL to 8 BCD bytes
MVI B, 08H   ; Counter = 8 numbers
MVI C, 00H   ; Hundreds-digit carry counter
MVI A, 00H   ; Sum = 00 BCD
LOOP: ADD M  ; Binary add next BCD number
DAA          ; Adjust A back into packed BCD
JNC NEXT     ; If sum <= 99, skip carry increment
INR C        ; Sum crossed 99 -> add 1 to hundreds
NEXT: INX H  ; Next BCD element
DCR B
JNZ LOOP
STA 8600H    ; Store lower 2 BCD digits
MOV A, C
STA 8601H    ; Store hundreds BCD digit
HLT`,
        sampleInputs: {
          "8500": 0x15, "8501": 0x25, "8502": 0x35, "8503": 0x45,
          "8504": 0x12, "8505": 0x28, "8506": 0x19, "8507": 0x21,
        },
        sampleOutputs: [
          { addr: "8600H (BCD Low)", val: "00H" },
          { addr: "8601H (BCD High)", val: "02H" },
        ],
        viva: [
          {
            q: "Which flag besides CY does `DAA` inspect to decide whether to add 06H?",
            options: ["Auxiliary Carry (AC) flag", "Parity (P) flag", "Sign (S) flag"],
            answer: 0,
            explain: "`DAA` checks the **Auxiliary Carry (AC)** flag (carry from bit 3 to bit 4) and low nibble > 9 to add `06H`, and checks `CY` / high nibble > 9 to add `60H`.",
          },
          {
            q: "Can `DAA` be used after `SUB` in the 8085?",
            options: [
              "No, 8085 DAA only adjusts addition (ADD/ADC/ADI/ACI), not subtraction",
              "Yes, it works identically for SUB",
              "Only if Carry is 0",
            ],
            answer: 0,
            explain: "Unlike x86 (which has DAS), the 8085 `DAA` works strictly after BCD **addition**.",
          },
        ],
        generateChallenge: () => {
          const inputs = {};
          let bcdDecSum = 0;
          for (let i = 0; i < 8; i++) {
            const bcd = randBcdByte(9);
            inputs[hex4(0x8500 + i)] = bcd;
            bcdDecSum += ((bcd >> 4) * 10) + (bcd & 0x0f);
          }
          const low2 = bcdDecSum % 100;
          const high2 = Math.floor(bcdDecSum / 100);
          const toBcd = (n) => ((Math.floor(n / 10) << 4) | (n % 10)) & 0xff;
          return {
            label: "Add the 8 packed BCD numbers from 8500H..8507H -> store BCD sum in 8600H & 8601H.",
            inputs,
            wantLow: toBcd(low2),
            wantHigh: toBcd(high2),
          };
        },
        grade: (cpu, ch) => {
          const gotLow = cpu.readByte(0x8600);
          const gotHigh = cpu.readByte(0x8601);
          const checks = [
            { name: "BCD Low at 8600H", got: hex2(gotLow), want: hex2(ch.wantLow), ok: gotLow === ch.wantLow },
            { name: "BCD High at 8601H", got: hex2(gotHigh), want: hex2(ch.wantHigh), ok: gotHigh === ch.wantHigh },
          ];
          return { passed: checks.every((c) => c.ok), checks };
        },
      },
    ],
  },
];
