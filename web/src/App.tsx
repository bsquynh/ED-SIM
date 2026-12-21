import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { isCprNode, isShockChoice } from '@shared/ecgEngine';
import type {
  CaseData,
  CaseIndex,
  CaseIndexEntry,
  Choice,
  SelectedPathExport,
} from '@shared/types';
import { audioEngine } from './utils/audioEngine';
import { SceneViewport } from './components/SceneViewport';
import { BranchMapModal } from './components/BranchMapModal';
import { DebriefPanel, type HistoryItem } from './components/DebriefPanel';

type LayoutPreference = 'auto' | 'horizontal' | 'vertical';

const DECISION_TIMER_SEC = 10;

export default function App() {
  const [caseList, setCaseList] = useState<CaseIndexEntry[]>([]);
  const [selectedCaseFile, setSelectedCaseFile] = useState<string>('bradycardia_chb.json');
  const [caseData, setCaseData] = useState<CaseData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [currentNodeId, setCurrentNodeId] = useState<string>('start');
  const [score, setScore] = useState<number>(0);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [rescuedFromArrest, setRescuedFromArrest] = useState<boolean>(false);

  const [nodePhase, setNodePhase] = useState<'reading' | 'deciding'>('reading');
  const [timerRemaining, setTimerRemaining] = useState<number>(DECISION_TIMER_SEC);
  const [timerPaused, setTimerPaused] = useState<boolean>(false);
  const [awaitingNext, setAwaitingNext] = useState<boolean>(false);
  const [pendingChoice, setPendingChoice] = useState<Choice | null>(null);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);
  const [mapOpen, setMapOpen] = useState<boolean>(false);
  const [shockTrigger, setShockTrigger] = useState<number>(0);

  // Responsive dual layout: Web = horizontal single frame, Phone = vertical single frame
  const [layoutPref, setLayoutPref] = useState<LayoutPreference>('auto');
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth < 900);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const activeLayout: 'horizontal' | 'vertical' =
    layoutPref === 'auto' ? (isMobileViewport ? 'vertical' : 'horizontal') : layoutPref;

  // Load cases/index.json on mount
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}cases/index.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<CaseIndex>;
      })
      .then((idx) => {
        setCaseList(idx.cases || []);
        if (idx.cases && idx.cases.length > 0) {
          setSelectedCaseFile(idx.cases[0].file);
        }
      })
      .catch(() => {
        setCaseList([
          {
            id: 'bradycardia_chb',
            file: 'bradycardia_chb.json',
            title: 'Ca lâm sàng 01',
            subtitle: 'Cấp cứu hồi sức',
          },
        ]);
      });
  }, []);

  // Load active case JSON whenever selectedCaseFile changes
  useEffect(() => {
    setLoadError(null);
    fetch(`${import.meta.env.BASE_URL}cases/${selectedCaseFile}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Không tải được ca lâm sàng (${res.status})`);
        return res.json() as Promise<CaseData>;
      })
      .then((data) => {
        setCaseData(data);
        const startId = data.startNode || 'start';
        setCurrentNodeId(startId);
        setScore(0);
        setHistory([]);
        setRescuedFromArrest(false);
        setTimerPaused(false);
        setAwaitingNext(false);
        setPendingChoice(null);
        setNodePhase('reading');
        setTimerRemaining(DECISION_TIMER_SEC);
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Lỗi tải dữ liệu ca lâm sàng');
      });
  }, [selectedCaseFile]);

  const currentNode = caseData?.nodes[currentNodeId] ?? null;

  // Sync monitor audio beep loop to current node vitals
  useEffect(() => {
    if (!currentNode) return;
    if (soundEnabled) {
      audioEngine.startMonitorLoop(currentNode.vitals);
    } else {
      audioEngine.stopMonitorLoop();
    }
    return () => {
      audioEngine.stopMonitorLoop();
    };
  }, [currentNode, soundEnabled]);

  const handleChoice = useCallback(
    (choice: Choice) => {
      if (!currentNode || awaitingNext) return;
      audioEngine.ensureContext();
      audioEngine.stopSpeech();
      setNodePhase('deciding');
      setAwaitingNext(true);
      setPendingChoice(choice);

      const shock = isShockChoice(choice);
      if (shock) {
        setShockTrigger((n) => n + 1);
      }

      setScore((prev) => prev + (choice.points || 0));
      setHistory((prev) => [
        ...prev,
        {
          nodeId: currentNodeId,
          nodeTitle: currentNode.title,
          choiceId: choice.id,
          choiceLabel: choice.label,
          tag: choice.tag,
          points: choice.points,
          feedback: choice.feedback,
          shock,
          next: choice.next,
        },
      ]);

      audioEngine.playChoiceFeedback(choice.tag, shock);
    },
    [awaitingNext, currentNode, currentNodeId]
  );

  // Phase 1: Clinical scenario reading / narration -> then start 10s countdown
  useEffect(() => {
    if (!currentNode || currentNode.end || awaitingNext || nodePhase !== 'reading') return;
    if (timerPaused) {
      audioEngine.stopSpeech();
      return;
    }
    const text = currentNode.clinicalText || currentNode.prompt || '';
    audioEngine.speakClinicalText(
      text,
      () => {
        setNodePhase('deciding');
        setTimerRemaining(DECISION_TIMER_SEC);
      },
      caseData?.id,
      currentNodeId,
      () => setAutoplayBlocked(true)
    );
    return () => {
      audioEngine.stopSpeech();
    };
  }, [caseData?.id, currentNode, currentNodeId, awaitingNext, nodePhase, timerPaused, soundEnabled]);

  // Auto-unlock audio & replay narration on first user interaction if browser blocked initial autoplay
  useEffect(() => {
    if (!autoplayBlocked || !soundEnabled) return;
    const unlock = () => {
      setAutoplayBlocked(false);
      audioEngine.ensureContext();
      if (currentNode && !currentNode.end) {
        audioEngine.startMonitorLoop(currentNode.vitals);
        if (nodePhase === 'reading') {
          const text = currentNode.clinicalText || currentNode.prompt || '';
          audioEngine.speakClinicalText(
            text,
            () => {
              setNodePhase('deciding');
              setTimerRemaining(DECISION_TIMER_SEC);
            },
            caseData?.id,
            currentNodeId
          );
        }
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [autoplayBlocked, soundEnabled, currentNode, nodePhase, caseData?.id, currentNodeId]);

  const skipReading = useCallback(() => {
    audioEngine.stopSpeech();
    setNodePhase('deciding');
    setTimerRemaining(DECISION_TIMER_SEC);
  }, []);

  // Phase 2: 10-second decision countdown (only runs after reading phase finishes)
  useEffect(() => {
    if (!currentNode || currentNode.end || timerPaused || awaitingNext || nodePhase !== 'deciding') {
      return;
    }

    const id = window.setInterval(() => {
      setTimerRemaining((prev) => {
        const nextVal = prev - 1;
        if (nextVal <= 5 && nextVal > 0) {
          audioEngine.playCountdownTick();
        }
        if (nextVal <= 0) {
          if (currentNode.timeoutChoice) {
            handleChoice({ ...currentNode.timeoutChoice, id: '⏱' });
          }
          return 0;
        }
        return nextVal;
      });
    }, 1000);

    return () => window.clearInterval(id);
  }, [currentNode, timerPaused, awaitingNext, nodePhase, handleChoice]);

  const goToNextNode = useCallback(() => {
    if (!caseData || !pendingChoice?.next) return;
    const nextId = pendingChoice.next;
    const nextNode = caseData.nodes[nextId];
    if (!nextNode) return;

    if (nextId.startsWith('rosc')) {
      setRescuedFromArrest(true);
    }

    audioEngine.stopSpeech();
    setCurrentNodeId(nextId);
    setAwaitingNext(false);
    setPendingChoice(null);
    setNodePhase('reading');
    setTimerRemaining(DECISION_TIMER_SEC);
  }, [caseData, pendingChoice]);

  // Automatically transition to next scene/node after a choice is selected
  useEffect(() => {
    if (!awaitingNext || !pendingChoice?.next) return;
    const delayMs = isShockChoice(pendingChoice) ? 1400 : 1600;
    const timer = window.setTimeout(() => {
      goToNextNode();
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [awaitingNext, pendingChoice, goToNextNode]);

  const restart = useCallback(() => {
    if (!caseData) return;
    const startId = caseData.startNode || 'start';
    audioEngine.stopSpeech();
    setCurrentNodeId(startId);
    setScore(0);
    setHistory([]);
    setRescuedFromArrest(false);
    setTimerPaused(false);
    setAwaitingNext(false);
    setPendingChoice(null);
    setNodePhase('reading');
    setTimerRemaining(DECISION_TIMER_SEC);
  }, [caseData]);

  // Keyboard shortcuts: 1-4 / A-D to pick choice, Enter/Space to skip wait, Esc to close modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (mapOpen) {
        if (e.key === 'Escape') setMapOpen(false);
        return;
      }
      if (awaitingNext) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          goToNextNode();
        }
        return;
      }
      if (!currentNode || currentNode.end || !currentNode.choices) return;
      const key = e.key.toUpperCase();
      const mapNum: Record<string, string> = { '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
      const targetId = mapNum[key] || key;
      const match = currentNode.choices.find((c) => c.id === targetId);
      if (match) handleChoice(match);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mapOpen, awaitingNext, currentNode, goToNextNode, handleChoice]);

  const visitedIds = useMemo(() => {
    const s = new Set(history.map((h) => h.nodeId));
    s.add(currentNodeId);
    return s;
  }, [history, currentNodeId]);

  const exportPayload: SelectedPathExport = useMemo(
    () => ({
      case_id: caseData?.id || 'unknown',
      case_file: `cases/${selectedCaseFile}`,
      outcome: currentNodeId,
      success: Boolean(currentNode?.success),
      score,
      rescued_from_arrest: rescuedFromArrest,
      exported_at: new Date().toISOString(),
      path: history.map((h) => ({
        node: h.nodeId,
        choice: h.choiceId,
        label: h.choiceLabel,
        tag: h.tag,
        points: h.points,
        shock: Boolean(h.shock),
        next: h.next,
      })),
    }),
    [
      caseData?.id,
      selectedCaseFile,
      currentNodeId,
      currentNode?.success,
      score,
      rescuedFromArrest,
      history,
    ]
  );

  const pickRandomCase = useCallback(() => {
    if (caseList.length <= 1) return;
    const candidates = caseList.filter((c) => c.file !== selectedCaseFile);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    if (chosen) {
      audioEngine.stopSpeech();
      setSelectedCaseFile(chosen.file);
    }
  }, [caseList, selectedCaseFile]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    audioEngine.setEnabled(next);
  };

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md rounded-2xl bg-red-950/60 border border-red-500/50 p-6 text-center">
          <h1 className="text-lg font-bold text-red-200 mb-2">Không thể tải ca lâm sàng</h1>
          <p className="text-sm text-slate-300">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!caseData || !currentNode) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-300 text-sm">
        Đang tải dữ liệu ca lâm sàng...
      </div>
    );
  }

  const cprActive = isCprNode(currentNodeId, currentNode);

  return (
    <div
      className={`${
        activeLayout === 'vertical'
          ? 'h-[100dvh] overflow-hidden'
          : 'min-h-[100dvh] justify-center'
      } flex flex-col max-w-6xl mx-auto px-2 sm:px-4 py-1.5 sm:py-3`}
    >
      {/* Compact Control Header */}
      <header className="flex flex-col gap-1.5 mb-1.5 sm:mb-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-cyan-500 flex items-center justify-center shrink-0 shadow">
              <svg
                className="w-5 h-5 text-slate-950"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 12h4l2-7 4 14 2-7h6"
                />
              </svg>
            </div>
            <button
              type="button"
              onClick={pickRandomCase}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-r from-violet-500/25 to-cyan-500/25 hover:from-violet-500/40 hover:to-cyan-500/40 border border-cyan-400/50 text-cyan-100 flex items-center gap-1.5 transition shadow"
              title="Chọn ngẫu nhiên 1 ca lâm sàng"
            >
              <span>🎲</span>
              <span>Random case</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Desktop / Mobile Frame Switcher */}
            <div className="hidden sm:flex items-center rounded-lg bg-slate-900 border border-slate-700 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setLayoutPref('horizontal')}
                className={`px-2 py-1 rounded-md transition ${
                  activeLayout === 'horizontal'
                    ? 'bg-cyan-500/25 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Giao diện Web (khung ngang)"
              >
                🖥️ Ngang
              </button>
              <button
                type="button"
                onClick={() => setLayoutPref('vertical')}
                className={`px-2 py-1 rounded-md transition ${
                  activeLayout === 'vertical'
                    ? 'bg-cyan-500/25 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Giao diện Điện thoại (khung dọc)"
              >
                📱 Dọc
              </button>
            </div>

            <button
              type="button"
              onClick={toggleSound}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                autoplayBlocked && soundEnabled
                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100 animate-pulse'
                  : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-200'
              }`}
              title="Bật/tắt âm thanh & giọng đọc"
            >
              {autoplayBlocked && soundEnabled
                ? '🔊 Chạm để bật tiếng'
                : soundEnabled
                  ? '🔊 Đang bật tiếng'
                  : '🔇 Đã tắt tiếng'}
            </button>

            <button
              type="button"
              onClick={() => setTimerPaused((p) => !p)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 transition"
            >
              {timerPaused ? '▶' : '⏸'}
            </button>

            <button
              type="button"
              onClick={() => setMapOpen(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 transition"
            >
              🗺 Sơ đồ
            </button>

            <button
              type="button"
              onClick={restart}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 transition"
            >
              ↺
            </button>
          </div>
        </div>

        {/* Blind Case Selector Buttons: Case 1, Case 2, ... */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {caseList.map((c, idx) => {
            const isActive = c.file === selectedCaseFile;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  audioEngine.stopSpeech();
                  setSelectedCaseFile(c.file);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition border ${
                  isActive
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200 shadow-sm'
                    : 'bg-slate-900/80 hover:bg-slate-800 border-slate-700/80 text-slate-400 hover:text-slate-100'
                }`}
              >
                Case {idx + 1}
              </button>
            );
          })}
        </div>
      </header>

      {/* Single Unified Clinical Frame (Horizontal on Web, Vertical 1-screen on Phone) */}
      <main
        className={`w-full flex justify-center ${
          activeLayout === 'vertical' ? 'flex-1 min-h-0 overflow-hidden' : ''
        }`}
      >
        <SceneViewport
          layout={activeLayout}
          scene={currentNode.scene || 'bradycardia'}
          statusColor={currentNode.statusColor}
          clinicalText={currentNode.clinicalText || currentNode.prompt || ''}
          vitals={currentNode.vitals}
          nodePhase={nodePhase}
          timerRemaining={timerRemaining}
          isEndNode={Boolean(currentNode.end)}
          cprActive={cprActive}
          shockTrigger={shockTrigger}
          choices={currentNode.choices || []}
          awaitingNext={awaitingNext}
          pendingChoice={pendingChoice}
          onSelectChoice={handleChoice}
          onSkipReading={skipReading}
          onSkipWait={goToNextNode}
          debriefOverlay={
            currentNode.end ? (
              <DebriefPanel
                endNode={currentNode}
                score={score}
                rescuedFromArrest={rescuedFromArrest}
                history={history}
                exportPayload={exportPayload}
                onPlayAgain={restart}
              />
            ) : null
          }
        />
      </main>

      <BranchMapModal
        open={mapOpen}
        nodes={caseData.nodes}
        currentNodeId={currentNodeId}
        visitedIds={visitedIds}
        onClose={() => setMapOpen(false)}
      />
    </div>
  );
}
