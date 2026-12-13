/**
 * Visual Context Renderers for 8085 Lab Experiments
 * - SVG Flowcharts (matching Aliah Manual p. 34)
 * - Problem-specific interactive visualizers (De Morgan Gates, Nibble Unpack,
 *   Bit Inspector, Little-Endian 16-bit, DAA BCD, Look-up Table, Array Bars,
 *   Virtual 8255 CRO Oscilloscope & ADC Slider)
 */

import { hex2, hex4 } from "../core/assembler8085.js";

function bin8(val) {
  return (val & 0xff).toString(2).padStart(8, "0");
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates an SVG Flowchart from step strings.
 */
export function renderFlowchartSVG(steps) {
  const width = 380;
  const nodeW = 310;
  const nodeH = 44;
  const gapY = 24;
  const padTop = 14;
  const cx = width / 2;
  const totalH = padTop + steps.length * (nodeH + gapY) - gapY + 14;

  let shapes = "";
  steps.forEach((rawText, idx) => {
    const y = padTop + idx * (nodeH + gapY);
    const upper = rawText.toUpperCase();
    const isTerminal = idx === 0 || upper.startsWith("STOP") || upper.startsWith("START");
    const isDecision = rawText.includes("?") || upper.startsWith("IF ") || upper.startsWith("IS ");

    const maxChars = isDecision ? 24 : 36;
    let line1 = rawText;
    let line2 = "";
    if (rawText.length > maxChars) {
      const splitAt = rawText.lastIndexOf(" ", maxChars - 1);
      const cut = splitAt > 10 ? splitAt : maxChars;
      line1 = rawText.slice(0, cut);
      line2 = rawText.slice(cut).trim();
      if (line2.length > maxChars) line2 = line2.slice(0, maxChars - 3) + "...";
    }

    if (isTerminal) {
      shapes += `<rect class="fc-node-term" x="${cx - 115}" y="${y}" width="230" height="${nodeH}" rx="22" stroke-width="1.8" />`;
    } else if (isDecision) {
      shapes += `<polygon class="fc-node-dec" points="${cx},${y - 5} ${cx + 174},${y + nodeH / 2} ${cx},${y + nodeH + 5} ${cx - 174},${y + nodeH / 2}" stroke-width="1.6" />`;
    } else {
      shapes += `<rect class="fc-node-proc" x="${cx - nodeW / 2}" y="${y}" width="${nodeW}" height="${nodeH}" rx="8" stroke-width="1.4" />`;
    }

    const textCls = isTerminal ? "fc-text-term" : isDecision ? "fc-text-dec" : "fc-text-proc";
    const fontSz = isDecision ? "10.2" : "11";
    if (line2) {
      shapes += `<text class="${textCls}" x="${cx}" y="${y + 18}" text-anchor="middle" font-size="${fontSz}" font-family="inherit" font-weight="600">${escapeHtml(line1)}</text>`;
      shapes += `<text class="${textCls}" x="${cx}" y="${y + 32}" text-anchor="middle" font-size="${fontSz}" font-family="inherit" font-weight="500">${escapeHtml(line2)}</text>`;
    } else {
      shapes += `<text class="${textCls}" x="${cx}" y="${y + 26}" text-anchor="middle" font-size="11.2" font-family="inherit" font-weight="${isTerminal ? "700" : "600"}">${escapeHtml(line1)}</text>`;
    }

    if (idx < steps.length - 1) {
      const y1 = y + nodeH + (isDecision ? 5 : 0);
      const y2 = y + nodeH + gapY - 2;
      shapes += `<line class="fc-line" x1="${cx}" y1="${y1}" x2="${cx}" y2="${y2}" stroke-width="1.6" />`;
      shapes += `<polygon class="fc-arrow" points="${cx - 4},${y2 - 4} ${cx + 4},${y2 - 4} ${cx},${y2 + 2}" />`;
    }
  });

  return `<svg viewBox="0 0 ${width} ${totalH}" class="flowchart-svg" role="img" aria-label="Algorithm flowchart">${shapes}</svg>`;
}

/**
 * Renders the visual context widget tailored to the experiment.
 */
export function renderExperimentVisual(exp, cpu, onUpdateVisual) {
  const cfg = exp.visualConfig || {};
  const wrapper = document.createElement("div");
  wrapper.className = "visual-widget";

  if (exp.visualType === "memory-flow") {
    const inCards = (cfg.inputs || [])
      .map(
        (item) => `<div class="vmem-card in"><span class="vmem-lbl">${escapeHtml(item.label)}</span><span class="vmem-addr">${escapeHtml(item.addr)}</span><strong class="vmem-val">${escapeHtml(item.val)}</strong></div>`
      )
      .join("");
    const outCards = (cfg.outputs || [])
      .map(
        (item) => `<div class="vmem-card out"><span class="vmem-lbl">${escapeHtml(item.label)}</span><span class="vmem-addr">${escapeHtml(item.addr)}</span><strong class="vmem-val">${escapeHtml(item.val)}</strong></div>`
      )
      .join("");
    wrapper.innerHTML = `
      <div class="visual-title">Memory & Register Flow</div>
      <div class="vmem-flow">
        <div class="vmem-col">${inCards}</div>
        <div class="vmem-arrow">→<span>8085 ALU / Bus</span>→</div>
        <div class="vmem-col">${outCards}</div>
      </div>
      ${(cfg.highlights || []).map((h) => `<p class="visual-caption">${escapeHtml(h)}</p>`).join("")}
    `;
    return wrapper;
  }

  if (exp.visualType === "alu-carry") {
    let a = cfg.valA ?? 0x95;
    let b = cfg.valB ?? 0x8a;
    const renderAlu = () => {
      const isAdd = cfg.op === "+";
      const raw = isAdd ? a + b : a - b;
      const res = raw & 0xff;
      const flag = isAdd ? (raw > 0xff ? 1 : 0) : (raw < 0 ? 1 : 0);
      wrapper.innerHTML = `
        <div class="visual-title">Interactive 8-Bit ${isAdd ? "Addition" : "Subtraction"} Trace</div>
        <div class="interactive-inputs">
          <label>${escapeHtml(cfg.addrA)} (Hex): <input type="text" maxlength="2" class="hex-mini-in" data-role="a" value="${hex2(a)}" /></label>
          <label>${escapeHtml(cfg.addrB)} (Hex): <input type="text" maxlength="2" class="hex-mini-in" data-role="b" value="${hex2(b)}" /></label>
        </div>
        <div class="bit-table">
          <div class="bit-row"><span>${escapeHtml(cfg.addrA)} = ${hex2(a)}H</span><code>${bin8(a)}</code></div>
          <div class="bit-row"><span>${cfg.op} ${escapeHtml(cfg.addrB)} = ${hex2(b)}H</span><code>${bin8(b)}</code></div>
          <div class="bit-row result"><span>${escapeHtml(cfg.outSum)} = ${hex2(res)}H</span><code>${bin8(res)}</code></div>
          <div class="bit-row flag"><span>${isAdd ? "Carry" : "Borrow"} (${escapeHtml(cfg.outCarry)})</span><span class="pill ${flag ? "pill-warn" : "pill-ok"}">${hex2(flag)}H (CY=${flag})</span></div>
        </div>
      `;
      wrapper.querySelectorAll(".hex-mini-in").forEach((inp) => {
        inp.addEventListener("change", (e) => {
          const v = parseInt(e.target.value, 16);
          if (!Number.isNaN(v)) {
            if (e.target.dataset.role === "a") a = v & 0xff;
            else b = v & 0xff;
          }
          renderAlu();
        });
      });
    };
    renderAlu();
    return wrapper;
  }

  if (exp.visualType === "bitwise-gates" || exp.visualType === "demorgan-gates") {
    let a = cfg.a ?? 0x3a;
    let b = cfg.b ?? 0x5c;
    const isDeMorgan = exp.visualType === "demorgan-gates";
    const deMorganLaw = cfg.law === 2 ? 2 : 1;
    const renderGates = () => {
      const orV = (a | b) & 0xff;
      const xorV = (a ^ b) & 0xff;
      const andV = (a & b) & 0xff;
      const l1Lhs = (~orV) & 0xff;
      const l1Rhs = ((~a) & (~b)) & 0xff;
      const l2Lhs = (~andV) & 0xff;
      const l2Rhs = ((~a) | (~b)) & 0xff;

      wrapper.innerHTML = `
        <div class="visual-title">${isDeMorgan ? `Interactive De Morgan's Law ${deMorganLaw} Proof` : "Interactive Bitwise Logic Matrix"}</div>
        <div class="interactive-inputs">
          <label>X (8500H): <input type="text" maxlength="2" class="hex-mini-in" data-role="a" value="${hex2(a)}" /></label>
          <label>Y (8501H): <input type="text" maxlength="2" class="hex-mini-in" data-role="b" value="${hex2(b)}" /></label>
        </div>
        <div class="bit-table">
          <div class="bit-row"><span>X = ${hex2(a)}H</span><code>${bin8(a)}</code></div>
          <div class="bit-row"><span>Y = ${hex2(b)}H</span><code>${bin8(b)}</code></div>
          ${
            isDeMorgan
              ? `
              ${deMorganLaw === 1
                ? `<div class="bit-row result"><span>Law 1 LHS ~(X|Y) [8600H] = ${hex2(l1Lhs)}H</span><code>${bin8(l1Lhs)}</code></div>
                   <div class="bit-row result"><span>Law 1 RHS (~X)&amp;(~Y) [8601H] = ${hex2(l1Rhs)}H</span><code>${bin8(l1Rhs)}</code></div>`
                : `<div class="bit-row result"><span>Law 2 LHS ~(X&amp;Y) [8602H] = ${hex2(l2Lhs)}H</span><code>${bin8(l2Lhs)}</code></div>
                   <div class="bit-row result"><span>Law 2 RHS (~X)|(~Y) [8603H] = ${hex2(l2Rhs)}H</span><code>${bin8(l2Rhs)}</code></div>`}
              <div class="bit-row flag"><span>Law ${deMorganLaw} Verification</span><span class="pill pill-ok">MATCHES</span></div>
          `
              : `
            <div class="bit-row result"><span>OR [8600H] = ${hex2(orV)}H</span><code>${bin8(orV)}</code></div>
            <div class="bit-row result"><span>XOR [8601H] = ${hex2(xorV)}H</span><code>${bin8(xorV)}</code></div>
            <div class="bit-row result"><span>AND [8602H] = ${hex2(andV)}H</span><code>${bin8(andV)}</code></div>
          `
          }
        </div>
      `;
      wrapper.querySelectorAll(".hex-mini-in").forEach((inp) => {
        inp.addEventListener("change", (e) => {
          const v = parseInt(e.target.value, 16);
          if (!Number.isNaN(v)) {
            if (e.target.dataset.role === "a") a = v & 0xff;
            else b = v & 0xff;
          }
          renderGates();
        });
      });
    };
    renderGates();
    return wrapper;
  }

  if (exp.visualType === "nibble-unpack") {
    let val = cfg.packedByte ?? 0x58;
    const renderUnpack = () => {
      const upper = (val >> 4) & 0x0f;
      const lower = val & 0x0f;
      wrapper.innerHTML = `
        <div class="visual-title">Interactive Nibble Splitter (8-Bit -> Two 4-Bit Nibbles)</div>
        <div class="interactive-inputs">
          <label>Packed Byte [8500H]: <input type="text" maxlength="2" class="hex-mini-in" value="${hex2(val)}" /></label>
        </div>
        <div class="nibble-diagram">
          <div class="nibble-packed">
            <span class="nib-hi">${bin8(val).slice(0, 4)}</span>
            <span class="nib-lo">${bin8(val).slice(4)}</span>
            <small>8500H = ${hex2(val)}H</small>
          </div>
          <div class="nibble-branches">
            <div class="nib-branch">
              <span>ANI F0H + 4× RRC</span>
              <strong>8501H = ${hex2(upper)}H</strong>
              <code>0000 ${bin8(upper).slice(4)}</code>
            </div>
            <div class="nib-branch">
              <span>ANI 0FH</span>
              <strong>8502H = ${hex2(lower)}H</strong>
              <code>0000 ${bin8(lower).slice(4)}</code>
            </div>
          </div>
        </div>
      `;
      wrapper.querySelector("input").addEventListener("change", (e) => {
        const v = parseInt(e.target.value, 16);
        if (!Number.isNaN(v)) val = v & 0xff;
        renderUnpack();
      });
    };
    renderUnpack();
    return wrapper;
  }

  if (exp.visualType === "bit-inspector") {
    let b = cfg.testByte ?? 0x5d;
    const renderBits = () => {
      const bits = bin8(b).split("");
      const ones = bits.filter((x) => x === "1").length;
      const c1 = (~b) & 0xff;
      const c2 = (c1 + 1) & 0xff;
      wrapper.innerHTML = `
        <div class="visual-title">${escapeHtml(cfg.label || "Bit-Level Byte Visualizer")}</div>
        <div class="interactive-inputs">
          <label>Test Byte (Hex): <input type="text" maxlength="2" class="hex-mini-in" value="${hex2(b)}" /></label>
          <span class="pill ${b & 0x80 ? "pill-warn" : "pill-ok"}">${b & 0x80 ? "D7=1 (Negative)" : "D7=0 (Positive)"}</span>
          <span class="pill ${b & 1 ? "pill-warn" : "pill-ok"}">${b & 1 ? "D0=1 (Odd)" : "D0=0 (Even)"}</span>
        </div>
        <div class="bit-boxes">
          ${bits
            .map((bit, i) => {
              const bitPos = 7 - i;
              const hi = cfg.highlightBit === bitPos ? "highlight" : "";
              return `<div class="bit-cell ${bit === "1" ? "on" : ""} ${hi}"><small>D${bitPos}</small><strong>${bit}</strong></div>`;
            })
            .join("")}
        </div>
        ${
          cfg.showComplements
            ? `<div class="bit-table">
                <div class="bit-row"><span>1's Complement (CMA)</span><code>${hex2(c1)}H (${bin8(c1)})</code></div>
                <div class="bit-row result"><span>2's Complement (CMA + 1)</span><code>${hex2(c2)}H (${bin8(c2)})</code></div>
              </div>`
            : `<p class="visual-caption">Total set bits ('1's): <strong>${ones}</strong> (${hex2(ones)}H)</p>`
        }
      `;
      wrapper.querySelector("input").addEventListener("change", (e) => {
        const v = parseInt(e.target.value, 16);
        if (!Number.isNaN(v)) b = v & 0xff;
        renderBits();
      });
    };
    renderBits();
    return wrapper;
  }

  if (exp.visualType === "lookup-table") {
    const lut = [0x00, 0x01, 0x04, 0x09, 0x16, 0x25, 0x36, 0x49, 0x64, 0x81];
    let idx = cfg.sampleIndex ?? 6;
    const renderLut = () => {
      wrapper.innerHTML = `
        <div class="visual-title">Interactive Look-Up Table (8200H–8209H)</div>
        <p class="visual-caption">Click any digit 0–9 to see how <code>HL = 8200H + n</code> reads its square:</p>
        <div class="lut-grid">
          ${lut
            .map(
              (val, i) => `
            <button type="button" class="lut-cell ${i === idx ? "active" : ""}" data-i="${i}">
              <span class="lut-addr">820${i}H</span>
              <strong>${hex2(val)}H</strong>
              <small>${i}² = ${val.toString(16)}</small>
            </button>`
            )
            .join("")}
        </div>
        <p class="visual-caption">Selected <strong>[8100H] = 0${idx}H</strong> → Pointer <code>HL = 820${idx}H</code> → Result <strong>[8101H] = ${hex2(lut[idx])}H</strong></p>
      `;
      wrapper.querySelectorAll(".lut-cell").forEach((btn) => {
        btn.addEventListener("click", () => {
          idx = Number(btn.dataset.i);
          renderLut();
        });
      });
    };
    renderLut();
    return wrapper;
  }

  if (exp.visualType === "little-endian-16") {
    const n1 = cfg.num1 ?? 0x35a2;
    const n2 = cfg.num2 ?? 0x4890;
    const sum = n1 + n2;
    wrapper.innerHTML = `
      <div class="visual-title">Little-Endian 16-Bit Storage &amp; DAD Addition</div>
      <div class="vmem-flow">
        <div class="vmem-col">
          <div class="vmem-card in"><span class="vmem-lbl">Num 1 LSB (L)</span><span class="vmem-addr">8100H</span><strong class="vmem-val">${hex2(n1 & 0xff)}H</strong></div>
          <div class="vmem-card in"><span class="vmem-lbl">Num 1 MSB (H)</span><span class="vmem-addr">8101H</span><strong class="vmem-val">${hex2((n1 >> 8) & 0xff)}H</strong></div>
        </div>
        <div class="vmem-arrow">+<br/><span>${hex4(n1)}H + ${hex4(n2)}H</span></div>
        <div class="vmem-col">
          <div class="vmem-card out"><span class="vmem-lbl">Sum LSB (9000H)</span><span class="vmem-addr">9000H</span><strong class="vmem-val">${hex2(sum & 0xff)}H</strong></div>
          <div class="vmem-card out"><span class="vmem-lbl">Sum MSB (9001H)</span><span class="vmem-addr">9001H</span><strong class="vmem-val">${hex2((sum >> 8) & 0xff)}H</strong></div>
        </div>
      </div>
      <p class="visual-caption">In 8085, <code>LHLD 8100H</code> puts <code>[8100H]</code> into <strong>L</strong> and <code>[8101H]</code> into <strong>H</strong> automatically!</p>
    `;
    return wrapper;
  }

  if (exp.visualType === "array-bars") {
    const vals = cfg.values || [0x24, 0x8c, 0x15, 0x67, 0x9e, 0x3b];
    const maxV = Math.max(...vals);
    const minV = Math.min(...vals);
    const sorted = [...vals].sort((a, b) => a - b);
    wrapper.innerHTML = `
      <div class="visual-title">${cfg.mode === "sort" ? "Array Before vs After Ascending Bubble Sort" : "Array Scan: Finding Max & Min"}</div>
      <div class="bars-row">
        ${vals
          .map((v, i) => {
            const pct = Math.max(15, Math.round((v / 255) * 100));
            const cls = cfg.mode === "maxmin" ? (v === maxV ? "bar-max" : v === minV ? "bar-min" : "") : "";
            return `<div class="bar-item"><div class="bar-fill ${cls}" style="height:${pct}%"><span>${hex2(v)}</span></div><small>800${i + 1}H</small></div>`;
          })
          .join("")}
      </div>
      ${
        cfg.mode === "sort"
          ? `<p class="visual-caption">Sorted output at 8001H–800${vals.length}H: <code>${sorted.map(hex2).join(" ")}</code></p>`
          : `<p class="visual-caption">Max = <strong class="tag-ok">${hex2(maxV)}H</strong> (8100H) | Min = <strong class="tag-warn">${hex2(minV)}H</strong> (8101H)</p>`
      }
    `;
    return wrapper;
  }

  if (exp.visualType === "bcd-daa") {
    wrapper.innerHTML = `
      <div class="visual-title">How DAA Fixes Binary Addition into BCD</div>
      <div class="bit-table">
        <div class="bit-row"><span>Example: 19 (BCD) + 28 (BCD)</span><code>19H + 28H = 41H (Invalid BCD!)</code></div>
        <div class="bit-row"><span>Why? 9 + 8 = 17 (11H) set AC = 1</span><code>DAA adds +06H</code></div>
        <div class="bit-row result"><span>41H + 06H = 47H</span><code>Valid BCD for 47!</code></div>
      </div>
      <p class="visual-caption">Whenever low nibble &gt; 9 or <code>AC=1</code>, <code>DAA</code> adds <code>06H</code>. Whenever high nibble &gt; 9 or <code>CY=1</code>, it adds <code>60H</code> and sets <code>CY=1</code>.</p>
    `;
    return wrapper;
  }

  if (exp.visualType === "ascii-map") {
    let d = cfg.digit ?? 0x0b;
    const renderAscii = () => {
      const ascii = d < 10 ? 0x30 + d : 0x37 + d;
      const ch = String.fromCharCode(ascii);
      wrapper.innerHTML = `
        <div class="visual-title">Hex Nibble to ASCII Bridge</div>
        <div class="interactive-inputs">
          <label>Hex Digit (0–F):
            <select class="hex-mini-select">
              ${Array.from({ length: 16 }, (_, i) => `<option value="${i}" ${i === d ? "selected" : ""}>0${i.toString(16).toUpperCase()}H</option>`).join("")}
            </select>
          </label>
          <span class="pill pill-ok">ASCII: ${hex2(ascii)}H ('${ch}')</span>
        </div>
        <p class="visual-caption">${
          d < 10
            ? `0${d.toString(16).toUpperCase()}H &lt; 0AH → Add <strong>30H</strong> = <strong>${hex2(ascii)}H</strong> ('${ch}')`
            : `0${d.toString(16).toUpperCase()}H ≥ 0AH → Add <strong>07H + 30H (37H)</strong> to jump past ASCII symbols = <strong>${hex2(ascii)}H</strong> ('${ch}')`
        }</p>
      `;
      wrapper.querySelector("select").addEventListener("change", (e) => {
        d = Number(e.target.value);
        renderAscii();
      });
    };
    renderAscii();
    return wrapper;
  }

  if (exp.visualType === "cro-dac") {
    wrapper.innerHTML = `
      <div class="visual-title">8255 DAC Virtual CRO Preview</div>
      <canvas class="cro-canvas" width="460" height="150"></canvas>
      <p class="visual-caption">Run the program in the Trainer Kit (or Guided Walkthrough) to observe the live Square / Sawtooth / Triangular trace generated by <code>OUT 00H</code>!</p>
    `;
    const canvas = wrapper.querySelector("canvas");
    drawCROCanvas(canvas, cpu.ppi.dacHistory);
    return wrapper;
  }

  if (exp.visualType === "adc-slider") {
    const renderAdc = () => {
      const v = cpu.ppi.getAnalogVoltage();
      const b = cpu.ppi.analogInputByte;
      wrapper.innerHTML = `
        <div class="visual-title">Virtual Analog Input (0.00V – 5.00V -> 8-Bit ADC)</div>
        <div class="adc-control-row">
          <input type="range" min="0" max="5" step="0.05" value="${v.toFixed(2)}" class="adc-slider-input" />
          <span class="pill pill-ok">${v.toFixed(2)} V → ${hex2(b)}H (${b})</span>
        </div>
        <p class="visual-caption">Adjust the analog knob above, then execute the 8255 ADC program (<code>IN 00H</code>) to capture <strong>${hex2(b)}H</strong> into <code>8500H</code>!</p>
      `;
      wrapper.querySelector("input").addEventListener("input", (e) => {
        cpu.ppi.setAnalogVoltage(parseFloat(e.target.value));
        if (onUpdateVisual) onUpdateVisual();
        renderAdc();
      });
    };
    renderAdc();
    return wrapper;
  }

  // Fallback for block-transfer, string-compare, array-loop, mul-div
  wrapper.innerHTML = `
    <div class="visual-title">Execution Architecture Summary</div>
    <p class="visual-caption">${escapeHtml(exp.analogy || exp.shortDesc)}</p>
  `;
  return wrapper;
}

/**
 * Draws a phosphor-green CRO oscilloscope grid & waveform from PPI DAC history.
 */
export function drawCROCanvas(canvas, samples) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;

  // Dark CRT background
  ctx.fillStyle = "#061510";
  ctx.fillRect(0, 0, w, h);

  // Graticule grid
  ctx.strokeStyle = "rgba(52, 211, 153, 0.16)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += w / 10) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += h / 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  if (!samples || samples.length < 2) {
    ctx.fillStyle = "#6ee7b7";
    ctx.font = "11.5px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText("CRO IDLE — Run DAC program (OUT 00H) to plot", w / 2, h / 2 + 4);
    ctx.textAlign = "left";
    return;
  }

  const minT = samples[0].tState;
  const maxT = Math.max(minT + 1, samples[samples.length - 1].tState);
  const padX = 14;
  const padY = 16;
  const usableW = w - padX * 2;
  const usableH = h - padY * 2;

  ctx.strokeStyle = "#34d399";
  ctx.lineWidth = 2.2;
  ctx.shadowColor = "rgba(52, 211, 153, 0.7)";
  ctx.shadowBlur = 6;
  ctx.beginPath();

  samples.forEach((pt, idx) => {
    const x = padX + ((pt.tState - minT) / (maxT - minT)) * usableW;
    const y = padY + usableH - (pt.value / 255) * usableH;
    if (idx === 0) {
      ctx.moveTo(x, y);
    } else {
      // Staircase hold between DAC writes just like a real zero-order-hold DAC!
      const prevY = padY + usableH - (samples[idx - 1].value / 255) * usableH;
      ctx.lineTo(x, prevY);
      ctx.lineTo(x, y);
    }
  });
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Estimate frequency assuming 3.072 MHz 8085 clock
  const totalT = maxT - minT;
  const durationSec = totalT / 3072000;
  ctx.fillStyle = "#a7f3d0";
  ctx.font = "11px ui-monospace, monospace";
  ctx.fillText(`${samples.length} DAC writes | Window: ${(durationSec * 1000).toFixed(3)} ms @ 3.072MHz`, 10, 14);
}
