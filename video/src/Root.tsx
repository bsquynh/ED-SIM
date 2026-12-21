import React from 'react';
import { Composition } from 'remotion';
import defaultCase from '../../cases/bradycardia_chb.json';
import defaultPath from '../../cases/sample_selected_path.json';
import type { CaseData, SelectedPathExport } from '@shared/types';
import { AclsShortVideo, computeTimeline, type AclsVideoProps } from './AclsShortVideo';

const FPS = 30;

const defaultProps: AclsVideoProps = {
  caseData: defaultCase as unknown as CaseData,
  selectedPath: defaultPath as unknown as SelectedPathExport,
  audioManifest: null,
  sceneMedia: {
    bradycardia: 'assets/scenes/bradycardia.jpg',
    pacing: 'assets/scenes/pacing.jpg',
    arrest: 'assets/scenes/arrest.jpg',
    stable: 'assets/scenes/stable.jpg',
  },
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="AclsShortVideo"
      component={AclsShortVideo}
      width={1080}
      height={1920}
      fps={FPS}
      defaultProps={defaultProps}
      calculateMetadata={({ props }) => {
        const timeline = computeTimeline(
          props.caseData,
          props.selectedPath,
          props.audioManifest,
          FPS
        );
        return {
          durationInFrames: timeline.totalFrames,
          fps: FPS,
          width: 1080,
          height: 1920,
        };
      }}
    />
  );
};
