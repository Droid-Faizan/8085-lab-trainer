import { hex2, hex4, randByte, randBcdByte } from "./experimentHelpers.js";

export const LEVELS_8_9 = [
  {
    id: 8,
    title: "Level 8: 8255 PPI Interfacing (DAC & ADC)",
    sourceTag: "Assignment 8",
    summary: "Interface an 8-bit DAC to draw waveforms on the built-in Virtual CRO, and read an 8-bit ADC via 8255.",
    experiments: [
      {
        id: "8.1",
        expCode: "EXP 8.1",
        title: "8255 DAC Waveform Generator (Square, Sawtooth, Triangle)",
        shortDesc: "Configure 8255 Port A as output (Control=80H) and output Square, Sawtooth, or Triangular waves to the CRO.",
        plainExplain:
          "The **8255 PPI** connects the 8085 to real-world hardware! Writing `80H` to the Control Register (`03H`) configures Ports A, B, and C as outputs. Sending bytes to Port A (`OUT 00H`) drives the DAC voltage (`00H = 0V`, `FFH = +5V`). Alternating `00H` and `FFH` creates a **Square wave**; ramping `00H -> FFH` creates a **Sawtooth**; ramping `00H -> FFH -> 00H` creates a **Triangular wave** on the CRO!",
        analogy: "Think of Port A (`00H`) as a digital dimmer knob from 0 to 255: flipping 0 ↔ 255 gives a square wave, climbing 0→255 and dropping gives a sawtooth!",
        visualType: "cro-dac",
        visualConfig: { portA: "00H", ctrlPort: "03H" },
        flowchart: [
          "START",
          "Initialize 8255: MVI A, 80H -> OUT 03H (All ports Output)",
          "Square: Output 00H -> Delay -> Output FFH -> Delay -> Repeat",
          "Sawtooth: Output A (00H..FFH) -> INR A -> Repeat",
          "Triangular: Ramp A up 00H->FFH, then ramp A down FFH->00H",
          "Observe waveform & frequency on Virtual CRO",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
; Square Wave (4 cycles for home test, or replace DCR D with JMP)
MVI A, 80H   ; Control Word: Port A = Output
OUT 03H      ; Write to 8255 Control Port (03H)
MVI D, 04H   ; Generate 4 clean CRO periods
WAVE: MVI A, 00H
OUT 00H      ; Low level (0V) to DAC Port A
MVI B, 08H   ; Half-period delay
DLY1: DCR B
JNZ DLY1
MVI A, FFH
OUT 00H      ; High level (+5V) to DAC Port A
MVI B, 08H   ; Half-period delay
DLY2: DCR B
JNZ DLY2
DCR D
JNZ WAVE
HLT`,
        altMethods: [
          {
            label: "Sawtooth Wave (00H -> FFH Ramp)",
            code: `ORG 8000H
MVI A, 80H   ; Port A = Output
OUT 03H
MVI D, 03H   ; 3 Sawtooth periods
MVI A, 00H
RAMP: OUT 00H ; Send step to DAC
ADI 10H      ; Step +16 so 3 cycles fit fast & clean
JNC RAMP
DCR D
JNZ RAMP
HLT`,
          },
          {
            label: "Triangular Wave (00H -> FFH -> 00H)",
            code: `ORG 8000H
MVI A, 80H   ; Port A = Output
OUT 03H
MVI D, 03H   ; 3 Triangular periods
TRI: MVI A, 00H
UP: OUT 00H  ; Rising edge
ADI 10H
CPI F0H
JC UP
DOWN: OUT 00H ; Falling edge
SUI 10H
JNC DOWN
DCR D
JNZ TRI
HLT`,
          },
        ],
        sampleInputs: {},
        sampleOutputs: [{ addr: "8255 Port A (00H)", val: "Square / Sawtooth / Triangle on Virtual CRO" }],
        viva: [
          {
            q: "What does Control Word `80H` do when sent to the 8255 Control Register (`03H`)?",
            options: [
              "Sets Mode 0 with Ports A, B, and C all configured as Outputs",
              "Sets Port A as Input and Port B as Output",
              "Resets the 8085 CPU",
            ],
            answer: 0,
            explain: "Bit 7 = 1 (Mode Set), Mode 0, and bits `D4, D3, D1, D0 = 0` set Ports A, B, and C as Outputs (`1000 0000 = 80H`).",
          },
          {
            q: "How do you increase the frequency of the DAC waveform without changing the hardware?",
            options: [
              "Decrease the delay loop counter (fewer T-states per cycle)",
              "Increase the delay loop counter",
              "Change MVI A, 80H to 90H",
            ],
            answer: 0,
            explain: "Frequency = `1 / Period`. A smaller delay count means fewer T-states per period, increasing the output frequency!",
          },
        ],
        generateChallenge: () => ({
          label: "Configure 8255 (OUT 03H) and output a toggling/ramping waveform to DAC Port A (OUT 00H) so Virtual CRO captures >= 4 samples.",
          inputs: {},
        }),
        grade: (cpu) => {
          const samples = cpu.ppi.dacHistory;
          const uniqueLevels = new Set(samples.map((s) => s.value));
          const checks = [
            { name: "8255 Port A Output Samples", got: `${samples.length} writes`, want: ">= 4 writes", ok: samples.length >= 4 },
            { name: "Waveform Voltage Transitions", got: `${uniqueLevels.size} distinct levels`, want: ">= 2 levels", ok: uniqueLevels.size >= 2 },
          ];
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
      {
        id: "8.2",
        expCode: "EXP 8.2",
        title: "8255 ADC Analog Signal Read",
        shortDesc: "Configure 8255 (Port A=Input, Port C Upper=Input EOC, Port C Lower=Output SOC), read ADC and store at 8500H.",
        plainExplain:
          "To read an analog voltage (`0–5V`) from an ADC chip via 8255: set Control Word `98H` (`Port A` = Input, `Port C Upper` = Input for EOC, `Port C Lower` = Output for SOC). Pulse **SOC** (Start of Conversion) HIGH then LOW on `PC0` (`OUT 02H`), wait until **EOC** (End of Conversion, `PC7`) goes HIGH (`IN 02H` + `ANI 80H`), then read the converted 8-bit digital number from `Port A` (`IN 00H`) and store it in `8500H`!",
        analogy: "Think of taking a photo with a camera: press the shutter (`SOC` pulse), wait for the ready light (`EOC = 1`), then read the number from `Port A`.",
        visualType: "adc-slider",
        visualConfig: { portA: "00H", portC: "02H", ctrlPort: "03H", outAddr: "8500H" },
        flowchart: [
          "START",
          "Send Control Word 98H to 8255 (Port A & PC_upper Input, PC_lower Output)",
          "Send SOC pulse on PC0: OUT 02H (01H) then OUT 02H (00H)",
          "Poll EOC on PC7: IN 02H -> ANI 80H -> JZ WAIT",
          "Read digital ADC byte from Port A (IN 00H)",
          "Store result at 8500H -> STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
MVI A, 98H   ; Port A=In, PC_up=In(EOC), PC_low=Out(SOC)
OUT 03H      ; Configure 8255 Control Port
MVI A, 01H
OUT 02H      ; SOC High (PC0 = 1)
MVI A, 00H
OUT 02H      ; SOC Low (PC0 = 0) to start conversion
WAIT: IN 02H ; Read Port C status
ANI 80H      ; Test EOC at bit 7 (PC7)
JZ WAIT      ; Wait until EOC = 1
IN 00H       ; Read converted 8-bit data from Port A
STA 8500H    ; Store digital reading at 8500H
HLT`,
        sampleInputs: { analogVolts: 2.5 },
        sampleOutputs: [{ addr: "8500H", val: "80H (at 2.50V)" }],
        viva: [
          {
            q: "Why does the Control Word change from `80H` (DAC) to `98H` (ADC)?",
            options: [
              "`98H` sets Port A and Port C upper (EOC) as Inputs while keeping Port C lower (SOC) as Output",
              "`98H` doubles the ADC voltage",
              "`98H` disables Port A",
            ],
            answer: 0,
            explain: "`98H` (`1001 1000` binary): `D4=1` makes Port A Input, `D3=1` makes Port C upper Input, `D0=0` makes Port C lower Output.",
          },
        ],
        generateChallenge: (cpu) => {
          const targetVolts = Number((1.2 + Math.random() * 3.1).toFixed(2));
          cpu.ppi.setAnalogVoltage(targetVolts);
          const wantByte = cpu.ppi.analogInputByte;
          return {
            label: `Virtual ADC set to ${targetVolts.toFixed(2)}V (${hex2(wantByte)}H). Read via 8255 Port A and store at 8500H.`,
            inputs: {},
            targetVolts,
            wantByte,
          };
        },
        grade: (cpu, ch) => {
          const got = cpu.readByte(0x8500);
          return {
            passed: got === ch.wantByte,
            checks: [{ name: "ADC Reading (8500H)", got: hex2(got), want: hex2(ch.wantByte), ok: got === ch.wantByte }],
          };
        },
      },
    ],
  },
  {
    id: 9,
    title: "Level 9: Exam Specials & Viva Challenges",
    sourceTag: "Lab Exam Prep",
    summary: "High-yield practical exam questions, with each De Morgan's law as a separate exercise, plus Unpack/Pack Byte, Complements, Set-Bit Counter, and Swap.",
    experiments: [
      {
        id: "9.1",
        expCode: "EXP 9.1",
        title: "Prove De Morgan's First Law Using 8085",
        shortDesc: "Verify !(A + B) = !A · !B for operands at [8500H] and [8501H]. Store both results at 8600H and 8601H.",
        plainExplain:
          "Prove the first **De Morgan's Law** with the 8085: complementing `A OR B` must give the same byte as complementing each operand and then ANDing them. The program calculates both sides independently so you can compare the results.",
        analogy: "Break the OR bar and change it to AND: `NOT (A OR B)` becomes `(NOT A) AND (NOT B)`.",
        visualType: "demorgan-gates",
        visualConfig: { a: 0x3a, b: 0x5c, law: 1 },
        flowchart: [
          "START",
          "Load A = [8500H] into B, and [8501H] into C",
          "First Law LHS: ~(B | C) -> 8600H",
          "First Law RHS: (~B) & (~C) -> 8601H",
          "Compare the two results",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LDA 8500H    ; Load operand X into B
MOV B, A
LDA 8501H    ; Load operand Y into C
MOV C, A
; First De Morgan's Law: ~(X | Y) == (~X) & (~Y)
ORA B        ; A = X | Y
CMA          ; A = ~(X | Y)
STA 8600H    ; Store left side
MOV A, B
CMA          ; ~X
MOV E, A
MOV A, C
CMA          ; ~Y
ANA E        ; (~X) & (~Y)
STA 8601H    ; Store right side
HLT`,
        sampleInputs: { "8500": 0x3a, "8501": 0x5c },
        sampleOutputs: [
          { addr: "8600H (NOT (A OR B))", val: "81H" },
          { addr: "8601H ((NOT A) AND (NOT B))", val: "81H" },
        ],
        viva: [
          {
            q: "Which 8085 operation combines the two complemented operands for the first De Morgan's Law?",
            options: [
              "Use `ANA` after complementing each operand with `CMA`",
              "Use `ORA` without complementing either operand",
              "Use `CMP` to calculate the bitwise AND",
            ],
            answer: 0,
            explain: "The right side is `(!A) AND (!B)`, so complement each operand with `CMA`, then combine them with `ANA`.",
          },
        ],
        generateChallenge: () => {
          const x = randByte(0x12, 0xee);
          const y = randByte(0x12, 0xee);
          return {
            label: `Verify the first De Morgan's Law for [8500H]=${hex2(x)}H and [8501H]=${hex2(y)}H.`,
            inputs: { "8500": x, "8501": y },
            expected: (~(x | y)) & 0xff,
          };
        },
        grade: (cpu, ch) => {
          const lhs = cpu.readByte(0x8600);
          const rhs = cpu.readByte(0x8601);
          const checks = [
            { name: "First Law left side (8600H)", got: hex2(lhs), want: hex2(ch.expected), ok: lhs === ch.expected },
            { name: "First Law right side (8601H)", got: hex2(rhs), want: hex2(ch.expected), ok: rhs === ch.expected },
          ];
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
      {
        id: "9.2",
        expCode: "EXP 9.2",
        title: "Prove De Morgan's Second Law Using 8085",
        shortDesc: "Verify !(A · B) = !A + !B for operands at [8500H] and [8501H]. Store both results at 8602H and 8603H.",
        plainExplain:
          "Prove the second **De Morgan's Law** with the 8085: complementing `A AND B` must give the same byte as complementing each operand and then ORing them. The program calculates both sides independently so you can compare the results.",
        analogy: "Break the AND bar and change it to OR: `NOT (A AND B)` becomes `(NOT A) OR (NOT B)`.",
        visualType: "demorgan-gates",
        visualConfig: { a: 0x3a, b: 0x5c, law: 2 },
        flowchart: [
          "START",
          "Load A = [8500H] into B, and [8501H] into C",
          "Second Law LHS: ~(B & C) -> 8602H",
          "Second Law RHS: (~B) | (~C) -> 8603H",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LDA 8500H    ; Load operand X into B
MOV B, A
LDA 8501H    ; Load operand Y into C
MOV C, A
; Second De Morgan's Law: ~(X & Y) == (~X) | (~Y)
MOV A, B
ANA C        ; A = X & Y
CMA          ; A = ~(X & Y)
STA 8602H    ; Store left side
MOV A, B
CMA          ; ~X
MOV D, A
MOV A, C
CMA          ; ~Y
ORA D        ; (~X) | (~Y)
STA 8603H    ; Store right side
HLT`,
        sampleInputs: { "8500": 0x3a, "8501": 0x5c },
        sampleOutputs: [
          { addr: "8602H (NOT (A AND B))", val: "E7H" },
          { addr: "8603H ((NOT A) OR (NOT B))", val: "E7H" },
        ],
        viva: [
          {
            q: "Which 8085 operation combines the two complemented operands for the second De Morgan's Law?",
            options: [
              "Use `ORA` after complementing each operand with `CMA`",
              "Use `ANA` without complementing either operand",
              "Use `CMP` to calculate the bitwise OR",
            ],
            answer: 0,
            explain: "The right side is `(!A) OR (!B)`, so complement each operand with `CMA`, then combine them with `ORA`.",
          },
        ],
        generateChallenge: () => {
          const x = randByte(0x12, 0xee);
          const y = randByte(0x12, 0xee);
          return {
            label: `Verify the second De Morgan's Law for [8500H]=${hex2(x)}H and [8501H]=${hex2(y)}H.`,
            inputs: { "8500": x, "8501": y },
            expected: (~(x & y)) & 0xff,
          };
        },
        grade: (cpu, ch) => {
          const lhs = cpu.readByte(0x8602);
          const rhs = cpu.readByte(0x8603);
          const checks = [
            { name: "Second Law left side (8602H)", got: hex2(lhs), want: hex2(ch.expected), ok: lhs === ch.expected },
            { name: "Second Law right side (8603H)", got: hex2(rhs), want: hex2(ch.expected), ok: rhs === ch.expected },
          ];
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
      {
        id: "9.3",
        expCode: "EXP 9.3",
        title: "Unpack a Packed 8-Bit / BCD Number",
        shortDesc: "Split byte at 8500H (e.g. 58H) into Upper Nibble (05H at 8501H) and Lower Nibble (08H at 8502H).",
        plainExplain:
          "A packed byte holds **two 4-bit nibbles** inside one 8-bit byte (like `58H` holding `5` and `8`). To unpack it:\n1. **Lower Nibble**: `ANI 0FH` masks off the top 4 bits -> leaves `08H` (`8502H`).\n2. **Upper Nibble**: `ANI F0H` keeps the top 4 bits (`50H`), then four `RRC` (Rotate Right) instructions shift those bits 4 places right -> `05H` (`8501H`)!",
        analogy: "Think of unpacking a two-digit suitcase (`58H`): mask `0FH` grabs the right pocket (`08H`), while mask `F0H` + 4 right-shifts slides the left pocket (`50H`) down into `05H`.",
        visualType: "nibble-unpack",
        visualConfig: { packedByte: 0x58 },
        flowchart: [
          "START",
          "Load packed byte from 8500H into B",
          "A = B; ANI 0FH -> Store Lower Nibble at 8502H",
          "A = B; ANI F0H -> RRC 4 times -> Store Upper Nibble at 8501H",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LDA 8500H    ; Load packed byte (e.g. 58H)
MOV B, A     ; Keep original copy in B
ANI 0FH      ; Mask upper nibble -> lower nibble 08H
STA 8502H    ; Store Lower Nibble at 8502H
MOV A, B     ; Restore original byte
ANI F0H      ; Mask lower nibble -> 50H
RRC          ; Shift right 1 bit
RRC          ; Shift right 2 bits
RRC          ; Shift right 3 bits
RRC          ; Shift right 4 bits -> 05H
STA 8501H    ; Store Upper Nibble at 8501H
HLT`,
        altMethods: [
          {
            label: "Bonus: Pack Two Unpacked Nibbles (8501H & 8502H -> 8500H)",
            code: `ORG 8000H
LDA 8501H    ; Load upper nibble (e.g. 05H)
ANI 0FH
RLC          ; Shift left 4 bits -> 50H
RLC
RLC
RLC
MOV B, A
LDA 8502H    ; Load lower nibble (e.g. 08H)
ANI 0FH
ORA B        ; Combine into 58H
STA 8500H    ; Store packed byte at 8500H
HLT`,
          },
        ],
        sampleInputs: { "8500": 0x58 },
        sampleOutputs: [
          { addr: "8501H (Upper Nibble)", val: "05H" },
          { addr: "8502H (Lower Nibble)", val: "08H" },
        ],
        viva: [
          {
            q: "Why do we rotate (`RRC`) 4 times after `ANI F0H`?",
            options: [
              "To move bits D7..D4 down into positions D3..D0 so `50H` becomes `05H`",
              "Because 8085 RRC rotates 2 bits at a time",
              "To clear the Carry Flag",
            ],
            answer: 0,
            explain: "Each `RRC` shifts right by 1 bit; doing it 4 times divides `50H` by 16 (`2⁴`) to yield `05H`.",
          },
          {
            q: "Why use `RRC` instead of `RAR` here?",
            options: [
              "Because `ANI F0H` already cleared bits D3..D0 to 0, whereas `RAR` would pull an old Carry bit into D7!",
              "Because `RAR` rotates left",
              "Because `RRC` sets the Zero flag",
            ],
            answer: 0,
            explain: "After `ANI F0H`, the bottom 4 bits are guaranteed `0`, so `RRC` cleanly rotates `0`s into the top nibble without worrying about an old `CY` bit!",
          },
        ],
        generateChallenge: () => {
          const b = randByte(0x11, 0xf9);
          return {
            label: `Unpack [8500H]=${hex2(b)}H -> Upper nibble at 8501H, Lower nibble at 8502H.`,
            inputs: { "8500": b },
            wantUpper: (b >> 4) & 0x0f,
            wantLower: b & 0x0f,
          };
        },
        grade: (cpu, ch) => {
          const gotU = cpu.readByte(0x8501);
          const gotL = cpu.readByte(0x8502);
          const checks = [
            { name: "Upper Nibble (8501H)", got: hex2(gotU), want: hex2(ch.wantUpper), ok: gotU === ch.wantUpper },
            { name: "Lower Nibble (8502H)", got: hex2(gotL), want: hex2(ch.wantLower), ok: gotL === ch.wantLower },
          ];
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
      {
        id: "9.4",
        expCode: "EXP 9.4",
        title: "1's & 2's Complement of an 8-Bit Number",
        shortDesc: "Teacher Check: Find 1's complement (8501H) and 2's complement (8502H) of [8500H].",
        plainExplain:
          "A super common 5-line viva/lab check! Load `[8500H]` into `A`, flip every bit with `CMA` to get the **1's complement** (store at `8501H`), then add `1` with `INR A` (or `ADI 01H`) to get the **2's complement** (store at `8502H`).",
        analogy: "1's complement flips every 0↔1; 2's complement adds 1—representing the negative value `-X` in binary computers.",
        visualType: "bit-inspector",
        visualConfig: { testByte: 0x35, showComplements: true, label: "1's Comp = ~X | 2's Comp = ~X + 1" },
        flowchart: [
          "START",
          "Load input byte from 8500H into A",
          "CMA -> Store 1's Complement at 8501H",
          "INR A -> Store 2's Complement at 8502H",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LDA 8500H    ; Load 8-bit number
CMA          ; 1's complement (~A)
STA 8501H    ; Store 1's complement
INR A        ; +1 -> 2's complement
STA 8502H    ; Store 2's complement
HLT`,
        sampleInputs: { "8500": 0x35 },
        sampleOutputs: [
          { addr: "8501H (1's Comp)", val: "CAH" },
          { addr: "8502H (2's Comp)", val: "CBH" },
        ],
        viva: [
          {
            q: "What is the 2's complement of `00H`?",
            options: ["00H (because FFH + 01H wraps back to 00H)", "FFH", "01H"],
            answer: 0,
            explain: "Negative zero is still zero: `~00H = FFH`, and `FFH + 1 = 00H` (8-bit).",
          },
        ],
        generateChallenge: () => {
          const val = randByte(0x05, 0xf0);
          const c1 = (~val) & 0xff;
          const c2 = (c1 + 1) & 0xff;
          return {
            label: `Find 1's complement (8501H) and 2's complement (8502H) of [8500H]=${hex2(val)}H.`,
            inputs: { "8500": val },
            c1, c2,
          };
        },
        grade: (cpu, ch) => {
          const got1 = cpu.readByte(0x8501);
          const got2 = cpu.readByte(0x8502);
          const checks = [
            { name: "1's Complement (8501H)", got: hex2(got1), want: hex2(ch.c1), ok: got1 === ch.c1 },
            { name: "2's Complement (8502H)", got: hex2(got2), want: hex2(ch.c2), ok: got2 === ch.c2 },
          ];
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
      {
        id: "9.5",
        expCode: "EXP 9.5",
        title: "Count Number of 1s (Set Bits) in a Byte",
        shortDesc: "Teacher Check: Count how many '1' bits exist in [8500H] and store count (00–08) at 8501H.",
        plainExplain:
          "A classic teacher question to test loops + bit rotation + flags! Load `[8500H]` into `A`, set bit-counter `B = 08H` (for 8 bits) and ones-counter `C = 00H`. Each loop step executes `RAR` (or `RLC`), pushing one bit into the Carry Flag (`CY`). If `CY = 1`, increment `C`. After 8 rotations, `C` holds the exact count of `1` bits!",
        analogy: "Like counting heads in an 8-seat row by sliding one bit out into the Carry Flag (`CY`) at a time and clicking a tally counter (`INR C`) whenever a `1` pops out.",
        visualType: "bit-inspector",
        visualConfig: { testByte: 0x5d, countOnes: true, label: "Each RRC/RAR pushes 1 bit into CY" },
        flowchart: [
          "START",
          "Load byte from 8500H into A; B = 08H (bits), C = 00H (1s count)",
          "Rotate A through Carry (RRC or RLC)",
          "If CY = 1 -> INR C",
          "DCR B; loop while B != 0",
          "Store C at 8501H -> STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LDA 8500H    ; Load byte to inspect
MVI B, 08H   ; 8 bits to check
MVI C, 00H   ; Ones counter = 0
LOOP: RRC    ; Push bit D0 into Carry Flag (CY)
JNC SKIP     ; If bit was 0, skip increment
INR C        ; Bit was 1 -> count + 1
SKIP: DCR B  ; Remaining bits - 1
JNZ LOOP     ; Repeat 8 times
MOV A, C
STA 8501H    ; Store total 1-bits at 8501H
HLT`,
        sampleInputs: { "8500": 0x5d },
        sampleOutputs: [{ addr: "8501H", val: "05H (01011101₂ has 5 ones)" }],
        viva: [
          {
            q: "After rotating `RRC` 8 times on an 8-bit number, what value is left inside `A`?",
            options: [
              "The exact original byte, because 8 rotations bring every bit back home",
              "00H",
              "FFH",
            ],
            answer: 0,
            explain: "`RRC` is a circular 8-bit rotation—after 8 shifts, every bit returns to its starting position!",
          },
        ],
        generateChallenge: () => {
          const val = randByte(0x03, 0xfe);
          let ones = 0;
          for (let i = 0; i < 8; i++) if ((val >> i) & 1) ones++;
          return {
            label: `Count number of 1-bits in [8500H]=${hex2(val)}H and store count at 8501H.`,
            inputs: { "8500": val },
            ones,
          };
        },
        grade: (cpu, ch) => {
          const got = cpu.readByte(0x8501);
          return {
            passed: got === ch.ones,
            checks: [{ name: "Count of 1s (8501H)", got: hex2(got), want: hex2(ch.ones), ok: got === ch.ones }],
          };
        },
      },
      {
        id: "9.6",
        expCode: "EXP 9.6",
        title: "Swap Two Memory Locations (8500H ↔ 8501H)",
        shortDesc: "Teacher Check: Exchange the contents of 8500H and 8501H in-place.",
        plainExplain:
          "A fundamental check teachers give to verify if you understand registers and memory pointers: read `[8500H]` into `B`, read `[8501H]` into `A`, write `A` to `8500H`, and write `B` to `8501H`! Using `HL` (`8500H`), you can even do it cleanly with `MOV B, M`, `INX H`, `MOV C, M`, `MOV M, B`, `DCX H`, `MOV M, C`.",
        analogy: "You can't pour water between two full glasses without a third empty cup (`B` or `C`)—unless you use the famous 3-XOR trick!",
        visualType: "memory-flow",
        visualConfig: {
          inputs: [
            { label: "Before [8500H]", addr: "8500H", val: "2AH" },
            { label: "Before [8501H]", addr: "8501H", val: "7FH" },
          ],
          outputs: [
            { label: "After [8500H]", addr: "8500H", val: "7FH" },
            { label: "After [8501H]", addr: "8501H", val: "2AH" },
          ],
          highlights: ["Hold [8500H] in B, [8501H] in C, then write back swapped!"],
        },
        flowchart: [
          "START",
          "Point HL to 8500H; B = [8500H]",
          "INX H to 8501H; C = [8501H]",
          "Write B into 8501H (MOV M, B)",
          "DCX H to 8500H; Write C into 8500H (MOV M, C)",
          "STOP (HLT)",
        ],
        startAddress: 0x8000,
        code: `ORG 8000H
LXI H, 8500H ; Point to first location
MOV B, M     ; B = [8500H]
INX H        ; Point to 8501H
MOV C, M     ; C = [8501H]
MOV M, B     ; Write old [8500H] into 8501H
DCX H        ; Back to 8500H
MOV M, C     ; Write old [8501H] into 8500H
HLT`,
        altMethods: [
          {
            label: "Bonus: Swap Using XOR Method (No 3rd Data Variable)",
            code: `ORG 8000H
LDA 8500H    ; A = X
MOV B, A     ; B = X
LDA 8501H    ; A = Y
XRA B        ; A = X ^ Y
MOV B, A     ; B = X ^ Y
LDA 8501H    ; A = Y
XRA B        ; A = Y ^ (X ^ Y) = X
STA 8501H    ; Store X at 8501H
XRA B        ; A = X ^ (X ^ Y) = Y
STA 8500H    ; Store Y at 8500H
HLT`,
          },
        ],
        sampleInputs: { "8500": 0x2a, "8501": 0x7f },
        sampleOutputs: [
          { addr: "8500H", val: "7FH" },
          { addr: "8501H", val: "2AH" },
        ],
        viva: [
          {
            q: "What single 1-byte instruction exchanges `HL` and `DE` register pairs without touching memory?",
            options: ["XCHG", "XTHL", "SPHL"],
            answer: 0,
            explain: "`XCHG` swaps `H↔D` and `L↔E` in a single 4 T-state instruction!",
          },
        ],
        generateChallenge: () => {
          const a = randByte(0x10, 0x7f);
          const b = randByte(0x80, 0xef);
          return {
            label: `Swap contents of 8500H (${hex2(a)}H) and 8501H (${hex2(b)}H).`,
            inputs: { "8500": a, "8501": b },
            want8500: b,
            want8501: a,
          };
        },
        grade: (cpu, ch) => {
          const got0 = cpu.readByte(0x8500);
          const got1 = cpu.readByte(0x8501);
          const checks = [
            { name: "Memory 8500H", got: hex2(got0), want: hex2(ch.want8500), ok: got0 === ch.want8500 },
            { name: "Memory 8501H", got: hex2(got1), want: hex2(ch.want8501), ok: got1 === ch.want8501 },
          ];
          return { passed: checks.every((x) => x.ok), checks };
        },
      },
    ],
  },
];
