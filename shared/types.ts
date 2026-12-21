export type EcgPattern =
  | 'chb'
  | 'chb_faster'
  | 'pacer_no_capture'
  | 'pacer_intermittent'
  | 'paced_capture'
  | 'sinus_paced'
  | 'sinus_normal'
  | 'sinus_tachy'
  | 'stemi'
  | 'svt'
  | 'hyperkalemia'
  | 'tdp'
  | 'vt'
  | 'afib_rvr'
  | 'afib_controlled'
  | 'asystole'
  | 'vf';

export type ChoiceTag = 'optimal' | 'suboptimal' | 'critical';
export type StatusColor = 'amber' | 'red' | 'cyan' | 'green';

export interface Vitals {
  hr: number;
  bp: string;
  spo2: number;
  ecg: EcgPattern;
  ecgLabel: string;
  pacer: number | null;
}

export interface Choice {
  id: string;
  label: string;
  tag: ChoiceTag;
  points: number;
  next: string;
  feedback: string;
  shock?: boolean;
}

export interface TimeoutChoice {
  label: string;
  tag: ChoiceTag;
  points: number;
  next: string;
  feedback: string;
}

export interface CaseNode {
  category?: string;
  title: string;
  scene: string;
  statusBadge: string;
  statusColor: StatusColor;
  cprActive?: boolean;
  vitals: Vitals;
  clinicalText?: string;
  prompt?: string;
  timerSec?: number;
  timeoutChoice?: TimeoutChoice;
  choices?: Choice[];
  end?: boolean;
  success?: boolean;
  summary?: string;
}

export interface CaseData {
  id: string;
  version: string;
  title: string;
  subtitle: string;
  description?: string;
  difficulty?: string;
  estimatedMinutes?: number;
  tags?: string[];
  startNode: string;
  nodes: Record<string, CaseNode>;
}

export interface CaseIndexEntry {
  id: string;
  file: string;
  title: string;
  subtitle: string;
  difficulty?: string;
  tags?: string[];
}

export interface CaseIndex {
  cases: CaseIndexEntry[];
}

export interface PathStep {
  node: string;
  choice: string;
  label: string;
  tag: ChoiceTag;
  points: number;
  shock?: boolean;
  next: string;
}

export interface SelectedPathExport {
  case_id: string;
  case_file: string;
  outcome: string;
  success: boolean;
  score: number;
  rescued_from_arrest: boolean;
  exported_at: string;
  path: PathStep[];
}

export interface AudioSegmentManifest {
  file: string;
  src: string;
  voice: string;
  text: string;
  durationSec: number;
  startSec: number;
  endSec: number;
  cues?: Array<{ text: string; startSec: number; endSec: number }>;
}

export interface StepAudioManifest {
  stepIndex: number;
  nodeId: string;
  choiceId: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  segments: {
    situation: AudioSegmentManifest;
    question: AudioSegmentManifest;
    countdown: { startSec: number; endSec: number; durationSec: number };
    feedback: AudioSegmentManifest;
  };
}

export interface AudioManifest {
  case_id: string;
  voices: {
    female_situation: string;
    male_question_feedback: string;
  };
  totalDurationSec: number;
  steps: StepAudioManifest[];
  outcome?: (AudioSegmentManifest & { nodeId: string }) | null;
}
