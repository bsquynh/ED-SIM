import React, { useEffect, useState } from 'react';
import type { Choice, ChoiceTag, StatusColor, Vitals } from '@shared/types';
import { EcgMonitor } from './EcgMonitor';

function tagLabel(tag: ChoiceTag): string {
  if (tag === 'optimal') return 'Tối ưu';
  if (tag === 'suboptimal') return 'Chậm trễ';
  return 'Nguy hiểm';
}

interface SceneMediaProps {
  scene: string;
}

/**
 * Automatically prefers `/assets/scenes/<scene>.mp4` (looping clip) when available,
 * and seamlessly falls back to `.jpg` -> `.png` static image.
 */
const SceneMediaLayer: React.FC<SceneMediaProps> = ({ scene }) => {
  const [mediaMode, setMediaMode] = useState<'mp4' | 'jpg' | 'png'>('mp4');

  useEffect(() => {
    setMediaMode('mp4');
  }, [scene]);

  const basePath = `${import.meta.env.BASE_URL}assets/scenes/${scene}`;

  if (mediaMode === 'mp4') {
    return (
      <video
        key={`${scene}-mp4`}
        src={`${basePath}.mp4`}
        autoPlay
        loop
        muted
        playsInline
        onError={() => setMediaMode('jpg')}
        className="w-full h-full object-cover scene-ken-burns"
      />
    );
  }

  return (
    <img
      key={`${scene}-${mediaMode}`}
      src={`${basePath}.${mediaMode}`}
      alt={`Clinical scene: ${scene}`}
      onError={() => {
        if (mediaMode === 'jpg') setMediaMode('png');
      }}
      className="w-full h-full object-cover scene-ken-burns"
    />
  );
};

interface SceneViewportProps {
  layout: 'horizontal' | 'vertical';
  scene: string;
  statusColor: StatusColor;
  clinicalText: string;
  vitals: Vitals;
  nodePhase: 'reading' | 'deciding';
  timerRemaining: number;
  isEndNode: boolean;
  cprActive: boolean;
  shockTrigger: number;
  choices?: Choice[];
  awaitingNext: boolean;
  pendingChoice: Choice | null;
  onSelectChoice: (choice: Choice) => void;
  onSkipReading?: () => void;
  onSkipWait?: () => void;
  debriefOverlay?: React.ReactNode;
}

export const SceneViewport: React.FC<SceneViewportProps> = ({
  layout,
  scene,
  statusColor,
  clinicalText,
  vitals,
  nodePhase,
  timerRemaining,
  isEndNode,
  cprActive,
  shockTrigger,
  choices = [],
  awaitingNext,
  pendingChoice,
  onSelectChoice,
  onSkipReading,
  onSkipWait,
  debriefOverlay,
}) => {
  const [activeScene, setActiveScene] = useState(scene);
  const [prevScene, setPrevScene] = useState<string | null>(null);
  const [fading, setFading] = useState(false);
  const [shockActive, setShockActive] = useState(false);

  // Smooth 300ms crossfade whenever scene changes
  useEffect(() => {
    if (scene === activeScene) return;
    setPrevScene(activeScene);
    setActiveScene(scene);
    setFading(true);
    const t = window.setTimeout(() => {
      setPrevScene(null);
      setFading(false);
    }, 310);
    return () => window.clearTimeout(t);
  }, [scene, activeScene]);

  // Trigger 250ms shock flash + frame shake
  useEffect(() => {
    if (shockTrigger <= 0) return;
    setShockActive(true);
    const t = window.setTimeout(() => setShockActive(false), 290);
    return () => window.clearTimeout(t);
  }, [shockTrigger]);

  const isVertical = layout === 'vertical';

  const frameSizeClass = isVertical
    ? 'w-full max-w-[430px] mx-auto min-h-[760px] h-[calc(100vh-5.5rem)] max-h-[880px]'
    : 'w-full aspect-[16/9] min-h-[540px] max-h-[calc(100vh-5.5rem)]';

  const renderChoicesGrid = () => (
    <div className={isVertical ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2'}>
      {choices.map((choice) => {
        const isSelected = pendingChoice?.id === choice.id;
        let btnClass =
          'choice-btn w-full text-left px-3 py-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-900/95 backdrop-blur-md border border-white/20 flex items-center gap-2.5 shadow-lg';
        if (awaitingNext) {
          if (isSelected) {
            const borderCls =
              choice.tag === 'optimal'
                ? 'border-emerald-400 bg-emerald-950/90'
                : choice.tag === 'suboptimal'
                  ? 'border-amber-400 bg-amber-950/90'
                  : 'border-red-400 bg-red-950/90';
            btnClass = `w-full text-left px-3 py-2.5 rounded-xl backdrop-blur-md border-2 ${borderCls} flex items-center gap-2.5 shadow-lg`;
          } else {
            btnClass =
              'w-full text-left px-3 py-2.5 rounded-xl bg-slate-950/45 border border-white/10 flex items-center gap-2.5 opacity-40';
          }
        }

        return (
          <button
            key={choice.id}
            type="button"
            disabled={awaitingNext}
            onClick={() => onSelectChoice(choice)}
            className={btnClass}
          >
            <span className="w-7 h-7 rounded-lg bg-cyan-500/25 border border-cyan-300/50 text-cyan-100 font-bold text-xs flex items-center justify-center shrink-0">
              {choice.id}
            </span>
            <span className="text-xs sm:text-[13px] font-semibold text-white leading-snug">
              {choice.label}
            </span>
          </button>
        );
      })}
    </div>
  );

  const renderFeedbackToast = () =>
    awaitingNext && pendingChoice ? (
      <div
        onClick={onSkipWait}
        role="button"
        tabIndex={0}
        className={`rounded-xl px-3.5 py-2.5 backdrop-blur-md border shadow-xl cursor-pointer transition ${
          pendingChoice.tag === 'optimal'
            ? 'bg-emerald-950/90 border-emerald-400/65'
            : pendingChoice.tag === 'suboptimal'
              ? 'bg-amber-950/90 border-amber-400/65'
              : 'bg-red-950/90 border-red-400/70'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-1">
          <span
            className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full shrink-0 ${
              pendingChoice.tag === 'optimal'
                ? 'badge-optimal'
                : pendingChoice.tag === 'suboptimal'
                  ? 'badge-suboptimal'
                  : 'badge-critical'
            }`}
          >
            {tagLabel(pendingChoice.tag)}
          </span>
          <span className="text-[11px] font-mono-tech text-cyan-200 animate-pulse">
            Chuyển cảnh →
          </span>
        </div>
        <p className="text-xs text-slate-100 leading-snug">{pendingChoice.feedback}</p>
      </div>
    ) : null;

  return (
    <div
      className={`relative rounded-2xl overflow-hidden border border-slate-700/70 bg-slate-950 shadow-2xl ${frameSizeClass} ${
        shockActive ? 'scene-shock-shake' : ''
      }`}
    >
      {/* Animated Patient Scene Background */}
      <div className={`absolute inset-0 overflow-hidden ${cprActive ? 'scene-cpr-bounce' : ''}`}>
        {prevScene && (
          <div
            className="absolute inset-0 transition-opacity duration-300 ease-out"
            style={{ opacity: fading ? 0 : 1 }}
          >
            <SceneMediaLayer scene={prevScene} />
          </div>
        )}
        <div className="absolute inset-0 transition-opacity duration-300 ease-in">
          <SceneMediaLayer scene={activeScene} />
        </div>
      </div>

      {/* Physiological alert overlay (CPR 110bpm red border or red status vignette) */}
      <div
        className={`absolute inset-0 pointer-events-none z-[4] ${
          cprActive
            ? 'scene-cpr-border'
            : statusColor === 'red'
              ? 'scene-alert-pulse'
              : ''
        }`}
      />

      {/* Defibrillation / Shock white flash */}
      {shockActive && (
        <div className="absolute inset-0 bg-white pointer-events-none scene-shock-flash z-30" />
      )}

      {/* Subtle top & bottom dark scrims for crisp readability */}
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-slate-950/85 via-slate-950/40 to-transparent pointer-events-none z-[5]" />
      <div
        className={`absolute inset-x-0 bottom-0 ${
          isVertical ? 'h-[62%]' : 'h-[48%]'
        } bg-gradient-to-t from-slate-950/95 via-slate-950/65 to-transparent pointer-events-none z-[5]`}
      />

      {/* Active Simulation HUD (Only Clinical Scenario + Raw Monitor + Choices) */}
      {!isEndNode ? (
        <div className="relative z-10 h-full flex flex-col justify-between p-3 sm:p-4 gap-3">
          {/* TOP BAR: Clinical vignette + reading/countdown indicator */}
          <div className="flex items-start justify-between gap-2.5">
            <div
              className={`max-w-2xl rounded-xl backdrop-blur-md px-3.5 py-2.5 shadow-lg transition-all border ${
                nodePhase === 'reading'
                  ? 'bg-slate-950/90 border-cyan-400/70 ring-2 ring-cyan-400/25'
                  : 'bg-slate-950/80 border-white/15'
              }`}
            >
              {nodePhase === 'reading' && (
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-cyan-300">
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                    Đang đọc bệnh cảnh...
                  </span>
                  {onSkipReading && (
                    <button
                      type="button"
                      onClick={onSkipReading}
                      className="text-[10px] font-semibold px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 border border-cyan-400/40 transition"
                    >
                      Bỏ qua →
                    </button>
                  )}
                </div>
              )}
              <p className="text-xs sm:text-sm font-medium text-slate-100 leading-relaxed">
                {clinicalText}
              </p>
            </div>

            {nodePhase === 'reading' ? (
              <div className="px-3 py-2 rounded-xl bg-cyan-950/85 backdrop-blur-md border border-cyan-400/50 flex items-center gap-1.5 shrink-0 shadow-lg">
                <span className="text-xs">🎙️</span>
                <span className="font-mono-tech text-xs font-bold text-cyan-200">ĐỌC</span>
              </div>
            ) : (
              <div className="px-3 py-2 rounded-xl bg-slate-950/85 backdrop-blur-md border border-amber-400/50 flex items-center gap-1.5 shrink-0 shadow-lg">
                <span className="text-[10px] uppercase font-semibold text-slate-400">⏱</span>
                <span
                  className={`font-mono-tech text-base font-bold tabular-nums ${
                    timerRemaining <= 5 ? 'text-red-400 animate-pulse' : 'text-amber-300'
                  }`}
                >
                  {Math.max(0, timerRemaining)}s
                </span>
              </div>
            )}
          </div>

          {/* BOTTOM DOCK: Responsive Horizontal (Monitor left + Choices right) vs Vertical (Monitor stacked above Choices) */}
          {isVertical ? (
            <div className="flex flex-col gap-2.5">
              {renderFeedbackToast()}
              <EcgMonitor vitals={vitals} compact />
              {renderChoicesGrid()}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {renderFeedbackToast()}
              <div className="grid grid-cols-12 gap-3 items-end">
                <div className="col-span-5">
                  <EcgMonitor vitals={vitals} compact />
                </div>
                <div className="col-span-7">{renderChoicesGrid()}</div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* End Node Debrief Overlay inside the single frame */
        <div className="relative z-20 h-full bg-slate-950/82 backdrop-blur-md p-4 sm:p-6 overflow-y-auto flex items-start sm:items-center justify-center">
          <div className="w-full max-w-2xl">{debriefOverlay}</div>
        </div>
      )}
    </div>
  );
};
