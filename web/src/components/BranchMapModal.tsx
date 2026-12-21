import React from 'react';
import type { CaseNode } from '@shared/types';

interface BranchMapModalProps {
  open: boolean;
  nodes: Record<string, CaseNode>;
  currentNodeId: string;
  visitedIds: Set<string>;
  onClose: () => void;
}

export const BranchMapModal: React.FC<BranchMapModalProps> = ({
  open,
  nodes,
  currentNodeId,
  visitedIds,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">
              Sơ đồ cấu trúc rẽ nhánh (Graph State Machine)
            </h3>
            <p className="text-xs text-slate-400">
              Các ô sáng viền xanh là nhánh bạn đã đi qua trong lượt này.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            Đóng ✕
          </button>
        </div>

        <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {Object.entries(nodes).map(([id, node]) => {
            const isCurrent = id === currentNodeId;
            const isVisited = visitedIds.has(id);
            const cardClass = isCurrent
              ? 'border-cyan-400 bg-cyan-950/35'
              : isVisited
                ? 'border-emerald-500/50 bg-emerald-950/20'
                : 'border-slate-700/70 bg-slate-800/40';

            return (
              <div key={id} className={`rounded-xl p-3 border ${cardClass}`}>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="font-mono-tech text-[11px] font-bold text-cyan-300">{id}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                    HR {node.vitals.hr}
                  </span>
                </div>
                <div className="font-semibold text-slate-100 mb-1.5 leading-snug">{node.title}</div>
                <div className="space-y-0.5 text-[11px]">
                  {node.choices ? (
                    node.choices.map((c) => (
                      <div key={c.id} className="truncate text-slate-400">
                        • <b>{c.id}</b> →{' '}
                        <span className="font-mono-tech text-slate-300">{c.next}</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-slate-400 italic">
                      {node.end ? (node.success ? 'Node kết thúc (Sống)' : 'Node kết thúc (Thất bại)') : ''}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
