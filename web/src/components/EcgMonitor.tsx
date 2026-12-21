import React, { useEffect, useRef } from 'react';
import { sampleEcgAt, type EcgSample } from '@shared/ecgEngine';
import type { Vitals } from '@shared/types';

interface EcgMonitorProps {
  vitals: Vitals;
  compact?: boolean;
  ultraCompact?: boolean;
}

/**
 * Pure bedside ECG II & vitals monitor — intentionally omits diagnostic labels
 * (e.g., "Asystole", "VF", "CHB") so the learner interprets the waveform directly.
 */
export const EcgMonitor: React.FC<EcgMonitorProps> = ({
  vitals,
  compact = false,
  ultraCompact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const patternRef = useRef(vitals.ecg);

  useEffect(() => {
    patternRef.current = vitals.ecg;
  }, [vitals.ecg]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let samples: EcgSample[] = [];
    let phase = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(100, Math.floor(rect.width * dpr));
      canvas.height = Math.max(60, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      samples = new Array(Math.max(100, Math.floor(rect.width))).fill({
        y: 0,
        pacer: false,
        miss: false,
      });
    };

    const drawLoop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const pattern = patternRef.current;

      if (w > 0 && h > 0) {
        const pixelsPerSec = 105;
        const steps = Math.max(1, Math.round(dt * pixelsPerSec));
        for (let i = 0; i < steps; i++) {
          phase += dt / steps;
          samples.push(sampleEcgAt(phase, pattern, false));
          if (samples.length > w) samples.shift();
        }

        ctx.clearRect(0, 0, w, h);
        const midY = h * 0.58;
        const amp = h * 0.39;

        // Draw yellow pacer spikes (raw monitor output)
        for (let x = 0; x < samples.length; x++) {
          const s = samples[x];
          if (s.pacer) {
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x, midY + amp * 0.2);
            ctx.lineTo(x, midY - amp * 0.95);
            ctx.stroke();
          }
        }

        // Draw main ECG II waveform
        const isDanger = pattern === 'asystole' || pattern === 'vf';
        ctx.strokeStyle = isDanger ? '#f87171' : '#34d399';
        ctx.lineWidth = 2.2;
        ctx.lineJoin = 'round';
        ctx.shadowColor = isDanger
          ? 'rgba(248, 113, 113, 0.55)'
          : 'rgba(52, 211, 153, 0.55)';
        ctx.shadowBlur = 7;
        ctx.beginPath();
        for (let x = 0; x < samples.length; x++) {
          const py = midY - samples[x].y * amp;
          if (x === 0) ctx.moveTo(x, py);
          else ctx.lineTo(x, py);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      rafId = window.requestAnimationFrame(drawLoop);
    };

    resize();
    window.addEventListener('resize', resize);
    rafId = window.requestAnimationFrame(drawLoop);

    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const hrColorClass =
    vitals.hr === 0 || vitals.hr < 40
      ? 'text-red-400'
      : vitals.hr < 60
        ? 'text-amber-300'
        : 'text-emerald-400';

  return (
    <div className="rounded-xl overflow-hidden border border-emerald-500/35 bg-[#061214]/92 backdrop-blur-md shadow-xl">
      {/* Minimal telemetry bar: Lead II + Pacer rate only */}
      <div className="px-3 py-1 bg-slate-950/85 border-b border-emerald-500/20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-mono-tech">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-emerald-400 font-bold tracking-wide">ECG II · 25 mm/s</span>
        </div>
        {vitals.pacer !== null && (
          <div className="px-1.5 py-0.5 rounded bg-yellow-400/15 border border-yellow-400/40 text-yellow-300 text-[10px] font-mono-tech font-bold">
            PACER {vitals.pacer} bpm
          </div>
        )}
      </div>

      {/* Waveform + Numeric Vitals */}
      <div className="grid grid-cols-12 monitor-grid">
        <div
          className={`${
            ultraCompact ? 'col-span-8 h-[68px]' : compact ? 'col-span-8 h-24' : 'col-span-8 h-28'
          } relative border-r border-emerald-500/20`}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />
        </div>

        <div className="col-span-4 flex flex-col justify-around divide-y divide-emerald-500/20 px-2 py-0.5">
          <div className="flex items-baseline justify-between gap-1">
            <span className="text-[9px] text-slate-400 font-semibold">HR</span>
            <span
              className={`font-mono-tech ${
                ultraCompact ? 'text-base' : compact ? 'text-lg' : 'text-xl'
              } font-bold tabular-nums leading-none ${hrColorClass}`}
            >
              {vitals.hr}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-1 pt-0.5">
            <span className="text-[9px] text-slate-400 font-semibold">BP</span>
            <span
              className={`font-mono-tech ${
                ultraCompact ? 'text-[11px]' : compact ? 'text-xs' : 'text-sm'
              } font-bold text-cyan-300 tabular-nums leading-none`}
            >
              {vitals.bp}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-1 pt-0.5">
            <span className="text-[9px] text-slate-400 font-semibold">SpO₂</span>
            <span
              className={`font-mono-tech ${
                ultraCompact ? 'text-xs' : compact ? 'text-sm' : 'text-base'
              } font-bold text-amber-300 tabular-nums leading-none`}
            >
              {vitals.spo2}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
