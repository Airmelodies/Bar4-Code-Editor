/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  ArrowDownTrayIcon,
  PlusIcon,
  ViewColumnsIcon,
  DocumentIcon,
  CodeBracketIcon,
  XMarkIcon,
  SparklesIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ArrowTopRightOnSquareIcon,
  MagnifyingGlassIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  TrashIcon,
  Bars3BottomLeftIcon,
  QueueListIcon,
  PhotoIcon
} from '@heroicons/react/24/outline';
import { Creation } from './CreationHistory';
import { QueuedAction } from '../services/gemini';
import { ArtifactHoverTooltip } from './ArtifactHoverTooltip';
import { SourceCodeEditor } from './SourceCodeEditor';
import { formatHtmlSource, countDataUris } from '../services/htmlFormatter';
import { motion, AnimatePresence } from 'motion/react';

interface LivePreviewProps {
  creation: Creation | null;
  isLoading: boolean;
  isFocused: boolean;
  onReset: () => void;
  onRefine: (prompt: string, file?: File, actions?: QueuedAction[]) => void;
  onCodeChange: (html: string) => void;
  currentIndex?: number;
  totalCount?: number;
  onCycle?: (direction: 'next' | 'prev') => void;
  actionQueue: QueuedAction[];
  onSetActionQueue: (actions: QueuedAction[]) => void;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

declare global {
  interface Window {
    pdfjsLib: any;
  }
}

const LoadingStep = ({ text, active, completed }: { text: string; active: boolean; completed: boolean }) => (
  <div className={`flex items-center space-x-3 transition-all duration-500 ${active || completed ? 'opacity-100 translate-x-0' : 'opacity-30 translate-x-4'}`}>
    <div className={`w-4 h-4 flex items-center justify-center ${completed ? 'text-green-400' : active ? 'text-blue-400' : 'text-zinc-700'}`}>
      {completed ? (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
      ) : active ? (
        <div className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-pulse"></div>
      ) : (
        <div className="w-1.5 h-1.5 bg-zinc-700 rounded-full"></div>
      )}
    </div>
    <span className={`font-mono text-xs tracking-wide ${active ? 'text-zinc-200' : completed ? 'text-zinc-400 line-through' : 'text-zinc-600'}`}>{text}</span>
  </div>
);

const PdfRenderer = ({ dataUrl }: { dataUrl: string }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let activeRenderTask: any = null;
    let isMounted = true;

    const renderPdf = async () => {
      if (!window.pdfjsLib) {
        setError("PDF library not initialized");
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const loadingTask = window.pdfjsLib.getDocument(dataUrl);
        const pdf = await loadingTask.promise;
        if (!isMounted) return;
        const page = await pdf.getPage(1);
        const canvas = canvasRef.current;
        if (!canvas || !isMounted) return;
        const context = canvas.getContext('2d');
        if (!context) return;
        const viewport = page.getViewport({ scale: 2.0 });
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        const renderContext = { canvasContext: context, viewport: viewport };
        activeRenderTask = page.render(renderContext);
        await activeRenderTask.promise;
        if (isMounted) setLoading(false);
      } catch (err: any) {
        if (err.name === 'RenderingCancelledException') return;
        console.error("Error rendering PDF:", err);
        if (isMounted) {
          setError("Could not render PDF preview.");
          setLoading(false);
        }
      }
    };

    renderPdf();
    return () => {
      isMounted = false;
      if (activeRenderTask) activeRenderTask.cancel();
    };
  }, [dataUrl]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-zinc-500 p-6 text-center">
        <DocumentIcon className="w-12 h-12 mb-3 opacity-50 text-red-400" />
        <p className="text-sm mb-2 text-red-400/80">{error}</p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex items-center justify-center">
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center z-10">
          <div className="w-6 h-6 border-2 border-blue-500/30 border-t-blue-500 rounded-full animate-spin"></div>
        </div>
      )}
      <canvas
        ref={canvasRef}
        className={`max-w-full max-h-full object-contain shadow-xl border border-zinc-800/50 rounded transition-opacity duration-500 ${loading ? 'opacity-0' : 'opacity-100'}`}
      />
    </div>
  );
};

function deriveRefinementTitle(instruction: string, fallback = 'Refinement'): string {
  const cleaned = instruction.trim().replace(/\s+/g, ' ');
  if (!cleaned) return fallback;
  const words = cleaned.split(' ').slice(0, 5).join(' ');
  return words.length < cleaned.length ? `${words}…` : words;
}

export const LivePreview: React.FC<LivePreviewProps> = ({
  creation,
  isLoading,
  isFocused,
  onReset,
  onRefine,
  onCodeChange,
  currentIndex = -1,
  totalCount = 0,
  onCycle,
  actionQueue,
  onSetActionQueue,
  onNotify
}) => {
  const [loadingStep, setLoadingStep] = useState(0);
  const [showSplitView, setShowSplitView] = useState(false);
  const [isCodeView, setIsCodeView] = useState(false);
  const [refinePrompt, setRefinePrompt] = useState('');
  const [refineFile, setRefineFile] = useState<File | null>(null);
  const [refineFilePreview, setRefineFilePreview] = useState<string | null>(null);
  const [quickQueueInput, setQuickQueueInput] = useState('');
  const [iframeUrl, setIframeUrl] = useState<string | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [searchMatchCount, setSearchMatchCount] = useState(0);
  const [currentSearchResultIndex, setCurrentSearchResultIndex] = useState(0);
  const [wordWrap, setWordWrap] = useState(true);
  const [collapseDataUris, setCollapseDataUris] = useState(true);
  const [formattedFlash, setFormattedFlash] = useState(false);
  const [isQueuePanelOpen, setIsQueuePanelOpen] = useState(false);
  const [isHeaderTitleHovered, setIsHeaderTitleHovered] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const refineFileInputRef = useRef<HTMLInputElement>(null);
  const headerTitleRef = useRef<HTMLDivElement>(null);
  const activeBlobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
    };
  }, []);

  // Sync local undo history when switching artifacts
  useEffect(() => {
    if (creation?.html) {
      setHistory([creation.html]);
      setHistoryIndex(0);
    } else {
      setHistory([]);
      setHistoryIndex(-1);
    }
  }, [creation?.id]);

  // Keep Source Image split view collapsed by default and reset code search on artifact switch
  useEffect(() => {
    setShowSplitView(false);
    setSearchQuery('');
    setCurrentSearchResultIndex(0);
  }, [creation?.id]);

  useEffect(() => {
    if (!creation?.originalImage) {
      setShowSplitView(false);
    }
  }, [creation?.originalImage]);

  // Build clean standalone Blob URL for preview iframe (no injected visual-editor scripts)
  useEffect(() => {
    if (!creation?.html) {
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
      setIframeUrl(undefined);
      return;
    }

    if (isCodeView) {
      return;
    }

    const blob = new Blob([creation.html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
    }
    activeBlobUrlRef.current = url;
    setIframeUrl(url);
  }, [creation?.html, creation?.id, isCodeView]);

  useEffect(() => {
    if (isLoading) {
      setLoadingStep(0);
      const interval = setInterval(() => {
        setLoadingStep(prev => (prev < 3 ? prev + 1 : prev));
      }, 2000);
      return () => clearInterval(interval);
    } else {
      setLoadingStep(0);
    }
  }, [isLoading]);

  const handleRefineFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setRefineFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setRefineFilePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const clearRefineFile = () => {
    setRefineFile(null);
    setRefineFilePreview(null);
    if (refineFileInputRef.current) refineFileInputRef.current.value = '';
  };

  const queueCurrentRefinement = () => {
    const trimmed = refinePrompt.trim();
    if (!trimmed && !refineFile) return;

    const instruction = trimmed || `Use the attached reference image (${refineFile?.name || 'image'}) to refine the design.`;
    const newAction: QueuedAction = {
      id: crypto.randomUUID(),
      source: 'refinement-bar',
      title: deriveRefinementTitle(trimmed, refineFile ? `Image: ${refineFile.name}` : 'Refinement'),
      instruction,
      kind: /\b(remove|delete)\b/i.test(instruction) ? 'remove' : 'edit',
      ...(refineFile && refineFilePreview
        ? {
            attachment: {
              name: refineFile.name,
              dataUrl: refineFilePreview,
              mimeType: refineFile.type || 'image/png'
            }
          }
        : {}),
      timestamp: Date.now()
    };

    onSetActionQueue([...actionQueue, newAction]);
    setRefinePrompt('');
    clearRefineFile();
    onNotify?.('Added refinement to Actions Queue', 'success');
  };

  const handleQuickAddAction = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickQueueInput.trim();
    if (!trimmed) return;

    const newAction: QueuedAction = {
      id: crypto.randomUUID(),
      source: 'manual',
      title: deriveRefinementTitle(trimmed, 'Queued Note'),
      instruction: trimmed,
      kind: /\b(remove|delete)\b/i.test(trimmed) ? 'remove' : 'edit',
      timestamp: Date.now()
    };

    onSetActionQueue([...actionQueue, newAction]);
    setQuickQueueInput('');
  };

  const removeAction = (id: string) => {
    onSetActionQueue(actionQueue.filter(a => a.id !== id));
  };

  const clearQueue = () => {
    onSetActionQueue([]);
  };

  const executeRefine = () => {
    if (!refinePrompt.trim() && !refineFile && actionQueue.length === 0) return;
    setIsQueuePanelOpen(false);
    onRefine(refinePrompt, refineFile || undefined, actionQueue);
    setRefinePrompt('');
    clearRefineFile();
  };

  const sourceStats = useMemo(() => {
    const html = creation?.html || '';
    const lineCount = html ? html.split(/\r?\n/).length : 0;
    const bytes = new Blob([html]).size;
    const sizeLabel = bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
    const dataUriCount = countDataUris(html);
    return { lineCount, sizeLabel, dataUriCount };
  }, [creation?.html]);

  const handleSearch = (query: string) => {
    setSearchQuery(query);
    setCurrentSearchResultIndex(0);
  };

  const nextMatch = () => {
    if (searchMatchCount === 0) return;
    setCurrentSearchResultIndex((prev) => (prev + 1) % searchMatchCount);
  };

  const prevMatch = () => {
    if (searchMatchCount === 0) return;
    setCurrentSearchResultIndex((prev) => (prev - 1 + searchMatchCount) % searchMatchCount);
  };

  const openSourceFind = () => {
    setShowSearch(true);
    setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 10);
  };

  const closeSourceFind = () => {
    setShowSearch(false);
    setSearchQuery('');
    setCurrentSearchResultIndex(0);
  };

  const handleFormatSource = () => {
    if (!creation?.html) return;
    const formatted = formatHtmlSource(creation.html);
    if (formatted !== creation.html) {
      handleLocalCodeChange(formatted);
      onNotify?.('Formatted HTML source', 'success');
    }
    setFormattedFlash(true);
    setTimeout(() => setFormattedFlash(false), 1800);
  };

  const handleLocalCodeChange = (newHtml: string) => {
    onCodeChange(newHtml);
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(newHtml);
    if (newHistory.length > 50) newHistory.shift();
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const prevHtml = history[historyIndex - 1];
      setHistoryIndex(historyIndex - 1);
      onCodeChange(prevHtml);
    }
  };

  const handleCopy = () => {
    if (!creation?.html) return;
    navigator.clipboard.writeText(creation.html).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleLaunch = () => {
    if (!creation) return;
    const blob = new Blob([creation.html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
  };

  const handleExportJson = () => {
    if (!creation) return;
    const dataStr = JSON.stringify(creation, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${creation.name.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_artifact.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportHtml = () => {
    if (!creation) return;
    const blob = new Blob([creation.html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${creation.name.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const hasBarInput = Boolean(refinePrompt.trim() || refineFile);
  const totalApplyCount = actionQueue.length + (hasBarInput ? 1 : 0);

  return (
    <div className={`fixed z-40 flex flex-col rounded-lg overflow-hidden border border-zinc-800 bg-[#0E0E10] shadow-2xl transition-all duration-700 cubic-bezier(0.2, 0.8, 0.2, 1) ${isFocused ? 'inset-2 md:inset-4 opacity-100 scale-100' : 'top-1/2 left-1/2 w-[90%] h-[60%] -translate-x-1/2 -translate-y-1/2 opacity-0 scale-95 pointer-events-none'}`}>
      {/* Top Preview Header */}
      <div className="bg-[#121214] px-4 py-3 flex items-center justify-between gap-4 border-b border-zinc-800 shrink-0">
        <div className="flex items-center space-x-3 shrink-0">
          <div className="flex space-x-2 group/controls">
            <button onClick={onReset} className="w-3 h-3 rounded-full bg-zinc-700 group-hover/controls:bg-red-500 hover:!bg-red-600 transition-colors flex items-center justify-center focus:outline-none" title="Close Preview" aria-label="Close Preview">
              <XMarkIcon className="w-2 h-2 text-black opacity-0 group-hover/controls:opacity-100" />
            </button>
            <div className="w-3 h-3 rounded-full bg-zinc-700 group-hover/controls:bg-yellow-500 transition-colors"></div>
            <div className="w-3 h-3 rounded-full bg-zinc-700 group-hover/controls:bg-green-500 transition-colors"></div>
          </div>
        </div>

        <div
          ref={headerTitleRef}
          tabIndex={!isLoading && creation ? 0 : undefined}
          onMouseEnter={() => { if (!isLoading && creation) setIsHeaderTitleHovered(true); }}
          onMouseLeave={() => setIsHeaderTitleHovered(false)}
          onFocus={() => { if (!isLoading && creation) setIsHeaderTitleHovered(true); }}
          onBlur={() => setIsHeaderTitleHovered(false)}
          aria-describedby={isHeaderTitleHovered && !isLoading && creation ? 'preview-artifact-tooltip' : undefined}
          className={`flex items-center space-x-2 text-zinc-400 min-w-0 rounded px-2 py-0.5 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-500/60 ${!isLoading && creation ? 'hover:text-zinc-200 cursor-default' : ''}`}
        >
          <SparklesIcon className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <span className="text-xs font-mono tracking-tight truncate max-w-[180px] sm:max-w-[280px] lg:max-w-[380px]">
            {isLoading ? 'Refining Artifact...' : creation ? creation.name : 'Preview Mode'}
          </span>
        </div>
        <ArtifactHoverTooltip
          id="preview-artifact-tooltip"
          creation={isHeaderTitleHovered && !isLoading ? creation : null}
          anchorEl={isHeaderTitleHovered && !isLoading ? headerTitleRef.current : null}
        />

        <div className="flex items-center justify-end space-x-2 shrink-0">
          {!isLoading && creation && (
            <>
              <button
                onClick={() => setIsQueuePanelOpen(!isQueuePanelOpen)}
                className={`flex items-center h-8 space-x-1.5 px-3 rounded-lg border transition-all text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                  actionQueue.length > 0
                    ? 'bg-blue-600 border-blue-500 text-white shadow-lg shadow-blue-500/20'
                    : isQueuePanelOpen
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                }`}
                title="Open Queued Refinements"
              >
                <QueueListIcon className="w-3.5 h-3.5" />
                <span>Actions</span>
                {actionQueue.length > 0 && (
                  <span className="font-mono tabular-nums text-[10px] font-bold opacity-95">
                    ({actionQueue.length})
                  </span>
                )}
              </button>

              <div className="w-px h-4 bg-zinc-800 mx-0.5 hidden sm:block"></div>

              <button
                onClick={handleLaunch}
                className="flex items-center h-8 space-x-1.5 px-2.5 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/20 rounded-lg text-[11px] font-semibold transition-all active:scale-95 whitespace-nowrap shrink-0"
                title="Launch in New Tab"
              >
                <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Launch</span>
              </button>

              <div className="flex items-center h-8 space-x-1 bg-zinc-900/50 px-0.5 rounded-lg border border-zinc-800 shrink-0">
                <button
                  onClick={() => setIsCodeView(!isCodeView)}
                  title={isCodeView ? "Show Preview" : "Edit HTML Source"}
                  className={`p-1.5 rounded-md transition-all ${isCodeView ? 'bg-blue-500/20 text-blue-400' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'}`}
                >
                  <CodeBracketIcon className="w-4 h-4" />
                </button>
                {creation.originalImage && (
                  <button
                    onClick={() => setShowSplitView(!showSplitView)}
                    title={showSplitView ? "Show App Only" : "Compare with Original"}
                    className={`p-1.5 rounded-md transition-all ${showSplitView ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'}`}
                  >
                    <ViewColumnsIcon className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="hidden md:flex items-center h-8 space-x-1 shrink-0">
                <button onClick={() => onCycle?.('prev')} disabled={currentIndex <= 0} className="p-1 text-zinc-500 hover:text-zinc-200 disabled:opacity-20 transition-colors" title="Previous Artifact">
                  <ChevronLeftIcon className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-mono tabular-nums text-zinc-500 min-w-[38px] text-center">{currentIndex + 1} / {totalCount}</span>
                <button onClick={() => onCycle?.('next')} disabled={currentIndex >= totalCount - 1} className="p-1 text-zinc-500 hover:text-zinc-200 disabled:opacity-20 transition-colors" title="Next Artifact">
                  <ChevronRightIcon className="w-4 h-4" />
                </button>
              </div>

              <div className="hidden sm:flex items-center h-8 space-x-1 shrink-0">
                <button onClick={handleExportHtml} className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-500 hover:text-zinc-300 transition-all" title="Download HTML">
                  <CodeBracketIcon className="w-4 h-4" />
                </button>
                <button onClick={handleExportJson} className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-500 hover:text-zinc-300 transition-all" title="Download JSON Profile">
                  <ArrowDownTrayIcon className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={onReset}
                title="New Artifact"
                className="flex items-center h-8 space-x-1 text-xs font-semibold bg-white text-black hover:bg-zinc-200 px-3 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <PlusIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">New</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Refinement Bar */}
      {!isLoading && creation && (
        <div className="bg-[#121214] border-b border-zinc-800 px-4 py-2 flex flex-col space-y-2 shrink-0">
          <div className="flex items-center gap-2">
            <div className="flex-1 relative">
              <input
                type="text"
                value={refinePrompt}
                onChange={(e) => setRefinePrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.shiftKey) {
                    e.preventDefault();
                    queueCurrentRefinement();
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    executeRefine();
                  }
                }}
                placeholder="Describe a refinement (Enter to apply, Shift+Enter to queue in Actions)..."
                className="w-full bg-black/40 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-blue-500/50 transition-colors"
              />
            </div>

            <button
              type="button"
              onClick={() => refineFileInputRef.current?.click()}
              className={`h-8 px-2.5 rounded-lg border transition-colors flex items-center justify-center shrink-0 ${
                refineFile
                  ? 'bg-blue-500/15 text-blue-400 border-blue-500/40'
                  : 'bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:text-zinc-200 hover:bg-zinc-800'
              }`}
              title="Attach reference image"
              aria-label="Attach reference image"
            >
              <PhotoIcon className="w-4 h-4" />
              <input
                type="file"
                ref={refineFileInputRef}
                className="hidden"
                accept="image/*"
                onChange={handleRefineFileChange}
              />
            </button>

            <button
              type="button"
              onClick={queueCurrentRefinement}
              disabled={!hasBarInput}
              title="Add this refinement to the Actions Queue without regenerating yet (Shift+Enter)"
              className={`h-8 px-3 rounded-lg border text-[11px] font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                !hasBarInput
                  ? 'bg-zinc-900/40 border-zinc-800/80 text-zinc-600 cursor-not-allowed'
                  : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-200'
              }`}
            >
              <QueueListIcon className="w-3.5 h-3.5" />
              <span>Queue</span>
            </button>

            <button
              type="button"
              onClick={executeRefine}
              disabled={totalApplyCount === 0}
              className={`h-8 px-3.5 rounded-lg text-[11px] font-semibold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                totalApplyCount === 0
                  ? 'bg-zinc-800 text-zinc-600 cursor-not-allowed'
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/20'
              }`}
            >
              <SparklesIcon className="w-3.5 h-3.5" />
              <span>
                {actionQueue.length > 0 ? `Apply All (${totalApplyCount})` : 'Apply Changes'}
              </span>
            </button>
          </div>

          {refineFilePreview && (
            <div className="flex items-center space-x-2 px-1 pb-0.5 animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="relative group/file">
                <img src={refineFilePreview} alt="Refinement reference" className="w-9 h-9 object-cover rounded border border-zinc-700" />
                <button
                  type="button"
                  onClick={clearRefineFile}
                  className="absolute -top-1.5 -right-1.5 bg-zinc-800 text-white rounded-full p-0.5 border border-zinc-700 opacity-0 group-hover/file:opacity-100 transition-opacity hover:bg-red-500"
                  aria-label="Remove attached image"
                >
                  <XMarkIcon className="w-3 h-3" />
                </button>
              </div>
              <span className="text-[11px] text-zinc-400 font-mono truncate max-w-[200px]">{refineFile?.name}</span>
            </div>
          )}
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative w-full flex-1 bg-[#09090b] flex overflow-hidden">
        {isLoading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-8 w-full">
            <div className="w-full max-w-md space-y-8">
              <div className="flex flex-col items-center">
                <div className="w-12 h-12 mb-6 text-blue-500 animate-spin-slow">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                </div>
                <h3 className="text-zinc-100 font-mono text-lg tracking-tight">Refining Artifact</h3>
                <p className="text-zinc-500 text-sm mt-2">Applying your refinement instructions...</p>
              </div>
              <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden">
                <div className="h-full bg-blue-500 animate-[loading_3s_ease-in-out_infinite] w-1/3"></div>
              </div>
              <div className="border border-zinc-800 bg-black/50 rounded-lg p-4 space-y-3 font-mono text-sm">
                <LoadingStep text="Analyzing refinement queue" active={loadingStep === 0} completed={loadingStep > 0} />
                <LoadingStep text="Updating layout & components" active={loadingStep === 1} completed={loadingStep > 1} />
                <LoadingStep text="Polishing styles & interactions" active={loadingStep === 2} completed={loadingStep > 2} />
                <LoadingStep text="Verifying final artifact" active={loadingStep === 3} completed={loadingStep > 3} />
              </div>
            </div>
          </div>
        ) : creation ? (
          <>
            {showSplitView && creation.originalImage && (
              <div className="w-full md:w-1/2 h-1/2 md:h-full border-b md:border-b-0 md:border-r border-zinc-800 bg-[#0c0c0e] relative flex flex-col shrink-0">
                <div className="absolute top-4 left-4 z-10 bg-black/80 backdrop-blur text-zinc-400 text-[10px] font-mono uppercase px-2 py-1 rounded border border-zinc-800">Input Source</div>
                <div className="w-full h-full p-6 flex items-center justify-center overflow-hidden">
                  {creation.originalImage.startsWith('data:application/pdf') ? (
                    <PdfRenderer dataUrl={creation.originalImage} />
                  ) : (
                    <img src={creation.originalImage} alt="Original Input" className="max-w-full max-h-full object-contain shadow-xl border border-zinc-800/50 rounded" />
                  )}
                </div>
              </div>
            )}

            <div className={`relative h-full bg-white transition-all duration-500 ${showSplitView && creation.originalImage ? 'w-full md:w-1/2 h-1/2 md:h-full' : 'w-full'}`}>
              {isCodeView ? (
                <div className="w-full h-full bg-[#09090b] flex flex-col">
                  <div className="bg-zinc-900/90 px-4 py-2 border-b border-zinc-800 flex items-center justify-between gap-3 overflow-x-auto scrollbar-none">
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-[11px] font-semibold text-zinc-200 tracking-wide whitespace-nowrap">HTML Source</span>
                      <span className="text-[10px] font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                        {sourceStats.lineCount.toLocaleString()} lines · {sourceStats.sizeLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {showSearch ? (
                        <div className="flex items-center bg-zinc-950/90 rounded-md px-2 py-0.5 border border-zinc-700/80 shrink-0">
                          <input
                            ref={searchInputRef}
                            type="text"
                            placeholder="Find in source..."
                            className="bg-transparent border-none outline-none text-[11px] text-zinc-100 w-28 lg:w-44 placeholder:text-zinc-600 font-mono"
                            value={searchQuery}
                            onChange={(e) => handleSearch(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (e.shiftKey) prevMatch();
                                else nextMatch();
                              }
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                closeSourceFind();
                              }
                            }}
                          />
                          {searchQuery && (
                            <span className="text-[10px] text-zinc-400 font-mono tabular-nums ml-1.5 border-l border-zinc-800 pl-1.5 min-w-[34px] text-center whitespace-nowrap">
                              {searchMatchCount > 0 ? `${currentSearchResultIndex + 1}/${searchMatchCount}` : '0/0'}
                            </span>
                          )}
                          <div className="flex items-center ml-1 border-l border-zinc-800 pl-1">
                            <button onClick={prevMatch} disabled={searchMatchCount === 0} title="Previous match (Shift+Enter)" className="p-0.5 hover:text-white text-zinc-400 disabled:opacity-30 transition-colors">
                              <ChevronUpIcon className="w-3 h-3" />
                            </button>
                            <button onClick={nextMatch} disabled={searchMatchCount === 0} title="Next match (Enter)" className="p-0.5 hover:text-white text-zinc-400 disabled:opacity-30 transition-colors">
                              <ChevronDownIcon className="w-3 h-3" />
                            </button>
                          </div>
                          <button onClick={closeSourceFind} title="Close find (Esc)" className="ml-1 p-0.5 hover:text-white text-zinc-500 transition-colors">
                            <XMarkIcon className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={openSourceFind}
                          title="Find in source (Cmd/Ctrl+F)"
                          className="px-2 py-1 rounded text-[11px] font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <MagnifyingGlassIcon className="w-3.5 h-3.5" />
                          <span>Find</span>
                        </button>
                      )}

                      <div className="h-3.5 w-px bg-zinc-800 shrink-0" />

                      <button
                        onClick={handleFormatSource}
                        title="Indent & pretty-print HTML source (safe for scripts & styles)"
                        className={`px-2 py-1 rounded text-[11px] font-medium transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 ${
                          formattedFlash
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'text-zinc-300 hover:text-white hover:bg-zinc-800/70'
                        }`}
                      >
                        <Bars3BottomLeftIcon className="w-3.5 h-3.5" />
                        <span>{formattedFlash ? 'Formatted' : 'Format'}</span>
                      </button>

                      <button
                        onClick={() => setWordWrap((w) => !w)}
                        title={wordWrap ? 'Disable word wrap' : 'Enable word wrap'}
                        className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                          wordWrap
                            ? 'bg-zinc-800/90 text-zinc-100 border-zinc-700/80'
                            : 'text-zinc-500 hover:text-zinc-200 border-transparent hover:bg-zinc-800/50'
                        }`}
                      >
                        Wrap
                      </button>

                      {sourceStats.dataUriCount > 0 && (
                        <button
                          onClick={() => setCollapseDataUris((c) => !c)}
                          title={collapseDataUris ? 'Data URIs collapsed for readability — click to expand raw base64' : 'Click to collapse long base64 data URIs'}
                          className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 font-mono tabular-nums ${
                            collapseDataUris
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              : 'text-zinc-500 hover:text-zinc-200 border-transparent hover:bg-zinc-800/50'
                          }`}
                        >
                          URIs ({sourceStats.dataUriCount})
                        </button>
                      )}

                      <div className="h-3.5 w-px bg-zinc-800 shrink-0" />

                      <button
                        onClick={handleCopy}
                        className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                          copied
                            ? 'text-emerald-400 bg-emerald-500/10'
                            : 'text-blue-400 hover:text-blue-300 hover:bg-blue-500/10'
                        }`}
                      >
                        {copied ? 'Copied!' : 'Copy'}
                      </button>

                      <button
                        onClick={handleUndo}
                        disabled={historyIndex <= 0}
                        className="px-2 py-1 rounded text-[11px] font-medium text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 disabled:opacity-25 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
                      >
                        Undo
                      </button>

                      <button
                        onClick={() => setIsCodeView(false)}
                        className="px-2 py-1 rounded text-[11px] font-medium text-zinc-400 hover:text-white hover:bg-zinc-800/70 transition-colors whitespace-nowrap shrink-0"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                  <div className="relative flex-1 overflow-hidden">
                    <SourceCodeEditor
                      value={creation.html}
                      onChange={handleLocalCodeChange}
                      wordWrap={wordWrap}
                      collapseDataUris={collapseDataUris}
                      onExpandDataUris={() => setCollapseDataUris(false)}
                      searchQuery={searchQuery}
                      activeMatchIndex={currentSearchResultIndex}
                      onSearchMatchesChange={setSearchMatchCount}
                      onRequestFind={openSourceFind}
                    />
                  </div>
                </div>
              ) : (
                <div className="relative w-full h-full">
                  <iframe
                    key={creation.id}
                    title="Live Artifact Preview"
                    src={iframeUrl}
                    className="w-full h-full border-none"
                    sandbox="allow-scripts allow-forms allow-popups allow-modals allow-same-origin"
                  />
                </div>
              )}

              {/* Actions Queue Drawer */}
              <AnimatePresence>
                {isQueuePanelOpen && (
                  <motion.div
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 20 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute top-0 right-0 bottom-0 w-80 sm:w-96 bg-zinc-950/95 backdrop-blur-xl border-l border-zinc-800 z-[60] flex flex-col shadow-2xl"
                  >
                    <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-2">
                      <div className="flex items-center space-x-2 min-w-0">
                        <QueueListIcon className="w-4 h-4 text-blue-400 shrink-0" />
                        <h3 className="text-xs font-semibold text-zinc-100 tracking-wide truncate">Actions Queue</h3>
                        {actionQueue.length > 0 && (
                          <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                            · {actionQueue.length}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsQueuePanelOpen(false)}
                        className="p-1 hover:bg-zinc-900 rounded-md transition-colors"
                        aria-label="Close Actions Queue"
                      >
                        <XMarkIcon className="w-4 h-4 text-zinc-500 hover:text-zinc-300" />
                      </button>
                    </div>

                    {/* Quick Add Refinement to Queue */}
                    <form
                      onSubmit={handleQuickAddAction}
                      className="px-3.5 py-2.5 border-b border-zinc-800/90 bg-zinc-900/40 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={quickQueueInput}
                        onChange={(e) => setQuickQueueInput(e.target.value)}
                        placeholder="Add a refinement note to queue..."
                        className="flex-1 bg-black/40 border border-zinc-800 focus:border-blue-500/50 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!quickQueueInput.trim()}
                        className="h-7 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-zinc-200 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0"
                      >
                        Add
                      </button>
                    </form>

                    {/* Queue Items List */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-none">
                      {actionQueue.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-3 opacity-60">
                          <QueueListIcon className="w-9 h-9 text-zinc-600" />
                          <p className="text-xs font-medium text-zinc-300 leading-relaxed">
                            No queued refinements yet
                          </p>
                          <p className="text-[11px] text-zinc-500 leading-relaxed max-w-[230px]">
                            Click Queue in the refinement bar or add a note above to batch multiple refinements here.
                          </p>
                        </div>
                      ) : (
                        actionQueue.map((action, idx) => {
                          const sourceLabel =
                            action.source === 'manual'
                              ? 'Manual Note'
                              : 'Refinement Bar';
                          return (
                            <motion.div
                              key={action.id}
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.15, delay: Math.min(idx * 0.03, 0.15) }}
                              className="group bg-zinc-900/60 border border-zinc-800 rounded-xl p-3 hover:border-zinc-700 transition-colors space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 font-mono tabular-nums">
                                    <span className={action.kind === 'remove' ? 'text-rose-400 font-semibold' : 'text-blue-400 font-semibold'}>
                                      {String(idx + 1).padStart(2, '0')}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-sans text-zinc-400">{sourceLabel}</span>
                                  </div>
                                  <p className="text-xs font-semibold text-zinc-200 truncate">
                                    {action.title}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeAction(action.id)}
                                  className="p-1 text-zinc-500 hover:text-red-400 opacity-70 group-hover:opacity-100 transition-all shrink-0"
                                  title="Remove from queue"
                                  aria-label={`Remove ${action.title}`}
                                >
                                  <TrashIcon className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <p className="text-xs text-zinc-400 leading-relaxed whitespace-pre-wrap break-words">
                                {action.instruction}
                              </p>

                              {action.attachment && (
                                <div className="flex items-center gap-2 pt-1">
                                  <img
                                    src={action.attachment.dataUrl}
                                    alt={action.attachment.name}
                                    className="w-8 h-8 object-cover rounded border border-zinc-700 shrink-0"
                                  />
                                  <span className="text-[10px] font-mono text-zinc-500 truncate">
                                    {action.attachment.name}
                                  </span>
                                </div>
                              )}
                            </motion.div>
                          );
                        })
                      )}
                    </div>

                    {actionQueue.length > 0 && (
                      <div className="p-4 border-t border-zinc-800 bg-zinc-900/50 space-y-3">
                        <div className="flex items-center justify-between text-[11px] text-zinc-400">
                          <span className="font-mono tabular-nums">
                            {actionQueue.length} queued {actionQueue.length === 1 ? 'refinement' : 'refinements'}
                          </span>
                          <button
                            type="button"
                            onClick={clearQueue}
                            className="text-zinc-400 hover:text-red-400 transition-colors"
                          >
                            Clear All
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={executeRefine}
                          className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg shadow-lg shadow-blue-500/20 transition-all flex items-center justify-center space-x-2"
                        >
                          <SparklesIcon className="w-3.5 h-3.5" />
                          <span>Apply Queued Refinements</span>
                        </button>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-zinc-500 space-y-4">
            <DocumentIcon className="w-12 h-12 opacity-20" />
            <p className="text-sm font-mono uppercase tracking-widest opacity-40">No Artifact Data Found</p>
          </div>
        )}
      </div>
    </div>
  );
};
