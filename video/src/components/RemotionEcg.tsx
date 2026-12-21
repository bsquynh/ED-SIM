import React from 'react';
import { interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { sampleEcgAt } from '@shared/ecgEngine';
import type { Vitals } from '@shared/types';

interface RemotionEcgProps {
  vitals: Vitals;
  width?: number;
  height?: number;
}

export const RemotionEcg: React.FC<RemotionEcgProps> = ({
  vitals,
  width = 980,
  height = 200,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const graphW = 680;
  const graphH = height;
  const pixelsPerSec = 130;
  const currentSec = frame / fps;
  const windowSec = graphW / pixelsPerSec;

  const midY = graphH * 0.58;
  const amp = graphH * 0.38;
  const stepPx = 3;

  const points: string[] = [];
  const pacerX: number[] = [];
  const missX: number[] = [];

  for (let x = 0; x <= graphW; x += stepPx) {
    const t = Math.max(0, currentSec - windowSec + x / pixelsPerSec);
    const s = sampleEcgAt(t, vitals.ecg, true);
    const py = midY - s.y * amp;
    points.push(`${x},${py.toFixed(1)}`);
    if (s.pacer && (pacerX.length === 0 || x - pacerX[pacerX.length - 1] > 18)) {
      pacerX.push(x);
    }
    if (s.miss && (missX.length === 0 || x - missX[missX.length - 1] > 35)) {
      missX.push(x);
    }
  }

  const isDanger = vitals.ecg === 'asystole' || vitals.ecg === 'vf';
  const strokeColor = isDanger ? '#f87171' : '#34d399';
  const hrColor =
    vitals.hr === 0 || vitals.hr < 40
      ? '#f87171'
      : vitals.hr < 60
        ? '#fcd34d'
        : '#34d399';

  const missPulse = interpolate(Math.sin((frame / fps) * 8), [-1, 1], [0.45, 1]);

  return (
    <div
      style={{
        width,
        borderRadius: 24,
        overflow: 'hidden',
        border: '2px solid rgba(52, 211, 153, 0.35)',
        backgroundColor: '#061214',
        boxShadow: '0 18px 40px rgba(0, 0, 0, 0.55)',
      }}
    >
      {/* Top Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 20px',
          backgroundColor: 'rgba(2, 6, 23, 0.88)',
          borderBottom: '1px solid rgba(52, 211, 153, 0.22)',
          fontFamily: 'monospace',
          fontSize: 20,
        }}
      >
        <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          <span style={{ color: '#34d399', fontWeight: 800 }}>ECG II</span>
          <span style={{ color: '#cbd5e1', fontSize: 18 }}>{vitals.ecgLabel}</span>
        </div>
        {vitals.pacer !== null && (
          <div
            style={{
              padding: '3px 10px',
              borderRadius: 8,
              backgroundColor: 'rgba(250, 204, 21, 0.16)',
              border: '1px solid rgba(250, 204, 21, 0.45)',
              color: '#fde047',
              fontWeight: 700,
              fontSize: 17,
            }}
          >
            PACER: {vitals.pacer} bpm
          </div>
        )}
      </div>

      {/* Waveform + Vitals */}
      <div style={{ display: 'flex', height: graphH }}>
        <div
          style={{
            width: graphW,
            height: graphH,
            position: 'relative',
            borderRight: '1px solid rgba(52, 211, 153, 0.22)',
            backgroundImage:
              'linear-gradient(rgba(52,211,153,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(52,211,153,0.08) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        >
          <svg width={graphW} height={graphH}>
            {pacerX.map((x) => (
              <line
                key={`p-${x}`}
                x1={x}
                y1={midY + amp * 0.2}
                x2={x}
                y2={midY - amp * 0.95}
                stroke="#facc15"
                strokeWidth={3}
              />
            ))}
            {missX.map((x) => (
              <text
                key={`m-${x}`}
                x={Math.max(4, x - 16)}
                y={graphH - 12}
                fill="#f87171"
                fontFamily="monospace"
                fontWeight={800}
                fontSize={14}
              >
                MISS
              </text>
            ))}
            <polyline
              fill="none"
              stroke={strokeColor}
              strokeWidth={3.5}
              strokeLinejoin="round"
              points={points.join(' ')}
            />
          </svg>
          {vitals.ecg === 'pacer_intermittent' && (
            <div
              style={{
                position: 'absolute',
                top: 10,
                right: 12,
                padding: '4px 10px',
                borderRadius: 8,
                backgroundColor: 'rgba(220, 38, 38, 0.9)',
                color: '#fff',
                fontFamily: 'monospace',
                fontWeight: 800,
                fontSize: 16,
                opacity: missPulse,
              }}
            >
              MISS CAPTURE
            </div>
          )}
        </div>

        {/* Vitals Column */}
        <div
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-around',
            padding: '10px 20px',
            fontFamily: 'monospace',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ color: '#94a3b8', fontSize: 18, fontWeight: 700 }}>HR</span>
            <div>
              <span style={{ color: hrColor, fontSize: 44, fontWeight: 800 }}>{vitals.hr}</span>
              <span style={{ color: '#64748b', fontSize: 15, marginLeft: 6 }}>bpm</span>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ color: '#94a3b8', fontSize: 18, fontWeight: 700 }}>BP</span>
            <div>
              <span style={{ color: '#67e8f9', fontSize: 32, fontWeight: 800 }}>{vitals.bp}</span>
              <span style={{ color: '#64748b', fontSize: 14, marginLeft: 6 }}>mmHg</span>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ color: '#94a3b8', fontSize: 18, fontWeight: 700 }}>SpO₂</span>
            <div>
              <span style={{ color: '#fcd34d', fontSize: 32, fontWeight: 800 }}>{vitals.spo2}</span>
              <span style={{ color: '#64748b', fontSize: 15, marginLeft: 4 }}>%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
