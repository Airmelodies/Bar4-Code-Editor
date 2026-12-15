/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React, { useState, useEffect, useRef } from 'react';
import { 
  ClockIcon, 
  ArrowRightIcon, 
  DocumentIcon, 
  PhotoIcon, 
  TrashIcon, 
  CheckIcon,
  CodeBracketIcon,
  ArrowDownTrayIcon,
  EllipsisVerticalIcon
} from '@heroicons/react/24/outline';
import { ArtifactHoverTooltip } from './ArtifactHoverTooltip';

export interface Creation {
  id: string;
  name: string;
  html: string;
  originalImage?: string; // Base64 data URL
  timestamp: Date;
}

interface CreationHistoryProps {
  history: Creation[];
  onSelect: (creation: Creation) => void;
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onDeleteSelected: () => void;
  onSelectAll: () => void;
}

const ContextMenu = ({ x, y, onClose, onAction }: { 
  x: number, y: number, onClose: () => void, onAction: (action: string) => void 
}) => {
    useEffect(() => {
        const handleClick = () => onClose();
        window.addEventListener('click', handleClick);
        return () => window.removeEventListener('click', handleClick);
    }, [onClose]);

    return (
        <div 
            className="fixed z-[100] bg-zinc-900 border border-zinc-800 rounded-lg shadow-2xl py-1 w-44 animate-in fade-in zoom-in-95 duration-100"
            style={{ left: x, top: y }}
            onClick={(e) => e.stopPropagation()}
        >
            <button 
                onClick={() => { onAction('save'); onClose(); }}
                className="w-full text-left px-4 py-2 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white flex items-center gap-2"
            >
                <ArrowDownTrayIcon className="w-3.5 h-3.5" />
                <span>Save as HTML</span>
            </button>
            <div className="h-px bg-zinc-800 my-1 mx-1" />
            <button 
                onClick={() => { onAction('delete'); onClose(); }}
                className="w-full text-left px-4 py-2 text-xs text-red-400 hover:bg-red-900/20 hover:text-red-300 flex items-center gap-2"
            >
                <TrashIcon className="w-3.5 h-3.5" />
                <span>Close Artifact</span>
            </button>
        </div>
    );
};

export const CreationHistory: React.FC<CreationHistoryProps> = ({ 
    history, 
    onSelect, 
    selectedIds, 
    onToggleSelect, 
    onDelete, 
    onDeleteSelected, 
    onSelectAll 
}) => {
  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, id: string } | null>(null);
  const [hoveredArtifact, setHoveredArtifact] = useState<{
    creation: Creation;
    anchorEl: HTMLElement;
  } | null>(null);

  if (history.length === 0) return null;

  const handleContextMenu = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    setHoveredArtifact(null);
    setContextMenu({ x: e.clientX, y: e.clientY, id });
  };

  const downloadHtml = (creation: Creation) => {
    const blob = new Blob([creation.html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${creation.name}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAction = (action: string, id: string) => {
    const item = history.find(c => c.id === id);
    if (!item) return;

    if (action === 'save') {
        downloadHtml(item);
    } else if (action === 'delete') {
        onDelete(id);
    }
  };

  return (
    <div className="w-full animate-in fade-in slide-in-from-bottom-8 duration-700">
      
      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
          <div className="flex items-center justify-between mb-4 px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl animate-in fade-in slide-in-from-top-2 duration-300">
              <div className="flex items-center gap-4">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
                    {selectedIds.length} Artifact{selectedIds.length > 1 ? 's' : ''} Selected
                  </span>
                  <button 
                    onClick={onSelectAll}
                    className="text-[10px] font-bold uppercase tracking-widest text-blue-400 hover:text-blue-300 transition-colors"
                  >
                    {selectedIds.length === history.length ? 'Deselect All' : 'Select All'}
                  </button>
              </div>
              <button 
                onClick={onDeleteSelected}
                className="flex items-center gap-2 px-3 py-1 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 rounded-lg text-[10px] font-bold uppercase tracking-widest transition-all active:scale-95"
              >
                  <TrashIcon className="w-3 h-3" />
                  <span>Clear Selected</span>
              </button>
          </div>
      )}

      <div className="flex items-center space-x-3 mb-3 px-2">
        <ClockIcon className="w-4 h-4 text-zinc-500" />
        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-500">Archive</h2>
        <div className="h-px flex-1 bg-zinc-800"></div>
      </div>
      
      {/* Horizontal Scroll Container */}
      <div
        onScroll={() => setHoveredArtifact(null)}
        className="flex overflow-x-auto space-x-4 pb-2 px-2 scrollbar-hide"
      >
        {history.map((item) => {
          const isPdf = item.originalImage?.startsWith('data:application/pdf');
          const isSelected = selectedIds.includes(item.id);

          return (
            <div
              key={item.id}
              onContextMenu={(e) => handleContextMenu(e, item.id)}
              onMouseEnter={(e) => setHoveredArtifact({ creation: item, anchorEl: e.currentTarget })}
              onMouseLeave={() =>
                setHoveredArtifact((prev) => (prev?.creation.id === item.id ? null : prev))
              }
              onFocus={(e) => setHoveredArtifact({ creation: item, anchorEl: e.currentTarget })}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setHoveredArtifact((prev) => (prev?.creation.id === item.id ? null : prev));
                }
              }}
              aria-describedby={
                hoveredArtifact?.creation.id === item.id ? 'archive-artifact-tooltip' : undefined
              }
              className="relative flex-shrink-0 group"
            >
              {/* Selection Checkbox */}
              <button 
                onClick={(e) => { e.stopPropagation(); onToggleSelect(item.id); }}
                className={`
                    absolute top-3 right-3 z-10 w-4 h-4 rounded border transition-all duration-200 flex items-center justify-center
                    ${isSelected 
                        ? 'bg-blue-500 border-blue-400 opacity-100 scale-100' 
                        : 'bg-zinc-800 border-zinc-700 opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100'
                    }
                `}
              >
                {isSelected && <CheckIcon className="w-3 h-3 text-white stroke-[3]" />}
              </button>

              <button
                onClick={() => {
                  setHoveredArtifact(null);
                  onSelect(item);
                }}
                className={`
                    flex flex-col text-left w-44 h-28 border rounded-lg transition-all duration-200 overflow-hidden relative
                    ${isSelected 
                        ? 'bg-zinc-800 border-blue-500/50 ring-1 ring-blue-500/20' 
                        : 'bg-zinc-900/50 hover:bg-zinc-800 border-zinc-800 hover:border-zinc-600'
                    }
                `}
              >
                <div className="p-4 flex flex-col h-full">
                  <div className="flex items-start justify-between mb-2">
                    <div className="p-1.5 bg-zinc-800 rounded group-hover:bg-zinc-700 transition-colors border border-zinc-700/50">
                        {isPdf ? (
                            <DocumentIcon className="w-4 h-4 text-zinc-400" />
                        ) : item.originalImage ? (
                            <PhotoIcon className="w-4 h-4 text-zinc-400" />
                        ) : (
                            <DocumentIcon className="w-4 h-4 text-zinc-400" />
                        )}
                    </div>
                    <div className="flex flex-col items-end">
                        <span className="text-[10px] font-mono text-zinc-600 group-hover:text-zinc-400">
                        {item.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <EllipsisVerticalIcon className="w-3 h-3 text-zinc-700 group-hover:text-zinc-500 mt-1" />
                    </div>
                  </div>
                  
                  <div className="mt-auto">
                    <h3 className={`text-sm font-medium truncate ${isSelected ? 'text-white' : 'text-zinc-300 group-hover:text-white'}`}>
                      {item.name}
                    </h3>
                    <div className="flex items-center space-x-1 mt-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <span className="text-[10px] text-blue-400">Restore</span>
                      <ArrowRightIcon className="w-3 h-3 text-blue-400" />
                    </div>
                  </div>
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {contextMenu && (
          <ContextMenu 
            x={contextMenu.x} 
            y={contextMenu.y} 
            onClose={() => setContextMenu(null)} 
            onAction={(action) => handleAction(action, contextMenu.id)}
          />
      )}

      <ArtifactHoverTooltip
        id="archive-artifact-tooltip"
        creation={contextMenu ? null : hoveredArtifact?.creation ?? null}
        anchorEl={contextMenu ? null : hoveredArtifact?.anchorEl ?? null}
      />

      <style>{`
        .scrollbar-hide::-webkit-scrollbar {
            display: none;
        }
        .scrollbar-hide {
            -ms-overflow-style: none;
            scrollbar-width: none;
        }
      `}</style>
    </div>
  );
};
