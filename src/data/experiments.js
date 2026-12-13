/**
 * Curriculum Data: Aliah University ECEUGPC14 8085 Lab Manual (Assignments 1-8)
 * + Level 9 Exam Specials (De Morgan's Laws, Unpack Byte, Complements, Set Bits, Swap).
 */
import { LEVELS_1_3 } from "./levels_1_3.js";
import { LEVELS_4_5 } from "./levels_4_5.js";
import { LEVELS_6_7 } from "./levels_6_7.js";
import { LEVELS_8_9 } from "./levels_8_9.js";

export const LEVELS = [...LEVELS_1_3, ...LEVELS_4_5, ...LEVELS_6_7, ...LEVELS_8_9];

export function getExperimentById(id) {
  for (const level of LEVELS) {
    for (const exp of level.experiments) {
      if (exp.id === id) return { level, exp };
    }
  }
  return null;
}

export function getAllExperiments() {
  return LEVELS.flatMap((lvl) => lvl.experiments.map((exp) => ({ level: lvl, exp })));
}
