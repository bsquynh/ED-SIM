import type { EcgPattern } from './types';

export interface EcgSample {
  y: number;
  pacer: boolean;
  miss: boolean;
}

/**
 * Deterministic pseudo-noise helper so Remotion renders frame-accurate ECG
 * without flicker while live Canvas also looks natural.
 */
function deterministicNoise(sec: number, freq = 137.5): number {
  const x = Math.sin(sec * freq) * 43758.5453;
  return (x - Math.floor(x)) - 0.5;
}

export function qrsShape(t: number): number {
  if (t >= 0.0 && t < 0.03) return -0.18 * (t / 0.03);
  if (t >= 0.03 && t < 0.07) return -0.18 + 1.18 * ((t - 0.03) / 0.04);
  if (t >= 0.07 && t < 0.11) return 1.0 - 1.38 * ((t - 0.07) / 0.04);
  if (t >= 0.11 && t < 0.15) return -0.38 * (1 - (t - 0.11) / 0.04);
  if (t >= 0.22 && t < 0.36) return 0.26 * Math.sin(((t - 0.22) / 0.14) * Math.PI);
  return 0;
}

export function pWaveShape(t: number): number {
  if (t >= 0 && t < 0.12) return 0.18 * Math.sin((t / 0.12) * Math.PI);
  return 0;
}

/** Severe Hyperkalemia: widened QRS + tall peaked tented T wave */
export function hyperkalemiaShape(t: number): number {
  // Widened slurred QRS (0.00 - 0.22s)
  if (t >= 0.0 && t < 0.04) return -0.18 * (t / 0.04);
  if (t >= 0.04 && t < 0.11) return -0.18 + 1.02 * ((t - 0.04) / 0.07);
  if (t >= 0.11 && t < 0.18) return 0.84 - 1.18 * ((t - 0.11) / 0.07);
  if (t >= 0.18 && t < 0.24) return -0.34 * (1 - (t - 0.18) / 0.06);
  // Tall peaked tented T wave (0.28 - 0.48s)
  if (t >= 0.28 && t < 0.38) return 0.78 * Math.pow((t - 0.28) / 0.1, 1.5);
  if (t >= 0.38 && t < 0.48) return 0.78 * Math.pow(1 - (t - 0.38) / 0.1, 1.5);
  return 0;
}

/** Narrow-complex SVT beat (~196 bpm, period ~0.306s) */
export function svtQrsShape(t: number): number {
  if (t >= 0.0 && t < 0.02) return -0.15 * (t / 0.02);
  if (t >= 0.02 && t < 0.05) return -0.15 + 1.15 * ((t - 0.02) / 0.03);
  if (t >= 0.05 && t < 0.08) return 1.0 - 1.32 * ((t - 0.05) / 0.03);
  if (t >= 0.08 && t < 0.11) return -0.32 * (1 - (t - 0.08) / 0.03);
  if (t >= 0.14 && t < 0.24) return 0.22 * Math.sin(((t - 0.14) / 0.1) * Math.PI);
  return 0;
}

/** Broad monomorphic VT complex (~185 bpm, period ~0.324s) */
export function vtComplexShape(t: number): number {
  if (t >= 0.0 && t < 0.06) return 0.92 * Math.sin((t / 0.06) * (Math.PI / 2));
  if (t >= 0.06 && t < 0.16) return 0.92 - 1.55 * ((t - 0.06) / 0.1);
  if (t >= 0.16 && t < 0.25) return -0.63 + 0.63 * ((t - 0.16) / 0.09);
  return 0;
}

/**
 * Deterministic irregularly irregular QRS helper for Atrial Fibrillation.
 * Evaluates a narrow QRS around pseudo-random R-R intervals.
 */
function sampleAfib(sec: number, avgHr: number, rand: number): number {
  // Chaotic fibrillatory baseline (f-waves)
  let y =
    Math.sin(sec * 34) * 0.05 +
    Math.sin(sec * 51 + 1.1) * 0.04 +
    Math.cos(sec * 23 + 0.4) * 0.03 +
    rand * 0.025;

  // Deterministic irregularly irregular beat times
  const basePeriod = 60 / avgHr;
  const approxIdx = Math.floor(sec / basePeriod);
  for (let k = approxIdx - 1; k <= approxIdx + 1; k++) {
    if (k < 0) continue;
    // Pseudo-random jitter in [-0.26, +0.26] of basePeriod
    const h = Math.sin(k * 12.9898 + 78.233) * 43758.5453;
    const frac = h - Math.floor(h);
    const beatTime = k * basePeriod + (frac - 0.5) * 0.52 * basePeriod;
    const dt = sec - beatTime;
    if (dt >= 0 && dt < 0.34) {
      y += qrsShape(dt);
    }
  }
  return y;
}
/** Tombstone/convex ST-elevation QRS-ST-T morphology (Anterior STEMI) */
export function stemiQrsShape(t: number): number {
  if (t >= 0.0 && t < 0.025) return -0.16 * (t / 0.025);
  if (t >= 0.025 && t < 0.065) return -0.16 + 1.12 * ((t - 0.025) / 0.04);
  if (t >= 0.065 && t < 0.1) return 0.96 - 0.44 * ((t - 0.065) / 0.035); // elevated J-point (+0.52)
  if (t >= 0.1 && t < 0.28) {
    // Convex tombstone ST segment merging into tall T wave
    const u = (t - 0.1) / 0.18;
    return 0.52 + 0.18 * Math.sin(u * Math.PI) - 0.52 * Math.pow(u, 2.2);
  }
  return 0;
}

/**
 * Sample ECG waveform at timestamp `sec` for all 8 supported ACLS patterns:
 * - chb
 * - chb_faster
 * - pacer_no_capture
 * - pacer_intermittent (with MISS markers)
 * - paced_capture
 * - sinus_paced
 * - asystole
 * - vf
 */
export function sampleEcgAt(
  sec: number,
  pattern: EcgPattern,
  deterministic = false
): EcgSample {
  let y = 0;
  let pacer = false;
  let miss = false;
  const rand = deterministic ? deterministicNoise(sec) : Math.random() - 0.5;

  if (pattern === 'asystole') {
    y = Math.sin(sec * 2.1) * 0.02 + rand * 0.025;
  } else if (pattern === 'vf') {
    y =
      Math.sin(sec * 18) * 0.28 +
      Math.sin(sec * 27 + 1.2) * 0.2 +
      Math.cos(sec * 11) * 0.18 +
      rand * 0.12;
  } else if (pattern === 'chb' || pattern === 'chb_faster') {
    // Independent P waves at 78 bpm
    const pPeriod = 60 / 78;
    const pT = ((sec % pPeriod) + pPeriod) % pPeriod;
    y += pWaveShape(pT);
    // Slow escape QRS
    const qRate = pattern === 'chb_faster' ? 52 : 28;
    const qPeriod = 60 / qRate;
    const qT = ((sec % qPeriod) + qPeriod) % qPeriod;
    y += qrsShape(qT);
  } else if (pattern === 'pacer_no_capture') {
    const pacePeriod = 60 / 70;
    const paceT = ((sec % pacePeriod) + pacePeriod) % pacePeriod;
    if (paceT < 0.02) pacer = true;
    const pT = ((sec % (60 / 78)) + 60 / 78) % (60 / 78);
    y += pWaveShape(pT);
    const qT = ((sec % (60 / 28)) + 60 / 28) % (60 / 28);
    y += qrsShape(qT);
  } else if (pattern === 'pacer_intermittent') {
    const pacePeriod = 60 / 70;
    const beatIdx = Math.floor(sec / pacePeriod);
    const paceT = ((sec % pacePeriod) + pacePeriod) % pacePeriod;
    if (paceT < 0.02) pacer = true;
    const captured = beatIdx % 3 === 0;
    if (captured) {
      y += qrsShape(paceT - 0.02);
    } else {
      if (paceT >= 0.02 && paceT < 0.045) miss = true;
      const pT = ((sec % (60 / 76)) + 60 / 76) % (60 / 76);
      y += pWaveShape(pT);
    }
      } else if (pattern === 'tdp') {
    // Torsades de Pointes: polymorphic wide complexes twisting around baseline (~225 bpm)
    const carrier = Math.sin(sec * 23.5) * 0.72 + Math.sin(sec * 47.0 + 0.6) * 0.18;
    const twistEnvelope = Math.sin(sec * 1.55); // spindle waxing/waning & polarity twist
    y = carrier * (0.28 + 0.72 * twistEnvelope) + rand * 0.04;
  } else if (pattern === 'vt') {
    // Monomorphic Ventricular Tachycardia (~185 bpm)
    const period = 60 / 185;
    const t = ((sec % period) + period) % period;
    y = vtComplexShape(t) + rand * 0.02;
  } else if (pattern === 'afib_rvr') {
    y = sampleAfib(sec, 158, rand);
  } else if (pattern === 'afib_controlled') {
    y = sampleAfib(sec, 84, rand);
  } else if (pattern === 'sinus_tachy') {
    const period = 60 / 134;
    const t = ((sec % period) + period) % period;
    y += pWaveShape(t);
    y += qrsShape(t - 0.12);
  } else if (pattern === 'svt') {
    const period = 60 / 196;
    const t = ((sec % period) + period) % period;
    y = svtQrsShape(t) + rand * 0.015;
  } else if (pattern === 'hyperkalemia') {
    const period = 60 / 44;
    const t = ((sec % period) + period) % period;
    y = hyperkalemiaShape(t) + rand * 0.015;
  } else if (pattern === 'sinus_normal') {
    const period = 60 / 78;
    const t = ((sec % period) + period) % period;
    y += pWaveShape(t);
    y += qrsShape(t - 0.16);
  } else if (pattern === 'stemi') {
    const period = 60 / 102;
    const t = ((sec % period) + period) % period;
    y += pWaveShape(t);
    y += stemiQrsShape(t - 0.14);
  } else if (pattern === 'paced_capture' || pattern === 'sinus_paced') {
    const rate = pattern === 'sinus_paced' ? 72 : 70;
    const period = 60 / rate;
    const t = ((sec % period) + period) % period;
    if (pattern === 'paced_capture' && t < 0.02) pacer = true;
    if (pattern === 'sinus_paced') {
      y += pWaveShape(t);
      y += qrsShape(t - 0.16);
    } else {
      y += qrsShape(t - 0.02);
    }
  }

  return { y, pacer, miss };
}

export function isShockChoice(choice: { label?: string; shock?: boolean }): boolean {
  if (choice.shock) return true;
  const lbl = (choice.label || '').toLowerCase();
  return lbl.includes('sốc điện') || lbl.includes('phá rung') || lbl.includes('defib');
}

export function isCprNode(nodeId: string, node?: { cprActive?: boolean; vitals?: { ecg?: EcgPattern } }): boolean {
  if (node?.cprActive) return true;
  if (nodeId === 'arrest_asystole' || nodeId === 'arrest_vf') return true;
  return node?.vitals?.ecg === 'asystole' || node?.vitals?.ecg === 'vf';
}
