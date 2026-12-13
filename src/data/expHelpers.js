/**
 * Shared random input & hex formatting helpers for 8085 experiments.
 */
import { hex2, hex4 } from "../core/assembler8085.js";
export { hex2, hex4 };

export function randByte(min = 0x05, max = 0x7f) {
  return (Math.floor(Math.random() * (max - min + 1)) + min) & 0xff;
}

export function randBcdByte(maxDigit = 9) {
  const tens = Math.floor(Math.random() * (maxDigit + 1));
  const ones = Math.floor(Math.random() * 10);
  return ((tens << 4) | ones) & 0xff;
}
