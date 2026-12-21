import React from 'react';
import {
  Img,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export type SceneMediaMap = Record<string, string>;

interface RemotionSceneProps {
  scene: string;
  prevScene?: string | null;
  sceneMedia: SceneMediaMap;
  cprActive: boolean;
  statusColor: string;
  /** Local frame within the step when shock happens (null if no shock) */
  shockFrame: number | null;
  /** Frame within the current step for 300ms crossfade */
  localFrame: number;
}

const SceneAsset: React.FC<{ scene: string; sceneMedia: SceneMediaMap }> = ({
  scene,
  sceneMedia,
}) => {
  const relPath = sceneMedia[scene] || `assets/scenes/${scene}.jpg`;
  const src = staticFile(relPath);
  const isVideo = relPath.toLowerCase().endsWith('.mp4');

  if (isVideo) {
    return (
      <OffthreadVideo
        src={src}
        muted
        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
      />
    );
  }
  return <Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />;
};

export const RemotionScene: React.FC<RemotionSceneProps> = ({
  scene,
  prevScene,
  sceneMedia,
  cprActive,
  statusColor,
  shockFrame,
  localFrame,
}) => {
  const globalFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = globalFrame / fps;

  // 1. Continuous subtle Ken Burns zoom & pan
  const kbScale = 1.02 + 0.045 * Math.sin(t * 0.35);
  const kbX = -12 * Math.sin(t * 0.28);
  const kbY = -8 * Math.cos(t * 0.22);

  // 2. CPR 110 bpm rhythmic bounce (110 / 60 = 1.8333 Hz)
  const cprPhase = t * 2 * Math.PI * (110 / 60);
  const cprBounceY = cprActive ? Math.max(0, Math.sin(cprPhase)) * 10 : 0;
  const cprGlowOpacity = cprActive ? 0.3 + 0.55 * (0.5 + 0.5 * Math.sin(cprPhase)) : 0;

  // 3. Defibrillation / Shock: quick white flash + 250ms frame shake
  let shakeX = 0;
  let shakeY = 0;
  let flashOpacity = 0;
  if (shockFrame !== null) {
    const dtFrames = localFrame - shockFrame;
    const shakeDurFrames = Math.round(0.25 * fps); // 250ms
    if (dtFrames >= 0 && dtFrames <= shakeDurFrames) {
      const decay = 1 - dtFrames / shakeDurFrames;
      shakeX = Math.sin(dtFrames * 3.1) * 18 * decay;
      shakeY = Math.cos(dtFrames * 4.3) * 12 * decay;
      flashOpacity = interpolate(dtFrames, [0, 2, shakeDurFrames], [0.95, 0.7, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
    }
  }

  // 4. Smooth 300ms crossfade (9 frames at 30fps)
  const crossfadeFrames = Math.max(1, Math.round(0.3 * fps));
  const fadeInOpacity =
    prevScene && prevScene !== scene
      ? interpolate(localFrame, [0, crossfadeFrames], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 1;

  const redAlertOpacity =
    !cprActive && statusColor === 'red' ? 0.2 + 0.3 * (0.5 + 0.5 * Math.sin(t * 6)) : 0;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        borderRadius: 28,
        border: '2px solid rgba(148, 163, 184, 0.25)',
        backgroundColor: '#0f172a',
        transform: `translate3d(${shakeX}px, ${shakeY + cprBounceY}px, 0)`,
      }}
    >
      {/* Previous scene for 300ms crossfade */}
      {prevScene && prevScene !== scene && localFrame < crossfadeFrames && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transform: `scale(${kbScale}) translate3d(${kbX}px, ${kbY}px, 0)`,
          }}
        >
          <SceneAsset scene={prevScene} sceneMedia={sceneMedia} />
        </div>
      )}

      {/* Active scene */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: fadeInOpacity,
          transform: `scale(${kbScale}) translate3d(${kbX}px, ${kbY}px, 0)`,
        }}
      >
        <SceneAsset scene={scene} sceneMedia={sceneMedia} />
      </div>

      {/* CPR 110bpm pulsing red border */}
      {cprActive && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            boxShadow: `inset 0 0 0 8px rgba(239, 68, 68, ${cprGlowOpacity}), inset 0 0 90px 28px rgba(239, 68, 68, ${
              cprGlowOpacity * 0.7
            })`,
          }}
        />
      )}

      {/* Red status vignette */}
      {redAlertOpacity > 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            boxShadow: `inset 0 0 90px 26px rgba(239, 68, 68, ${redAlertOpacity})`,
          }}
        />
      )}

      {/* Shock white flash */}
      {flashOpacity > 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            backgroundColor: '#ffffff',
            opacity: flashOpacity,
            pointerEvents: 'none',
          }}
        />
      )}
    </div>
  );
};
