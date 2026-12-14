import { hex2, hex4, randByte, randBcdByte } from "./experimentHelpers.js";

export const LEVELS_6_7 = [
  {
    id: 6,
    title: "Level 6: Conversions, Fibonacci & Signs",
    sourceTag: "Assignment 6",
    summary: "Convert Hex digits to ASCII, generate the Fibonacci sequence, and classify signed bytes.",
    experiments: [
      {
        id: "6.1",
        expCode: "EXP 6.1",
        title: "Hexadecimal Digit to ASCII Conversion",
        shortDesc: "Convert hex digit (0–F) in 8200H to its ASCII code (30H–39H or 41H–46H) at 8300H.",
        plainExplain:
          "Look at an ASCII table: digits `'0'`–`'9'` live at `30H–39H` (just add `30H`!), while letters `'A'`–`'F'` (`0AH–0FH`) live at `41H–46H` (notice `0AH + 37H = 41H`!). So compare the digit with `0AH` (`CPI 0AH`): if `< 0AH` (`CY = 1`), add `30H`; otherwise add `37H` (i.e., add `07H` then `30H`)!",
        analogy: "ASCII digits 0–9 and letters A–F have a 7-code gap (`3AH`–`40H`, punctuation like `:`, `;`, `<`, `=`, `>`, `?`, `@`) sitting between them—that's why letters add an extra `+07H`!",
        visualType: "ascii-map",
        visualConfig: { digit: 0x0c },
        flowchart: [
          "START",
          "Load hex nibble (00H–0FH) from 8200H into A (ANI 0FH)",
          "Compare A with 0AH (CPI 0AH)",
          "Is A < 0AH (CY = 1)? If No -> add 07H (ADI 07H)",
          "Add 30H (ADI 30H)",
          "Store ASCII code at 8300H",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LDA 8200H    ; Load hex value
ANI 0FH      ; Keep lower nibble (00H–0FH)
CPI 0AH      ; Compare with 10 (0AH)
JC DIGIT     ; If < 10, skip letter offset
ADI 07H      ; Add +07H gap for A–F
DIGIT: ADI 30H ; Add 30H ASCII base
STA 8300H    ; Store ASCII byte at 8300H
HLT`,
        sampleInputs: { "8200": 0x0b },
        sampleOutputs: [{ addr: "8300H", val: "42H ('B')" }],
        viva: [
          {
            q: "Why do hex letters A–F add `37H` (`07H + 30H`) instead of `30H`?",
            options: [
              "Because 7 punctuation characters sit between ASCII '9' (39H) and 'A' (41H)",
              "Because 8085 counts A–F starting at 17",
              "Because CPI 0AH adds 07H automatically",
            ],
            answer: 0,
            explain: "From `'9'` (`39H`) to `'A'` (`41H`) is `08H` steps (`39H + 08H = 41H`), which is `07H` extra beyond `+1`.",
          },
        ],
        generateChallenge: () => {
          const hexDigit = Math.floor(Math.random() * 16);
          const want = hexDigit < 10 ? 0x30 + hexDigit : 0x37 + hexDigit;
          return {
            label: `Convert hex digit ${hex2(hexDigit)}H at 8200H to ASCII at 8300H.`,
            inputs: { "8200": hexDigit },
            wantAscii: want,
          };
        },
        grade: (cpu, ch) => {
          const got = cpu.readByte(0x8300);
          return {
            passed: got === ch.wantAscii,
            checks: [{ name: "ASCII at 8300H", got: hex2(got), want: hex2(ch.wantAscii), ok: got === ch.wantAscii }],
          };
        },
      },
      {
        id: "6.2",
        expCode: "EXP 6.2",
        title: "First 10 Elements of Fibonacci Series",
        shortDesc: "Generate F(1)=1, F(2)=1, F(i)=F(i-1)+F(i-2) for 10 terms starting at 9000H.",
        plainExplain:
          "Start by writing the first two terms (`01H, 01H`) directly at `9000H` and `9001H` using registers `B = 01H` and `C = 01H`. That leaves `08H` (8) more terms to compute! In each loop step, `A = B + C`, store `A` into memory, and slide the two registers forward (`B = C`, `C = A`).",
        analogy: "Think of a two-seat window sliding down the sequence: `[B, C]` adds together to make the next number `A`, then `C` moves into `B` and `A` moves into `C`.",
        visualType: "array-loop",
        visualConfig: { startAddr: "9000H", count: 10, previewHex: ["01", "01", "02", "03", "05", "08", "0D", "15", "22", "37"] },
        flowchart: [
          "START",
          "HL = 9000H; Store F(1)=01H at 9000H, F(2)=01H at 9001H",
          "Set B = 01H, C = 01H, Counter D = 08H (remaining 8 terms)",
          "INX H to 9002H",
          "Loop: A = B + C; Store A at [HL]",
          "Shift window: B = C, C = A",
          "INX H, DCR D; repeat while D != 0",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LXI H, 9000H ; Output array start
MVI B, 01H   ; F(1) = 1
MOV M, B     ; [9000H] = 01H
INX H
MVI C, 01H   ; F(2) = 1
MOV M, C     ; [9001H] = 01H
MVI D, 08H   ; 8 terms remaining (total 10)
LOOP: INX H  ; Next output address
MOV A, B
ADD C        ; F(i) = F(i-2) + F(i-1)
MOV M, A     ; Store F(i)
MOV B, C     ; Shift window: B = old C
MOV C, A     ; C = new term
DCR D
JNZ LOOP
HLT`,
        sampleInputs: {},
        sampleOutputs: [{ addr: "9000H–9009H", val: "01 01 02 03 05 08 0D 15 22 37" }],
        viva: [
          {
            q: "What is the 10th Fibonacci term stored at `9009H` in hexadecimal?",
            options: ["37H (which is 55 in decimal)", "55H", "22H"],
            answer: 0,
            explain: "The 10th Fibonacci number is decimal 55 (`1, 1, 2, 3, 5, 8, 13, 21, 34, 55`), which in hex is `37H` (`3×16 + 7 = 55`).",
          },
        ],
        generateChallenge: () => ({
          label: "Generate the first 10 Fibonacci numbers (F1=1, F2=1) at 9000H–9009H.",
          inputs: {},
          expected: [1, 1, 2, 3, 5, 8, 13, 21, 34, 55],
        }),
        grade: (cpu, ch) => {
          const checks = ch.expected.map((want, i) => {
            const addr = 0x9000 + i;
            const got = cpu.readByte(addr);
            return { name: `F(${i + 1}) at ${hex4(addr)}H`, got: hex2(got), want: hex2(want), ok: got === want };
          });
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
      {
        id: "6.3",
        expCode: "EXP 6.3",
        title: "Count Positive & Negative Signed Numbers",
        shortDesc: "Series starts at 8400H, length N at 8500H. Store Positive count at 8600H & Negative count at 8601H.",
        plainExplain:
          "In 8-bit signed numbers (2's complement), the leftmost bit **`D7`** tells the sign! If `D7 = 1` (values `80H–FFH`), the number is **negative**; if `D7 = 0` (`00H–7FH`), it's **non-negative/positive**. Rotating left (`RAL` or `RLC`) moves `D7` straight into the Carry Flag (`CY`), or `ORA A` sets the Sign Flag (`S`) so `JM` jumps on negative!",
        analogy: "Bit D7 is the sign badge on every byte—either check the badge directly with `ORA A` + `JM`, or slide D7 into the Carry Flag with `RAL` + `JC`.",
        visualType: "bit-inspector",
        visualConfig: { testByte: 0xf4, highlightBit: 7, label: "D7 = Sign Bit (1 = Negative, 0 = Positive)" },
        flowchart: [
          "START",
          "Load N from 8500H into C; HL = 8400H",
          "Pos count D = 00H, Neg count E = 00H",
          "Read A = [HL]; test Sign bit D7 (ORA A or RAL)",
          "If negative -> INR E, else -> INR D",
          "INX H, DCR C; loop while C != 0",
          "Store D at 8600H (Pos) and E at 8601H (Neg)",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LDA 8500H    ; Load array count N
MOV C, A
LXI H, 8400H ; Series start address
MVI D, 00H   ; Positive counter = 0
MVI E, 00H   ; Negative counter = 0
INR C
DCR C
JZ DONE
LOOP: MOV A, M ; Read byte
ORA A        ; Update Sign Flag S from bit D7
JM NEG       ; If S = 1 (D7 = 1), negative!
INR D        ; Otherwise positive
JMP NEXT
NEG: INR E   ; Negative count + 1
NEXT: INX H
DCR C
JNZ LOOP
DONE: MOV A, D
STA 8600H    ; Positive count -> 8600H
MOV A, E
STA 8601H    ; Negative count -> 8601H
HLT`,
        sampleInputs: {
          "8500": 0x06,
          "8400": 0x25, "8401": 0x8a, "8402": 0x10,
          "8403": 0xf2, "8404": 0x7f, "8405": 0x80,
        },
        sampleOutputs: [
          { addr: "8600H (Pos)", val: "03H" },
          { addr: "8601H (Neg)", val: "03H" },
        ],
        viva: [
          {
            q: "Why did we write `ORA A` right after `MOV A, M`?",
            options: [
              "Because `MOV` does not update flags, while `ORA A` keeps `A` identical and sets the Sign Flag (S)",
              "Because `ORA A` clears D7",
              "Because `ORA A` turns negative numbers positive",
            ],
            answer: 0,
            explain: "Data transfer instructions like `MOV` never alter flags. `ORA A` (or `ANA A`) leaves `A` unchanged while updating `S, Z, P`!",
          },
        ],
        generateChallenge: () => {
          const n = 6;
          const inputs = { "8500": n };
          let pos = 0, neg = 0;
          for (let i = 0; i < n; i++) {
            const v = randByte(0x01, 0xff);
            inputs[hex4(0x8400 + i)] = v;
            if ((v & 0x80) !== 0) neg++; else pos++;
          }
          return {
            label: "Count Positive (8600H) & Negative (8601H) bytes in 8400H–8405H (N=6 at 8500H).",
            inputs, pos, neg,
          };
        },
        grade: (cpu, ch) => {
          const gotPos = cpu.readByte(0x8600);
          const gotNeg = cpu.readByte(0x8601);
          const checks = [
            { name: "Positive Count (8600H)", got: hex2(gotPos), want: hex2(ch.pos), ok: gotPos === ch.pos },
            { name: "Negative Count (8601H)", got: hex2(gotNeg), want: hex2(ch.neg), ok: gotNeg === ch.neg },
          ];
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
    ],
  },
  {
    id: 7,
    title: "Level 7: Odd/Even, Max/Min & Sorting",
    sourceTag: "Assignment 7",
    summary: "Filter odd and even numbers into separate blocks, find Max & Min, and sort arrays with Bubble Sort.",
    experiments: [
      {
        id: "7.1",
        expCode: "EXP 7.1",
        title: "Separate Odd & Even Numbers in a Series",
        shortDesc: "Series starts at 8200H, N at 8300H. Store Odd bytes from 8400H and Even bytes from 8500H.",
        plainExplain:
          "How do you tell if a binary number is Odd or Even? Only the rightmost bit **`D0`** matters! If `D0 = 1`, it's Odd; if `D0 = 0`, it's Even. `ANI 01H` isolates bit `D0`: `JZ` means Even, `JNZ` means Odd! Using two clean passes (Pass 1 writes all Odds to `8400H+`, Pass 2 writes all Evens to `8500H+`) keeps pointers simple with zero stack tricks.",
        analogy: "Think of sorting red and blue marbles into two bowls (`8400H` and `8500H`): look at the bottom bit `D0` (`ANI 01H`), and drop each byte in its matching bowl.",
        visualType: "bit-inspector",
        visualConfig: { testByte: 0x37, highlightBit: 0, label: "D0 = Parity LSB (1 = Odd, 0 = Even)" },
        flowchart: [
          "START",
          "Pass 1 (Odd): HL = 8200H, DE = 8400H, C = [8300H]",
          "Test [HL] with ANI 01H; if != 0, copy [HL] to [DE], INX D",
          "INX H, DCR C; loop until Pass 1 done",
          "Pass 2 (Even): HL = 8200H, DE = 8500H, C = [8300H]",
          "Test [HL] with ANI 01H; if == 0, copy [HL] to [DE], INX D",
          "INX H, DCR C; loop until Pass 2 done -> STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LDA 8300H    ; Load N
MOV C, A
LXI H, 8200H ; Input series start
LXI D, 8400H ; Odd output start
ODD_LP: MOV A, M
ANI 01H      ; Check D0 bit
JZ SKIP_O    ; If D0 == 0, it's even
MOV A, M     ; Reload original byte
STAX D       ; Store odd number at [DE]
INX D
SKIP_O: INX H
DCR C
JNZ ODD_LP
; --- Pass 2: Even numbers -> 8500H ---
LDA 8300H
MOV C, A
LXI H, 8200H
LXI D, 8500H ; Even output start
EVN_LP: MOV A, M
ANI 01H
JNZ SKIP_E   ; If D0 == 1, it's odd
MOV A, M
STAX D       ; Store even number at [DE]
INX D
SKIP_E: INX H
DCR C
JNZ EVN_LP
HLT`,
        sampleInputs: {
          "8300": 0x06,
          "8200": 0x11, "8201": 0x24, "8202": 0x37,
          "8203": 0x48, "8204": 0x53, "8205": 0x6a,
        },
        sampleOutputs: [
          { addr: "8400H–8402H (Odd)", val: "11 37 53" },
          { addr: "8500H–8502H (Even)", val: "24 48 6A" },
        ],
        viva: [
          {
            q: "Why did we reload `MOV A, M` before `STAX D` after `ANI 01H`?",
            options: [
              "Because `ANI 01H` overwrites `A` with 00H or 01H, wiping the original byte",
              "Because `STAX D` clears `A`",
              "Because `ANI 01H` increments `HL`",
            ],
            answer: 0,
            explain: "`ANI 01H` changes `A` to `00H` or `01H`, so you must reload the original byte (from `M` or a backup register like `B`) before storing it.",
          },
        ],
        generateChallenge: () => {
          const n = 6;
          const inputs = { "8300": n };
          const odds = [], evens = [];
          for (let i = 0; i < n; i++) {
            const v = randByte(0x10, 0xee);
            inputs[hex4(0x8200 + i)] = v;
            if (v % 2 === 1) odds.push(v); else evens.push(v);
          }
          return {
            label: "Separate Odd (8400H+) & Even (8500H+) bytes from 8200H–8205H (N=6 at 8300H).",
            inputs, odds, evens,
          };
        },
        grade: (cpu, ch) => {
          const checks = [];
          ch.odds.forEach((want, i) => {
            const addr = 0x8400 + i;
            const got = cpu.readByte(addr);
            checks.push({ name: `Odd[${i}] (${hex4(addr)}H)`, got: hex2(got), want: hex2(want), ok: got === want });
          });
          ch.evens.forEach((want, i) => {
            const addr = 0x8500 + i;
            const got = cpu.readByte(addr);
            checks.push({ name: `Even[${i}] (${hex4(addr)}H)`, got: hex2(got), want: hex2(want), ok: got === want });
          });
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
      {
        id: "7.2",
        expCode: "EXP 7.2",
        title: "Maximum & Minimum of N Numbers",
        shortDesc: "N is at 8000H, numbers start at 8001H. Store Maximum at 8100H and Minimum at 8101H.",
        plainExplain:
          "Pick the very first number (`8001H`) as your starting champion `Max` and `Min`. Then scan the remaining `N - 1` numbers: whenever `[HL] > Max`, crown `[HL]` as the new `Max` (`CMP M` sets `CY = 1` when `Max < [HL]`); whenever `[HL] < Min`, update `Min` (`CMP M` sets `CY = 0` and `Z = 0` when `Min > [HL]`).",
        analogy: "Think of a high-score board: put the 1st player's score at the top (`Max`) and bottom (`Min`), then check every remaining player one by one.",
        visualType: "array-bars",
        visualConfig: { mode: "maxmin", countAddr: "8000H", dataAddr: "8001H", values: [0x24, 0x8c, 0x15, 0x67, 0x9e, 0x3b] },
        flowchart: [
          "START",
          "HL = 8000H; Counter C = [HL] - 1; INX H to 8001H",
          "Initialize Max (D) = [8001H] and Min (E) = [8001H]",
          "Loop: INX H; Compare D with [HL] (if D < [HL], D = [HL])",
          "Compare E with [HL] (if E > [HL], E = [HL])",
          "DCR C; repeat while C != 0",
          "Store Max (D) at 8100H and Min (E) at 8101H",
          "STOP (HLT)",
        ],
        startAddress: 0x8200,
        code: `ORG 8200H
LXI H, 8000H ; Address of N
MOV C, M     ; C = N
DCR C        ; Remaining comparisons = N - 1
INX H        ; Point to first element 8001H
MOV D, M     ; D = initial Max
MOV E, M     ; E = initial Min
LOOP: INX H  ; Next element
MOV A, D
CMP M        ; Compare Max with [HL]
JNC CHKMIN   ; If Max >= [HL], keep D
MOV D, M     ; New Max found!
CHKMIN: MOV A, E
CMP M        ; Compare Min with [HL]
JC NEXT      ; If Min < [HL], keep E
MOV E, M     ; New Min found!
NEXT: DCR C
JNZ LOOP
MOV A, D
STA 8100H    ; Store Maximum at 8100H
MOV A, E
STA 8101H    ; Store Minimum at 8101H
HLT`,
        sampleInputs: {
          "8000": 0x06,
          "8001": 0x24, "8002": 0x8c, "8003": 0x15,
          "8004": 0x67, "8005": 0x9e, "8006": 0x3b,
        },
        sampleOutputs: [
          { addr: "8100H (Max)", val: "9EH" },
          { addr: "8101H (Min)", val: "15H" },
        ],
        viva: [
          {
            q: "Note: why did we place this program at `8200H` instead of `8000H`?",
            options: [
              "Because the input count and array sit at 8000H–8006H, so code must live in a different memory range",
              "Because 8085 cannot run code at 8000H",
              "Because CMP only works above 8200H",
            ],
            answer: 0,
            explain: "Never store program code on top of your data addresses (`8000H+`)—in exams, always check the data addresses first and pick a clean code origin like `8200H` or `8500H`!",
          },
        ],
        generateChallenge: () => {
          const n = 6;
          const inputs = { "8000": n };
          const arr = [];
          for (let i = 1; i <= n; i++) {
            const v = randByte(0x08, 0xf5);
            inputs[hex4(0x8000 + i)] = v;
            arr.push(v);
          }
          return {
            label: "Find Max (8100H) and Min (8101H) of N=6 bytes at 8001H–8006H (N at 8000H). Code at 8200H.",
            inputs,
            wantMax: Math.max(...arr),
            wantMin: Math.min(...arr),
          };
        },
        grade: (cpu, ch) => {
          const gotMax = cpu.readByte(0x8100);
          const gotMin = cpu.readByte(0x8101);
          const checks = [
            { name: "Maximum (8100H)", got: hex2(gotMax), want: hex2(ch.wantMax), ok: gotMax === ch.wantMax },
            { name: "Minimum (8101H)", got: hex2(gotMin), want: hex2(ch.wantMin), ok: gotMin === ch.wantMin },
          ];
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
      {
        id: "7.3",
        expCode: "EXP 7.3",
        title: "Sort N Numbers (Ascending & Descending)",
        shortDesc: "N is at 8000H, data at 8001H+. Sort in-place in Ascending (or Descending) order using Bubble Sort.",
        plainExplain:
          "Bubble Sort uses two nested loops: compare adjacent neighbors `[HL]` and `[HL+1]`. For **Ascending** order, if `[HL] > [HL+1]`, swap them! After `N - 1` inner comparisons, the biggest element bubbles to the end. Repeat the outer pass `N - 1` times until the whole list is sorted. For **Descending** order, simply flip the swap condition (`[HL] < [HL+1]`, i.e., `JNC` -> `JC`).",
        analogy: "Like sorting playing cards by walking down the row and swapping any two neighbors that are in the wrong order—repeat passes until nothing needs swapping.",
        visualType: "array-bars",
        visualConfig: { mode: "sort", countAddr: "8000H", dataAddr: "8001H", values: [0x55, 0x12, 0x90, 0x34, 0x71] },
        flowchart: [
          "START (Program at 8200H so 8000H+ data stays safe)",
          "Outer counter B = [8000H] - 1",
          "Inner pass: HL = 8001H, Inner counter C = [8000H] - 1",
          "Compare A = [HL] with [HL+1] (INX H; CMP M)",
          "For Ascending: if A > [HL] (CY=0 & Z=0), swap [HL] and [HL-1]",
          "DCR C -> Inner loop; DCR B -> Outer loop",
          "STOP (HLT)",
        ],
        startAddress: 0x8200,
        code: `ORG 8200H
LDA 8000H    ; Load N
DCR A
MOV B, A     ; Outer pass count = N - 1
OUTER: LXI H, 8000H
MOV C, M     ; Inner count = N - 1
DCR C
INX H        ; Point HL to 8001H
INNER: MOV A, M ; A = current element
INX H        ; Point HL to next element
CMP M        ; Compare current vs next
JC NOSWAP    ; If current < next, already ascending
JZ NOSWAP    ; If equal, no swap needed
MOV D, M     ; Swap [HL] and [HL-1]
MOV M, A
DCX H
MOV M, D
INX H
NOSWAP: DCR C
JNZ INNER
DCR B
JNZ OUTER
HLT`,
        altMethods: [
          {
            label: "Descending Order Variant (JNC instead of JC)",
            code: `ORG 8200H
LDA 8000H
DCR A
MOV B, A
OUTER: LXI H, 8000H
MOV C, M
DCR C
INX H
INNER: MOV A, M
INX H
CMP M        ; Compare current vs next
JNC NOSWAP   ; If current >= next, already descending
MOV D, M     ; Swap [HL] and [HL-1]
MOV M, A
DCX H
MOV M, D
INX H
NOSWAP: DCR C
JNZ INNER
DCR B
JNZ OUTER
HLT`,
          },
        ],
        sampleInputs: { "8000": 0x05, "8001": 0x55, "8002": 0x12, "8003": 0x90, "8004": 0x34, "8005": 0x71 },
        sampleOutputs: [{ addr: "8001H–8005H (Asc)", val: "12 34 55 71 90" }],
        viva: [
          {
            q: "To switch from Ascending to Descending Bubble Sort, what single branch changes?",
            options: [
              "Change `JC` (skip swap when A < M) to `JNC` (skip swap when A >= M)",
              "Change `INX H` to `DCX H`",
              "Replace `CMP M` with `ADD M`",
            ],
            answer: 0,
            explain: "Flipping the comparison jump condition reverses whether larger or smaller numbers bubble to the end.",
          },
        ],
        generateChallenge: () => {
          const n = 5;
          const inputs = { "8000": n };
          const arr = [];
          for (let i = 1; i <= n; i++) {
            const v = randByte(0x10, 0xee);
            inputs[hex4(0x8000 + i)] = v;
            arr.push(v);
          }
          const sortedAsc = [...arr].sort((a, b) => a - b);
          return {
            label: "Sort N=5 bytes at 8001H–8005H in ASCENDING order (N=05 at 8000H). Put your code at 8200H.",
            inputs,
            sortedAsc,
          };
        },
        grade: (cpu, ch) => {
          const checks = ch.sortedAsc.map((want, i) => {
            const addr = 0x8001 + i;
            const got = cpu.readByte(addr);
            return { name: `Sorted[${i}] (${hex4(addr)}H)`, got: hex2(got), want: hex2(want), ok: got === want };
          });
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
    ],
  },
];
