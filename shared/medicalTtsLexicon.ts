import lexiconData from './medical_tts_lexicon.json';

interface LexiconRule {
  pattern: string;
  replace: string;
  flags?: string;
}

const compiledRules: Array<{ regex: RegExp; replace: string }> = (
  lexiconData.rules as LexiconRule[]
).map((r) => ({
  regex: new RegExp(r.pattern, `g${r.flags || ''}`),
  replace: r.replace,
}));

/**
 * Convert raw Vietnamese clinical text with lab units (mmol/L, mg/dL, g/dL, mmHg, ms...)
 * and medical acronyms (QTc, ECG, K+, Mg2+, NB, HA, IV...) into natural spoken Vietnamese.
 */
export function normalizeMedicalVi(text: string): string {
  let out = text.trim();
  for (const rule of compiledRules) {
    out = out.replace(rule.regex, rule.replace);
  }
  return out.trim();
}
