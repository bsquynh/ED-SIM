import React, { useState } from 'react';
import type { CaseNode, ChoiceTag, SelectedPathExport } from '@shared/types';

export interface HistoryItem {
  nodeId: string;
  nodeTitle: string;
  choiceId: string;
  choiceLabel: string;
  tag: ChoiceTag;
  points: number;
  feedback: string;
  shock?: boolean;
  next: string;
}

interface DebriefPanelProps {
  endNode: CaseNode;
  score: number;
  rescuedFromArrest: boolean;
  history: HistoryItem[];
  exportPayload: SelectedPathExport;
  onPlayAgain: () => void;
}

function tagLabel(tag: ChoiceTag): string {
  if (tag === 'optimal') return 'Tối ưu';
  if (tag === 'suboptimal') return 'Chậm trễ';
  return 'Nguy hiểm';
}

export const DebriefPanel: React.FC<DebriefPanelProps> = ({
  endNode,
  score,
  rescuedFromArrest,
  history,
  exportPayload,
  onPlayAgain,
}) => {
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2800);
  };

  const handleDownloadJson = () => {
    const text = JSON.stringify(exportPayload, null, 2);
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'selected_path.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Đã tải xuống selected_path.json (sẵn sàng cho TTS & Remotion)!');
  };

  const handleCopyJson = async () => {
    const text = JSON.stringify(exportPayload, null, 2);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showToast('Đã sao chép JSON nhánh đi vào bộ nhớ tạm!');
  };

  return (
    <div>
      <div
        className={`rounded-xl p-4 mb-4 border ${
          endNode.success
            ? 'bg-emerald-950/50 border-emerald-500/50'
            : 'bg-red-950/60 border-red-500/55'
        }`}
      >
        <div
          className={`text-xs font-bold uppercase tracking-wider mb-1 ${
            endNode.success ? 'text-emerald-300' : 'text-red-300'
          }`}
        >
          {endNode.success ? 'CỨU SỐNG BỆNH NHÂN' : 'KẾT THÚC KHÔNG THÀNH CÔNG'}
        </div>
        <h2 className="text-xl font-extrabold text-white mb-1">{endNode.title}</h2>
        <p className="text-sm text-slate-200 leading-relaxed">{endNode.summary}</p>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-4 text-center">
        <div className="rounded-xl bg-slate-800/70 border border-slate-700 p-2.5">
          <div className="text-[11px] text-slate-400">Tổng điểm</div>
          <div className="font-mono-tech text-xl font-bold text-emerald-300">{score}</div>
        </div>
        <div className="rounded-xl bg-slate-800/70 border border-slate-700 p-2.5">
          <div className="text-[11px] text-slate-400">Số bước</div>
          <div className="font-mono-tech text-xl font-bold text-cyan-300">{history.length}</div>
        </div>
        <div className="rounded-xl bg-slate-800/70 border border-slate-700 p-2.5">
          <div className="text-[11px] text-slate-400">Cứu ngưng tim</div>
          <div className="font-mono-tech text-base font-bold text-amber-300 mt-1">
            {rescuedFromArrest ? (endNode.success ? 'Có ✓' : 'Thất bại') : 'Không gặp'}
          </div>
        </div>
      </div>

      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
        Hành trình quyết định của bạn
      </h3>
      <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1 mb-4">
        {history.map((h, i) => {
          const badgeCls =
            h.tag === 'optimal'
              ? 'badge-optimal'
              : h.tag === 'suboptimal'
                ? 'badge-suboptimal'
                : 'badge-critical';
          return (
            <div
              key={`${h.nodeId}-${i}`}
              className="rounded-xl p-2.5 bg-slate-800/70 border border-slate-700/80 text-xs"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-bold text-slate-200">
                  Bước {i + 1}: {h.nodeTitle}
                </span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${badgeCls}`}>
                  {tagLabel(h.tag)}
                </span>
              </div>
              <div className="text-cyan-300 font-medium mb-0.5">
                Chọn: {h.choiceId} — {h.choiceLabel}
              </div>
              <div className="text-slate-400 leading-relaxed">{h.feedback}</div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          onClick={handleDownloadJson}
          className="flex-1 py-2.5 px-3 rounded-xl font-semibold text-xs bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 transition"
        >
          ⬇ Tải selected_path.json
        </button>
        <button
          type="button"
          onClick={handleCopyJson}
          className="py-2.5 px-3 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 transition"
        >
          📋 Copy JSON
        </button>
        <button
          type="button"
          onClick={onPlayAgain}
          className="py-2.5 px-4 rounded-xl font-bold text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition"
        >
          ↺ Thử nhánh khác
        </button>
      </div>

      {toastMsg && (
        <div className="mt-2 text-center text-xs text-emerald-300 font-medium">{toastMsg}</div>
      )}
    </div>
  );
};
