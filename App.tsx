/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Hero } from './components/Hero';
import { InputArea } from './components/InputArea';
import { LivePreview } from './components/LivePreview';
import { CreationHistory, Creation } from './components/CreationHistory';
import { InteractionDialog } from './components/InteractionDialog';
import {
  bringToLife,
  refineCreation,
  Skill,
  InteractionRequest,
  QueuedAction,
  ArtifactReferenceConfig
} from './services/gemini';
import { ArrowUpTrayIcon, XMarkIcon } from '@heroicons/react/24/solid';

import { DEFAULT_EXAMPLES } from './examples';

const App: React.FC = () => {
  const [activeCreation, setActiveCreation] = useState<Creation | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [history, setHistory] = useState<Creation[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [toasts, setToasts] = useState<{id: string, message: string, type: 'success' | 'error'}[]>([]);
  const [customSkills, setCustomSkills] = useState<Skill[]>([]);
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [activeInteraction, setActiveInteraction] = useState<InteractionRequest | null>(null);
  const [pendingContext, setPendingContext] = useState<{
    prompt: string;
    file?: File;
    isRefinement: boolean;
    previousHtml?: string;
    referenceArtifact?: ArtifactReferenceConfig;
  } | null>(null);
  const [actionQueue, setActionQueue] = useState<QueuedAction[]>([]);
  const importInputRef = useRef<HTMLInputElement>(null);
  const activeCreationIdRef = useRef<string | null>(null);
  activeCreationIdRef.current = activeCreation?.id ?? null;

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const addToast = useCallback((message: string, type: 'success' | 'error' = 'success', durationMs?: number) => {
    const id = crypto.randomUUID();
    setToasts(prev => [...prev, { id, message, type }]);
    if (durationMs && durationMs > 0) {
      window.setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
      }, durationMs);
    }
  }, []);

  // Load history and skills from local storage on mount
  useEffect(() => {
    const initData = async () => {
      // 1. Load History
      const savedHistory = localStorage.getItem('gemini_app_history');
      let loadedHistory: Creation[] = [];
      if (savedHistory) {
        try {
          const parsed = JSON.parse(savedHistory);
          if (Array.isArray(parsed)) {
            loadedHistory = parsed.map((item: any) => ({
                ...item,
                timestamp: new Date(item.timestamp)
            }));
          }
        } catch (e) { console.error("Failed to load history", e); }
      }

      if (loadedHistory.length > 0) {
        setHistory(loadedHistory);
      } else {
        // Load examples if no history
        try {
           const exampleUrls = [
               'https://storage.googleapis.com/sideprojects-asronline/bringanythingtolife/vibecode-blog.json',
               'https://storage.googleapis.com/sideprojects-asronline/bringanythingtolife/cassette.json',
               'https://storage.googleapis.com/sideprojects-asronline/bringanythingtolife/chess.json'
           ];
           const examples = await Promise.all(exampleUrls.map(async (url) => {
               try {
                   const res = await fetch(url);
                   if (!res.ok) return null;
                   const data = await res.json();
                   return { ...data, timestamp: new Date(data.timestamp || Date.now()), id: data.id || crypto.randomUUID() };
               } catch (err) { return null; }
           }));
           const validExamples = examples.filter((e): e is Creation => e !== null);
           setHistory(validExamples.length > 0 ? validExamples : DEFAULT_EXAMPLES);
        } catch (e) { setHistory(DEFAULT_EXAMPLES); }
      }

      // 2. Load Skills
      const savedSkills = localStorage.getItem('gemini_custom_skills');
      if (savedSkills) {
        try {
          setCustomSkills(JSON.parse(savedSkills));
        } catch (e) { console.error("Failed to load skills", e); }
      } else {
        // Add default architectural skill
        const defaultArchitectSkill: Skill = {
          id: 'architect-blueprint',
          name: 'Architectural Blueprint',
          content: `### Senior Digital Architect Intelligence
- Spatial Architecture: Symmetric/Asymmetric grids, Z/F-pattern focus.
- Typographic Orchestration: Modular scales (1.250), high-contrast pairings.
- Material Physics: Real-world surface properties, sharp/diffused shadows.
- Kinetic Choreography: Physics-based curves, scroll-triggered assembly.
- Cognitive Flow: Progressive disclosure, frictionless navigation.
- Interaction States: Detailed hover/active/loading/empty states.
- Technical Substrate: Semantic HTML, lazy loading, accessibility.`,
          enabled: true,
          type: 'markdown',
          roles: ['design', 'logic']
        };
        setCustomSkills([defaultArchitectSkill]);
      }
    };

    initData();
  }, []);

  // Save history and skills when they change
  useEffect(() => {
    if (history.length === 0) return;

    const saveHistory = (data: Creation[]) => {
      try {
        localStorage.setItem('gemini_app_history', JSON.stringify(data));
      } catch (e) {
        if (e instanceof DOMException && (
          e.name === 'QuotaExceededError' || 
          e.name === 'NS_ERROR_DOM_QUOTA_REACHED'
        )) {
          console.warn("Storage quota exceeded, pruning oldest artifact...");
          if (data.length > 1) {
            // Remove the oldest item (last in array) and retry
            const prunedData = data.slice(0, -1);
            setHistory(prunedData);
            addToast("Storage full: Oldest archive item removed to save space.", "error");
          } else {
            addToast("Storage critically low: Unable to save history. Please clear artifacts or export your work.", "error");
          }
        } else {
          console.error("Failed to save history", e);
        }
      }
    };

    saveHistory(history);
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem('gemini_custom_skills', JSON.stringify(customSkills));
    } catch (e) {
      console.error("Failed to save skills", e);
    }
  }, [customSkills]);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  const handleSelectAll = () => {
    if (selectedIds.length === history.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(history.map(c => c.id));
    }
  };

  const handleDeleteSelected = () => {
    setHistory(prev => prev.filter(c => !selectedIds.includes(c.id)));
    setSelectedIds([]);
    addToast(`Successfully cleared ${selectedIds.length} artifacts`);
  };

  const handleDeleteCreation = (id: string) => {
    setHistory(prev => prev.filter(c => c.id !== id));
    if (activeCreation?.id === id) setActiveCreation(null);
  };

  const handleCycleCreation = (direction: 'next' | 'prev') => {
    if (!activeCreation) return;
    const currentIndex = history.findIndex(c => c.id === activeCreation.id);
    if (currentIndex === -1) return;

    let nextIndex = direction === 'next' ? currentIndex + 1 : currentIndex - 1;
    if (nextIndex >= 0 && nextIndex < history.length) {
      setActiveCreation(history[nextIndex]);
    }
  };

  const handleAddSkill = (skill: Skill) => {
    // Smart role detection based on content
    const content = skill.content.toLowerCase();
    const hasDesign = content.includes('theme') || content.includes('color') || content.includes('token') || content.includes('spacing') || content.includes('palette');
    const hasLogic = content.includes('function') || content.includes('logic') || content.includes('step') || content.includes('instruction') || content.includes('behavior');
    
    let detectedRoles: ('design' | 'logic')[] = [];
    if (hasDesign) detectedRoles.push('design');
    if (hasLogic) detectedRoles.push('logic');
    
    // Default fallback if nothing detected
    if (detectedRoles.length === 0) {
      detectedRoles = skill.type === 'json' ? ['design'] : ['logic'];
    }

    const finalRoles = skill.roles && skill.roles.length > 0 ? skill.roles : detectedRoles;

    setCustomSkills(prev => [...prev, { 
      ...skill, 
      enabled: skill.enabled ?? true, 
      roles: finalRoles 
    }]);
  };

  const handleUpdateSkill = (updatedSkill: Skill) => {
    setCustomSkills(prev => prev.map(s => s.id === updatedSkill.id ? updatedSkill : s));
    addToast(`Updated skill "${updatedSkill.name}"`);
  };

  const handleToggleSkill = (skillId: string) => {
    setCustomSkills(prev => prev.map(s => 
      s.id === skillId ? { ...s, enabled: !s.enabled } : s
    ));
  };

  const handleToggleSkillRole = (skillId: string, role: 'design' | 'logic') => {
    setCustomSkills(prev => prev.map(s => {
      if (s.id !== skillId) return s;
      
      const currentRoles = s.roles || [];
      const hasRole = currentRoles.includes(role);
      
      let nextRoles: ('design' | 'logic')[];
      if (hasRole) {
        // Remove if it's not the only one
        nextRoles = currentRoles.length > 1 ? currentRoles.filter(r => r !== role) : currentRoles;
      } else {
        nextRoles = [...currentRoles, role];
      }
      
      return { ...s, roles: nextRoles };
    }));
  };

  const handleUpdateSkillRole = (skillId: string, role: 'design' | 'logic') => {
    handleToggleSkillRole(skillId, role);
  };

  const handleDeleteSkill = (skillId: string) => {
    setCustomSkills(prev => prev.filter(s => s.id !== skillId));
  };

  const handleClearSkills = () => {
    setCustomSkills([]);
    setSelectedSkills([]);
    addToast("Successfully cleared all custom skills");
  };

  // Helper to convert file to base64
  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const base64 = reader.result.split(',')[1];
          resolve(base64);
        } else { reject(new Error('Failed to convert file to base64')); }
      };
      reader.onerror = (error) => reject(error);
    });
  };

  // Helper to extract a descriptive name from generated HTML
  const extractNameFromHtml = (html: string, fallback: string): string => {
    try {
      // 1. Try to find <title> tag content
      const titleMatch = html.match(/<title>(.*?)<\/title>/i);
      if (titleMatch && titleMatch[1].trim()) {
        const title = titleMatch[1].trim();
        // Skip generic titles
        if (!['Document', 'Untitled', 'App', 'New Artifact'].includes(title)) {
          return title;
        }
      }

      // 2. Try to find first <h1> tag content
      const h1Match = html.match(/<h1[^>]*>(.*?)<\/h1>/i);
      if (h1Match && h1Match[1].trim()) {
        // Strip nested HTML tags from inside H1
        const cleanH1 = h1Match[1].replace(/<[^>]*>?/gm, '').trim();
        if (cleanH1 && cleanH1.length < 50) {
          return cleanH1;
        }
      }
    } catch (e) {
      console.error("Failed to extract name from HTML", e);
    }
    return fallback;
  };

  const handleGenerate = async (promptText: string, file?: File, referenceArtifact?: ArtifactReferenceConfig) => {
    setIsGenerating(true);
    if (!activeInteraction) {
      setActiveCreation(null);
    }

    try {
      let imageBase64: string | undefined;
      let mimeType: string | undefined;

      if (file) {
        imageBase64 = await fileToBase64(file);
        mimeType = file.type.toLowerCase();
      }

      const activeSkills = customSkills.filter(s => s.enabled);
      const response = await bringToLife(promptText, imageBase64, mimeType, activeSkills, referenceArtifact);
      
      if (response.interaction) {
        setActiveInteraction(response.interaction);
        setPendingContext({ prompt: promptText, file, isRefinement: false, referenceArtifact });
        return;
      }

      const html = response.html;
      if (html) {
        // Use extracted name if available, otherwise fallback to filename or default
        const defaultName = file ? file.name.split('.')[0] : 'New Artifact';
        const artifactName = extractNameFromHtml(html, defaultName);

        const newCreation: Creation = {
          id: crypto.randomUUID(),
          name: artifactName,
          html: html,
          originalImage: imageBase64 && mimeType ? `data:${mimeType};base64,${imageBase64}` : undefined,
          timestamp: new Date(),
        };
        setActiveCreation(newCreation);
        setHistory(prev => [newCreation, ...prev]);
        setActiveInteraction(null);
        setPendingContext(null);
      }
    } catch (error: any) {
      console.error("Failed to generate:", error);
      const message =
        typeof error?.message === 'string' && error.message.trim()
          ? error.message
          : "Something went wrong. Please try again.";
      addToast(message, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRefine = async (prompt: string, file?: File, actions: QueuedAction[] = []) => {
    if (!activeCreation) return;
    setIsGenerating(true);

    try {
      let imageBase64: string | undefined;
      let mimeType: string | undefined;

      if (file) {
        imageBase64 = await fileToBase64(file);
        mimeType = file.type.toLowerCase();
      }

      const activeSkills = customSkills.filter(s => s.enabled);
      const response = await refineCreation(activeCreation.html, prompt, imageBase64, mimeType, activeSkills, actions);
      
      if (response.interaction) {
        setActiveInteraction(response.interaction);
        setPendingContext({ prompt, file, isRefinement: true, previousHtml: activeCreation.html });
        return;
      }

      const html = response.html;
      if (html) {
        // Update name if the refinement changed the app's purpose significantly
        const newName = extractNameFromHtml(html, activeCreation.name);

        const updatedCreation: Creation = {
          ...activeCreation,
          name: newName,
          html: html,
          timestamp: new Date()
        };
        setActiveCreation(updatedCreation);
        setHistory(prev => [updatedCreation, ...prev.filter(c => c.id !== updatedCreation.id)]);
        setActiveInteraction(null);
        setPendingContext(null);
        setActionQueue([]); // Clear queue on success

        if (response.summary) {
          addToast(`Refined: ${response.summary}`);
        } else {
          addToast("Artifact refined successfully");
        }
      }
    } catch (error: any) {
      console.error("Failed to refine:", error);
      const message =
        typeof error?.message === 'string' && error.message.trim()
          ? error.message
          : "Something went wrong while refining.";
      addToast(message, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleInteractionResponse = (choice: string) => {
    if (!pendingContext || !activeInteraction) return;

    const followUpPrompt = `${pendingContext.prompt}\n\n[USER CHOICE FOR ${activeInteraction.question}]: ${choice}`;
    
    setActiveInteraction(null);
    if (pendingContext.isRefinement && pendingContext.previousHtml) {
      handleRefine(followUpPrompt, pendingContext.file);
    } else {
      handleGenerate(followUpPrompt, pendingContext.file, pendingContext.referenceArtifact);
    }
  };

  const handleCancelInteraction = () => {
    setActiveInteraction(null);
    setPendingContext(null);
    setIsGenerating(false);
  };

  const handleCodeChange = useCallback((newHtml: string) => {
    const targetId = activeCreationIdRef.current;
    if (!targetId) return;
    setActiveCreation(prev => (prev && prev.id === targetId ? { ...prev, html: newHtml } : prev));
    // Silent history update for code changes (don't move to top)
    setHistory(prev => prev.map(c => (c.id === targetId ? { ...c, html: newHtml } : c)));
  }, []);

  const handleReset = () => {
    setActiveCreation(null);
    setIsGenerating(false);
  };

  const handleSelectCreation = (creation: Creation) => {
    setActiveCreation(creation);
    // Reset action queue when switching creations
    setActionQueue([]);
  };

  const handleImportClick = () => {
    importInputRef.current?.click();
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    let successCount = 0;
    let failFiles: string[] = [];

    const processFile = (file: File) => {
        return new Promise<void>((resolve) => {
            const reader = new FileReader();
            reader.onload = (event) => {
                const content = event.target?.result as string;
                try {
                    if (file.name.endsWith('.html')) {
                        const imported: Creation = {
                            id: crypto.randomUUID(),
                            name: file.name.replace('.html', ''),
                            html: content,
                            timestamp: new Date()
                        };
                        setHistory(prev => [imported, ...prev]);
                        successCount++;
                    } else if (file.name.endsWith('.json')) {
                        const parsed = JSON.parse(content);
                        const items = Array.isArray(parsed) ? parsed : [parsed];
                        
                        let itemsAdded = 0;
                        setHistory(prev => {
                            let newHistory = [...prev];
                            items.forEach(item => {
                                if (item.html && item.name) {
                                    const creation: Creation = {
                                        ...item,
                                        id: item.id || crypto.randomUUID(),
                                        timestamp: new Date(item.timestamp || Date.now())
                                    };
                                    if (!newHistory.some(c => c.id === creation.id)) {
                                        newHistory = [creation, ...newHistory];
                                        itemsAdded++;
                                    }
                                }
                            });
                            successCount += itemsAdded;
                            return newHistory;
                        });
                    }
                } catch (err) {
                    failFiles.push(file.name);
                }
                resolve();
            };
            reader.readAsText(file);
        });
    };

    Promise.all(Array.from(files).map(processFile)).then(() => {
        if (successCount > 0) {
            addToast(`Successfully loaded ${successCount} artifact${successCount > 1 ? 's' : ''}`);
        }
        if (failFiles.length > 0) {
            addToast(`Failed to parse: ${failFiles.join(', ')}`, 'error');
        }
        if (importInputRef.current) importInputRef.current.value = '';
    });
  };

  const isFocused = !!activeCreation || isGenerating || !!activeInteraction;

  return (
    <div className="h-[100dvh] bg-zinc-950 bg-dot-grid text-zinc-50 selection:bg-blue-500/30 overflow-y-auto overflow-x-hidden relative flex flex-col">
      
      {/* Toast Notifications */}
      <div className="fixed top-4 right-4 z-[200] flex flex-col gap-2 pointer-events-none">
        {toasts.map(toast => (
          <div 
            key={toast.id}
            className={`
                pointer-events-auto flex items-center justify-between gap-4 px-4 py-3 rounded-lg border shadow-2xl animate-in slide-in-from-right-4 duration-300
                ${toast.type === 'success' ? 'bg-zinc-900 border-zinc-800 text-zinc-100' : 'bg-red-900/20 border-red-800 text-red-200'}
            `}
          >
            <span className="text-xs font-medium">{toast.message}</span>
            <button onClick={() => removeToast(toast.id)} className="opacity-50 hover:opacity-100 transition-opacity">
                <XMarkIcon className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Interaction Dialog */}
      <InteractionDialog 
        interaction={activeInteraction} 
        onSelect={handleInteractionResponse}
        onCancel={handleCancelInteraction}
      />

      {/* Centered Content Container */}
      <div 
        className={`
          min-h-full flex flex-col w-full max-w-7xl mx-auto px-4 sm:px-6 relative z-10 
          transition-all duration-700 cubic-bezier(0.4, 0, 0.2, 1)
          ${isFocused 
            ? 'opacity-0 scale-95 blur-sm pointer-events-none h-[100dvh] overflow-hidden' 
            : 'opacity-100 scale-100 blur-0'
          }
        `}
      >
        {/* Main Vertical Centering Wrapper */}
        <div className="flex-1 flex flex-col justify-center items-center w-full py-12 md:py-20">
          
          {/* 1. Hero Section */}
          <div className="w-full mb-8 md:mb-16">
              <Hero />
          </div>

          {/* 2. Input Section */}
          <div className="w-full flex justify-center mb-8">
              <InputArea 
                onGenerate={handleGenerate} 
                isGenerating={isGenerating} 
                disabled={isFocused}
                history={history}
                customSkills={customSkills}
                onAddSkill={handleAddSkill}
                onUpdateSkill={handleUpdateSkill}
                onToggleSkill={handleToggleSkill}
                onUpdateSkillRole={handleUpdateSkillRole}
                onDeleteSkill={handleDeleteSkill}
                onClearSkills={handleClearSkills}
              />
          </div>

        </div>
        
        {/* 3. History Section & Footer - Stays at bottom */}
        <div className="flex-shrink-0 pb-6 w-full mt-auto flex flex-col items-center gap-6">
            <div className="w-full px-2 md:px-0">
                <CreationHistory 
                    history={history} 
                    onSelect={handleSelectCreation}
                    selectedIds={selectedIds}
                    onToggleSelect={toggleSelect}
                    onDelete={handleDeleteCreation}
                    onDeleteSelected={handleDeleteSelected}
                    onSelectAll={handleSelectAll}
                />
            </div>
            
            <a 
              href="https://x.com/ammaar" 
              target="_blank" 
              rel="noopener noreferrer"
              className="text-zinc-600 hover:text-zinc-400 text-xs font-mono transition-colors pb-2"
            >
              Created by @ammaar
            </a>
        </div>
      </div>

      {/* Live Preview - Always mounted for smooth transition */}
      <LivePreview
        creation={activeCreation}
        isLoading={isGenerating}
        isFocused={isFocused}
        onReset={handleReset}
        onRefine={handleRefine}
        onCodeChange={handleCodeChange}
        currentIndex={activeCreation ? history.findIndex(c => c.id === activeCreation.id) : -1}
        totalCount={history.length}
        onCycle={handleCycleCreation}
        actionQueue={actionQueue}
        onSetActionQueue={setActionQueue}
        onNotify={(msg, type = 'success') => addToast(msg, type, 3200)}
      />

      {/* Subtle Import Button (Bottom Right) */}
      <div className="fixed bottom-4 right-4 z-50">
        <button 
            onClick={handleImportClick}
            className="flex items-center space-x-2 p-2 text-zinc-500 hover:text-zinc-300 transition-colors opacity-60 hover:opacity-100"
            title="Import Artifacts"
        >
            <span className="text-xs font-medium uppercase tracking-wider hidden sm:inline">Bulk Upload artifacts (.json, .html)</span>
            <ArrowUpTrayIcon className="w-5 h-5" />
        </button>
        <input 
            type="file" 
            ref={importInputRef} 
            onChange={handleImportFile} 
            accept=".json,.html" 
            multiple
            className="hidden" 
        />
      </div>
    </div>
  );
};

export default App;