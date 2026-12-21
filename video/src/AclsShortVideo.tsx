import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { isCprNode, isShockChoice } from '@shared/ecgEngine';
import type {
  AudioManifest,
  CaseData,
  CaseNode,
  ChoiceTag,
  SelectedPathExport,
} from '@shared/types';
import { RemotionEcg } from './components/RemotionEcg';
import { RemotionScene, type SceneMediaMap } from './components/RemotionScene';

export interface AclsVideoProps {
  caseData: CaseData;
  selectedPath: SelectedPathExport;
  audioManifest: AudioManifest | null;
  sceneMedia: SceneMediaMap;
}

const DEFAULT_SITUATION_SEC = 3.2;
const DEFAULT_QUESTION_SEC = 2.4;
const COUNTDOWN_SEC = 4.0;
const DEFAULT_FEEDBACK_SEC = 3.6;
const DEFAULT_OUTCOME_SEC = 4.5;

export interface ComputedStepTiming {
  stepIndex: number;
  nodeId: string;
  prevScene: string | null;
  startFrame: number;
  durationFrames: number;
  sitFrames: number;
  qFrames: number;
  cdStartFrame: number;
  cdFrames: number;
  fbStartFrame: number;
  fbFrames: number;
  sitAudio?: string;
  qAudio?: string;
  fbAudio?: string;
  sitText: string;
  qText: string;
  fbText: string;
}

export function computeTimeline(
  caseData: CaseData,
  selectedPath: SelectedPathExport,
  audioManifest: AudioManifest | null,
  fps: number
): {
  steps: ComputedStepTiming[];
  outcomeStartFrame: number;
  outcomeFrames: number;
  outcomeAudio?: string;
  totalFrames: number;
} {
  let cursor = 0;
  let prevScene: string | null = null;
  const steps: ComputedStepTiming[] = [];

  for (let i = 0; i < selectedPath.path.length; i++) {
    const step = selectedPath.path[i];
    const node = caseData.nodes[step.node];
    const mStep = audioManifest?.steps[i];

    const sitSec = mStep ? mStep.segments.situation.durationSec + 0.25 : DEFAULT_SITUATION_SEC;
    const qSec = mStep ? mStep.segments.question.durationSec + 0.2 : DEFAULT_QUESTION_SEC;
    const cdSec = mStep ? mStep.segments.countdown.durationSec : COUNTDOWN_SEC;
    const fbSec = mStep ? mStep.segments.feedback.durationSec + 0.4 : DEFAULT_FEEDBACK_SEC;

    const sitFrames = Math.round(sitSec * fps);
    const qFrames = Math.round(qSec * fps);
    const cdFrames = Math.round(cdSec * fps);
    const fbFrames = Math.round(fbSec * fps);
    const durationFrames = sitFrames + qFrames + cdFrames + fbFrames;

    const choiceObj = node?.choices?.find((c) => c.id === step.choice);
    const feedbackStr = choiceObj?.feedback || node?.timeoutChoice?.feedback || '';

    steps.push({
      stepIndex: i,
      nodeId: step.node,
      prevScene,
      startFrame: cursor,
      durationFrames,
      sitFrames,
      qFrames,
      cdStartFrame: sitFrames + qFrames,
      cdFrames,
      fbStartFrame: sitFrames + qFrames + cdFrames,
      fbFrames,
      sitAudio: mStep?.segments.situation.src,
      qAudio: mStep?.segments.question.src,
      fbAudio: mStep?.segments.feedback.src,
      sitText: mStep?.segments.situation.text || `${node?.title || ''}`,
      qText: mStep?.segments.question.text || node?.prompt || '',
      fbText: mStep?.segments.feedback.text || `Đáp án ${step.choice}: ${step.label}. ${feedbackStr}`,
    });

    cursor += durationFrames;
    prevScene = node?.scene || prevScene;
  }

  const outcomeSec = audioManifest?.outcome
    ? audioManifest.outcome.durationSec
    : DEFAULT_OUTCOME_SEC;
  const outcomeFrames = Math.round(outcomeSec * fps);
  const outcomeStartFrame = cursor;
  cursor += outcomeFrames;

  return {
    steps,
    outcomeStartFrame,
    outcomeFrames,
    outcomeAudio: audioManifest?.outcome?.src,
    totalFrames: Math.max(fps * 3, cursor),
  };
}

function tagStyle(tag: ChoiceTag): { bg: string; border: string; text: string; label: string } {
  if (tag === 'optimal') {
    return {
      bg: 'rgba(16, 185, 129, 0.22)',
      border: '#34d399',
      text: '#6ee7b7',
      label: 'TỐI ƯU',
    };
  }
  if (tag === 'suboptimal') {
    return {
      bg: 'rgba(245, 158, 11, 0.22)',
      border: '#fbbf24',
      text: '#fcd34d',
      label: 'CHẬM TRỄ',
    };
  }
  return {
    bg: 'rgba(239, 68, 68, 0.28)',
    border: '#f87171',
    text: '#fca5a5',
    label: 'NGUY HIỂM',
  };
}

const StepSlide: React.FC<{
  timing: ComputedStepTiming;
  node: CaseNode;
  step: SelectedPathExport['path'][number];
  sceneMedia: SceneMediaMap;
}> = ({ timing, node, step, sceneMedia }) => {
  const localFrame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const inCountdown =
    localFrame >= timing.cdStartFrame && localFrame < timing.fbStartFrame;
  const inFeedback = localFrame >= timing.fbStartFrame;
  const inQuestion = localFrame >= timing.sitFrames && localFrame < timing.cdStartFrame;

  const countdownNum = inCountdown
    ? Math.max(1, 4 - Math.floor((localFrame - timing.cdStartFrame) / fps))
    : null;

  const shock = isShockChoice({ label: step.label, shock: step.shock });
  const cprActive = isCprNode(timing.nodeId, node);
  const tStyle = tagStyle(step.tag);

  const popupScale = inFeedback
    ? spring({
        frame: localFrame - timing.fbStartFrame,
        fps,
        config: { damping: 14, stiffness: 220 },
      })
    : 0;

  const activeSubtitle = inFeedback
    ? timing.fbText
    : inQuestion || inCountdown
      ? timing.qText
      : timing.sitText;

  return (
    <AbsoluteFill
      style={{
        background: 'radial-gradient(circle at top, #172554 0%, #0b1120 55%, #020617 100%)',
        padding: '44px 48px',
        display: 'flex',
        flexDirection: 'column',
        gap: 24,
        fontFamily: 'Inter, system-ui, sans-serif',
        color: '#f8fafc',
      }}
    >
      {/* Audio Tracks */}
      {timing.sitAudio && (
        <Sequence from={0} durationInFrames={timing.sitFrames}>
          <Audio src={staticFile(timing.sitAudio)} />
        </Sequence>
      )}
      {timing.qAudio && (
        <Sequence from={timing.sitFrames} durationInFrames={timing.qFrames}>
          <Audio src={staticFile(timing.qAudio)} />
        </Sequence>
      )}
      {timing.fbAudio && (
        <Sequence from={timing.fbStartFrame} durationInFrames={timing.fbFrames}>
          <Audio src={staticFile(timing.fbAudio)} />
        </Sequence>
      )}

      {/* Top Header Pill */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div
          style={{
            padding: '10px 22px',
            borderRadius: 999,
            backgroundColor: 'rgba(6, 182, 212, 0.18)',
            border: '2px solid rgba(56, 189, 248, 0.45)',
            color: '#67e8f9',
            fontWeight: 800,
            fontSize: 22,
            letterSpacing: 1,
            textTransform: 'uppercase',
          }}
        >
          {node.category || `Bước ${timing.stepIndex + 1}`}
        </div>
        <div
          style={{
            padding: '10px 22px',
            borderRadius: 999,
            backgroundColor:
              node.statusColor === 'red'
                ? 'rgba(220, 38, 38, 0.85)'
                : node.statusColor === 'green'
                  ? 'rgba(16, 185, 129, 0.85)'
                  : 'rgba(245, 158, 11, 0.85)',
            color: '#fff',
            fontWeight: 800,
            fontSize: 22,
          }}
        >
          {node.statusBadge}
        </div>
      </div>

      {/* Scene Viewport (16:9 box inside 9:16 layout) */}
      <div style={{ width: '100%', height: 550, position: 'relative' }}>
        <RemotionScene
          scene={node.scene || 'bradycardia'}
          prevScene={timing.prevScene}
          sceneMedia={sceneMedia}
          cprActive={cprActive}
          statusColor={node.statusColor}
          shockFrame={shock ? timing.fbStartFrame : null}
          localFrame={localFrame}
        />

        {/* Big 4-3-2-1 Countdown Overlay */}
        {countdownNum !== null && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(2, 6, 23, 0.35)',
              borderRadius: 28,
            }}
          >
            <div
              style={{
                width: 190,
                height: 190,
                borderRadius: 999,
                backgroundColor: 'rgba(15, 23, 42, 0.92)',
                border: '6px solid #fbbf24',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 112,
                fontWeight: 900,
                color: countdownNum <= 2 ? '#f87171' : '#fcd34d',
                boxShadow: '0 0 60px rgba(251, 191, 36, 0.45)',
              }}
            >
              {countdownNum}
            </div>
          </div>
        )}

        {/* Intervention Pop-up */}
        {inFeedback && (
          <div
            style={{
              position: 'absolute',
              bottom: 22,
              left: 22,
              right: 22,
              transform: `scale(${popupScale})`,
              backgroundColor: 'rgba(2, 6, 23, 0.94)',
              border: `3px solid ${tStyle.border}`,
              borderRadius: 20,
              padding: '16px 24px',
              boxShadow: '0 16px 40px rgba(0,0,0,0.65)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ color: tStyle.text, fontWeight: 800, fontSize: 18 }}>
                CAN THIỆP ĐÃ CHỌN · {tStyle.label}
              </span>
              <span style={{ color: tStyle.text, fontFamily: 'monospace', fontWeight: 800, fontSize: 20 }}>
                {step.points >= 0 ? `+${step.points}` : step.points} điểm
              </span>
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: '#ffffff' }}>
              {step.choice}: {step.label}
            </div>
          </div>
        )}
      </div>

      {/* Deterministic ECG Monitor */}
      <RemotionEcg vitals={node.vitals} width={984} height={210} />

      {/* Question & Choices Card */}
      <div
        style={{
          flex: 1,
          borderRadius: 26,
          backgroundColor: 'rgba(15, 23, 42, 0.92)',
          border: '2px solid rgba(148, 163, 184, 0.22)',
          padding: '24px 28px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ fontSize: 32, fontWeight: 800, lineHeight: 1.25, color: '#ffffff' }}>
          {node.title}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {(node.choices || []).map((c) => {
            const isPicked = inFeedback && c.id === step.choice;
            const dimmed = inFeedback && !isPicked;
            return (
              <div
                key={c.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 16,
                  padding: '14px 18px',
                  borderRadius: 16,
                  backgroundColor: isPicked ? tStyle.bg : 'rgba(30, 41, 59, 0.85)',
                  border: `2px solid ${isPicked ? tStyle.border : 'rgba(71, 85, 105, 0.7)'}`,
                  opacity: dimmed ? 0.35 : 1,
                }}
              >
                <div
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 12,
                    backgroundColor: 'rgba(6, 182, 212, 0.2)',
                    border: '2px solid rgba(56, 189, 248, 0.5)',
                    color: '#67e8f9',
                    fontWeight: 900,
                    fontSize: 24,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {c.id}
                </div>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#f1f5f9', lineHeight: 1.3 }}>
                  {c.label}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Subtitles Bar */}
      <div
        style={{
          minHeight: 130,
          borderRadius: 20,
          backgroundColor: 'rgba(2, 6, 23, 0.92)',
          border: '2px solid rgba(56, 189, 248, 0.35)',
          padding: '18px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          fontSize: 26,
          fontWeight: 700,
          lineHeight: 1.4,
          color: '#f8fafc',
        }}
      >
        {activeSubtitle}
      </div>
    </AbsoluteFill>
  );
};

const OutcomeSlide: React.FC<{
  endNode: CaseNode;
  selectedPath: SelectedPathExport;
  sceneMedia: SceneMediaMap;
  audioSrc?: string;
}> = ({ endNode, selectedPath, sceneMedia, audioSrc }) => {
  const localFrame = useCurrentFrame();
  const opacity = interpolate(localFrame, [0, 12], [0, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill
      style={{
        background: endNode.success
          ? 'radial-gradient(circle at top, #064e3b 0%, #0b1120 60%, #020617 100%)'
          : 'radial-gradient(circle at top, #7f1d1d 0%, #0b1120 60%, #020617 100%)',
        padding: '56px 48px',
        display: 'flex',
        flexDirection: 'column',
        gap: 28,
        fontFamily: 'Inter, system-ui, sans-serif',
        color: '#f8fafc',
        opacity,
      }}
    >
      {audioSrc && <Audio src={staticFile(audioSrc)} />}

      <div
        style={{
          textAlign: 'center',
          fontSize: 28,
          fontWeight: 900,
          letterSpacing: 2,
          color: endNode.success ? '#6ee7b7' : '#fca5a5',
        }}
      >
        {endNode.success ? '✓ CỨU SỐNG BỆNH NHÂN' : '✕ HỒI SỨC THẤT BẠI'}
      </div>

      <div style={{ width: '100%', height: 560 }}>
        <RemotionScene
          scene={endNode.scene || 'stable'}
          prevScene={null}
          sceneMedia={sceneMedia}
          cprActive={false}
          statusColor={endNode.statusColor}
          shockFrame={null}
          localFrame={localFrame}
        />
      </div>

      <RemotionEcg vitals={endNode.vitals} width={984} height={210} />

      <div
        style={{
          borderRadius: 26,
          backgroundColor: 'rgba(15, 23, 42, 0.9)',
          border: `3px solid ${endNode.success ? '#34d399' : '#f87171'}`,
          padding: '32px 30px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ fontSize: 40, fontWeight: 900, color: '#fff' }}>{endNode.title}</div>
        <div style={{ fontSize: 28, color: '#cbd5e1', lineHeight: 1.45 }}>{endNode.summary}</div>
        <div
          style={{
            marginTop: 12,
            display: 'flex',
            justifyContent: 'center',
            gap: 24,
            fontFamily: 'monospace',
            fontSize: 28,
            fontWeight: 800,
          }}
        >
          <span style={{ color: '#6ee7b7' }}>ĐIỂM: {selectedPath.score}</span>
          <span style={{ color: '#67e8f9' }}>SỐ BƯỚC: {selectedPath.path.length}</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const AclsShortVideo: React.FC<AclsVideoProps> = ({
  caseData,
  selectedPath,
  audioManifest,
  sceneMedia,
}) => {
  const { fps } = useVideoConfig();
  const timeline = computeTimeline(caseData, selectedPath, audioManifest, fps);
  const endNode = caseData.nodes[selectedPath.outcome];

  return (
    <AbsoluteFill style={{ backgroundColor: '#020617' }}>
      {timeline.steps.map((timing) => {
        const step = selectedPath.path[timing.stepIndex];
        const node = caseData.nodes[timing.nodeId];
        if (!node) return null;
        return (
          <Sequence
            key={`${timing.nodeId}-${timing.stepIndex}`}
            from={timing.startFrame}
            durationInFrames={timing.durationFrames}
          >
            <StepSlide timing={timing} node={node} step={step} sceneMedia={sceneMedia} />
          </Sequence>
        );
      })}

      {endNode && (
        <Sequence from={timeline.outcomeStartFrame} durationInFrames={timeline.outcomeFrames}>
          <OutcomeSlide
            endNode={endNode}
            selectedPath={selectedPath}
            sceneMedia={sceneMedia}
            audioSrc={timeline.outcomeAudio}
          />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};
