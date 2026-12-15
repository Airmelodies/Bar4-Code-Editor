/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React, { useCallback, useState, useEffect } from 'react';
import {
  ArrowUpTrayIcon,
  SparklesIcon,
  CpuChipIcon,
  CheckIcon,
  Cog6ToothIcon,
  DocumentTextIcon,
  SwatchIcon,
  Squares2X2Icon,
  RectangleGroupIcon,
  XMarkIcon
} from '@heroicons/react/24/outline';
import { Skill, ArtifactReferenceConfig } from '../services/gemini';
import { SkillManager } from './SkillManager';
import { Creation } from './CreationHistory';

interface InputAreaProps {
  onGenerate: (prompt: string, file?: File, referenceArtifact?: ArtifactReferenceConfig) => void;
  isGenerating: boolean;
  disabled?: boolean;
  history: Creation[];
  customSkills: Skill[];
  onAddSkill: (skill: Skill) => void;
  onUpdateSkill: (skill: Skill) => void;
  onToggleSkill: (skillId: string) => void;
  onUpdateSkillRole: (skillId: string, role: 'design' | 'logic') => void;
  onDeleteSkill: (skillId: string) => void;
  onClearSkills: () => void;
}

const CyclingText = () => {
    const words = [
        "a napkin sketch",
        "a chaotic whiteboard",
        "a game level design",
        "a sci-fi interface",
        "a diagram of a machine",
        "an ancient scroll"
    ];
    const [index, setIndex] = useState(0);
    const [fade, setFade] = useState(true);

    useEffect(() => {
        const interval = setInterval(() => {
            setFade(false); // fade out
            setTimeout(() => {
                setIndex(prev => (prev + 1) % words.length);
                setFade(true); // fade in
            }, 500); // Wait for fade out
        }, 3000); // Slower cycle to read longer text
        return () => clearInterval(interval);
    }, [words.length]);

    return (
        <span className={`inline-block whitespace-nowrap transition-all duration-500 transform ${fade ? 'opacity-100 translate-y-0 blur-0' : 'opacity-0 translate-y-2 blur-sm'} text-white font-medium pb-1 border-b-2 border-blue-500/50`}>
            {words[index]}
        </span>
    );
};

export const InputArea: React.FC<InputAreaProps> = ({ 
    onGenerate, 
    isGenerating, 
    disabled = false,
    history,
    customSkills,
    onAddSkill,
    onUpdateSkill,
    onToggleSkill,
    onUpdateSkillRole,
    onDeleteSkill,
    onClearSkills
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [guidance, setGuidance] = useState('');
  const [isSkillManagerOpen, setIsSkillManagerOpen] = useState(false);
  const [selectedRefId, setSelectedRefId] = useState<string>('');
  const [referenceMode, setReferenceMode] = useState<'style' | 'structure' | 'style_and_structure'>('style');
  const [referenceNote, setReferenceNote] = useState<string>('');

  const selectedRefCreation = history.find(c => c.id === selectedRefId) || null;

  const getReferenceArtifact = useCallback((): ArtifactReferenceConfig | undefined => {
    if (!selectedRefCreation) return undefined;
    const trimmedNote = referenceNote.trim();
    return {
      artifactId: selectedRefCreation.id,
      name: selectedRefCreation.name,
      html: selectedRefCreation.html,
      mode: referenceMode,
      ...(trimmedNote ? { note: trimmedNote } : {})
    };
  }, [selectedRefCreation, referenceMode, referenceNote]);

  const handleSelectReferenceId = (nextId: string) => {
    setSelectedRefId(nextId);
    if (!nextId) {
      setReferenceNote('');
    }
  };

  const toggleSkill = (skillId: string) => {
    onToggleSkill(skillId);
  };

  const handleFile = useCallback((file: File) => {
    if (file.type.startsWith('image/') || file.type === 'application/pdf') {
      onGenerate(guidance, file, getReferenceArtifact());
    } else {
      alert("Please upload an image or PDF.");
    }
  }, [onGenerate, guidance, getReferenceArtifact]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
        handleFile(e.target.files[0]);
    }
  };

  const handleDrop = useCallback((e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled || isGenerating) return;
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  }, [disabled, isGenerating, handleFile]);

  const handleDragOver = useCallback((e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    if (!disabled && !isGenerating) {
        setIsDragging(true);
    }
  }, [disabled, isGenerating]);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6">
      {/* Skills Selection */}
      <div className="animate-in fade-in slide-in-from-bottom-2 duration-500 delay-75">
        <div className="flex items-center justify-between mb-3 px-1">
          <div className="flex items-center space-x-2">
            <CpuChipIcon className="w-4 h-4 text-zinc-500" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Inject Specialized Skills</span>
          </div>
          <button 
            onClick={() => setIsSkillManagerOpen(true)}
            className="flex items-center space-x-1 px-2 py-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-zinc-300 hover:border-zinc-700 transition-all text-[10px] font-bold uppercase tracking-widest whitespace-nowrap"
          >
            <Cog6ToothIcon className="w-3 h-3" />
            <span>Manage</span>
          </button>
        </div>
        
        {customSkills.length === 0 ? (
            <div className="flex items-center space-x-3 p-4 bg-zinc-900/30 border border-dashed border-zinc-800 rounded-xl text-zinc-600">
                <DocumentTextIcon className="w-5 h-5 opacity-50" />
                <p className="text-xs">No custom skills added. Click Manage to upload .md or .json instruction files.</p>
            </div>
        ) : (
            <div className="flex flex-wrap gap-2">
                {customSkills.map(skill => {
                    const isActive = !!skill.enabled;
                    return (
                        <button
                            key={skill.id}
                            onClick={() => toggleSkill(skill.id)}
                            disabled={isGenerating || disabled}
                            className={`
                                flex items-center space-x-2 px-3 py-2 rounded-lg border transition-all duration-200
                                ${isActive 
                                    ? 'bg-blue-500/10 border-blue-500 text-blue-400' 
                                    : 'bg-zinc-900/50 border-zinc-800 text-zinc-500 hover:border-zinc-700 hover:text-zinc-400'
                                }
                            `}
                        >
                            <div className="flex items-center gap-1">
                                {skill.roles?.includes('design') && (
                                    <SparklesIcon className="w-3 h-3 text-purple-400" />
                                )}
                                {skill.roles?.includes('logic') && (
                                    <DocumentTextIcon className="w-3 h-3 text-blue-400" />
                                )}
                            </div>
                            <span className="text-xs font-medium">{skill.name}</span>
                            {isActive && <CheckIcon className="w-3 h-3 ml-1" />}
                        </button>
                    );
                })}
            </div>
        )}
      </div>

      <SkillManager 
        isOpen={isSkillManagerOpen}
        onClose={() => setIsSkillManagerOpen(false)}
        skills={customSkills}
        onAddSkill={onAddSkill}
        onUpdateSkill={onUpdateSkill}
        onToggleSkill={onToggleSkill}
        onUpdateSkillRole={onUpdateSkillRole}
        onDeleteSkill={onDeleteSkill}
        onClearAll={onClearSkills}
      />

      <div className="perspective-1000">
        <div 
          className={`relative group transition-all duration-300 ${isDragging ? 'scale-[1.01]' : ''}`}
        >
          <label
            className={`
              relative flex flex-col items-center justify-center
              h-56 sm:h-64 md:h-[18rem]
              bg-zinc-900/30 
              backdrop-blur-sm
              rounded-xl border border-dashed
              cursor-pointer overflow-hidden
              transition-all duration-300
              ${isDragging 
                ? 'border-blue-500 bg-zinc-900/50 shadow-[inset_0_0_20px_rgba(59,130,246,0.1)]' 
                : 'border-zinc-700 hover:border-zinc-500 hover:bg-zinc-900/40'
              }
              ${isGenerating ? 'pointer-events-none' : ''}
            `}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
          >
              {/* Technical Grid Background */}
              <div className="absolute inset-0 opacity-[0.03] pointer-events-none" 
                   style={{backgroundImage: 'linear-gradient(#ffffff 1px, transparent 1px), linear-gradient(90deg, #ffffff 1px, transparent 1px)', backgroundSize: '32px 32px'}}>
              </div>
              
              {/* Corner Brackets for technical feel */}
              <div className={`absolute top-4 left-4 w-4 h-4 border-l-2 border-t-2 transition-colors duration-300 ${isDragging ? 'border-blue-500' : 'border-zinc-600'}`}></div>
              <div className={`absolute top-4 right-4 w-4 h-4 border-r-2 border-t-2 transition-colors duration-300 ${isDragging ? 'border-blue-500' : 'border-zinc-600'}`}></div>
              <div className={`absolute bottom-4 left-4 w-4 h-4 border-l-2 border-b-2 transition-colors duration-300 ${isDragging ? 'border-blue-500' : 'border-zinc-600'}`}></div>
              <div className={`absolute bottom-4 right-4 w-4 h-4 border-r-2 border-b-2 transition-colors duration-300 ${isDragging ? 'border-blue-500' : 'border-zinc-600'}`}></div>
  
              <div className="relative z-10 flex flex-col items-center text-center space-y-4 md:space-y-6 p-6 md:p-8 w-full">
                  <div className={`relative w-12 h-12 md:w-16 md:h-16 rounded-2xl flex items-center justify-center transition-transform duration-500 ${isDragging ? 'scale-110' : 'group-hover:-translate-y-1'}`}>
                      <div className={`absolute inset-0 rounded-2xl bg-zinc-800 border border-zinc-700 shadow-xl flex items-center justify-center ${isGenerating ? 'animate-pulse' : ''}`}>
                          {isGenerating ? (
                              <CpuChipIcon className="w-6 h-6 md:w-8 md:h-8 text-blue-400 animate-spin-slow" />
                          ) : (
                              <ArrowUpTrayIcon className={`w-6 h-6 md:w-8 md:h-8 text-zinc-300 transition-all duration-300 ${isDragging ? '-translate-y-1 text-blue-400' : ''}`} />
                          )}
                      </div>
                  </div>
  
                  <div className="space-y-2 md:space-y-3 w-full max-w-3xl">
                      <h3 className="flex flex-col items-center justify-center text-lg sm:text-xl md:text-3xl text-zinc-100 leading-none font-bold tracking-tighter gap-2">
                          <span>Bring</span>
                          <div className="h-6 sm:h-8 md:h-10 flex items-center justify-center w-full">
                             <CyclingText />
                          </div>
                          <span>to life</span>
                      </h3>
                      <p className="text-zinc-500 text-[10px] sm:text-xs md:text-sm font-light tracking-wide uppercase">
                          <span className="hidden md:inline">Drag & Drop</span>
                          <span className="md:hidden">Tap</span> to upload
                      </p>
                  </div>
              </div>
  
              <input
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={handleFileChange}
                  disabled={isGenerating || disabled}
              />
          </label>
        </div>
      </div>

      {/* Reference Artifact Influence Selector */}
      <div className="animate-in fade-in slide-in-from-bottom-3 duration-500 delay-100 bg-zinc-900/50 backdrop-blur-md border border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <SwatchIcon className="w-4 h-4 text-blue-400 shrink-0" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">Reference Artifact (Optional)</span>
          </div>
          <span className="text-[11px] text-zinc-500">
            Suggestive inspiration blended with your prompt and image
          </span>
        </div>

        {history.length === 0 ? (
          <p className="text-xs text-zinc-600">No saved artifacts yet. Your creations will appear here as design references.</p>
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="flex-1 flex items-center gap-2 min-w-0">
              <select
                value={selectedRefId}
                onChange={(e) => handleSelectReferenceId(e.target.value)}
                disabled={isGenerating || disabled}
                aria-label="Select reference artifact"
                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-blue-500/60 transition-colors"
              >
                <option value="">None — Generate fresh from input only</option>
                {history.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              {selectedRefCreation && (
                <button
                  type="button"
                  onClick={() => handleSelectReferenceId('')}
                  disabled={isGenerating || disabled}
                  className="p-2 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700 transition-colors shrink-0"
                  title="Clear reference artifact"
                  aria-label="Clear reference artifact"
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
              )}
            </div>

            {selectedRefCreation && (
              <div className="flex items-center bg-zinc-950 border border-zinc-800 rounded-lg p-1 shrink-0 overflow-x-auto scrollbar-none">
                <button
                  type="button"
                  onClick={() => setReferenceMode('style')}
                  disabled={isGenerating || disabled}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                    referenceMode === 'style'
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <SwatchIcon className="w-3.5 h-3.5" />
                  <span>Style Only</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReferenceMode('structure')}
                  disabled={isGenerating || disabled}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                    referenceMode === 'structure'
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Squares2X2Icon className="w-3.5 h-3.5" />
                  <span>Structure Only</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReferenceMode('style_and_structure')}
                  disabled={isGenerating || disabled}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                    referenceMode === 'style_and_structure'
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <RectangleGroupIcon className="w-3.5 h-3.5" />
                  <span>Style + Structure</span>
                </button>
              </div>
            )}
          </div>
        )}

        {selectedRefCreation && (
          <div className="space-y-2.5 pt-1 border-t border-zinc-800/70">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={referenceNote}
                onChange={(e) => setReferenceNote(e.target.value)}
                disabled={isGenerating || disabled}
                aria-label="Optional note on what to borrow from the reference artifact"
                placeholder={
                  referenceMode === 'structure'
                    ? 'Optional: what to borrow (e.g. "3-column layout and sticky top navigation")'
                    : referenceMode === 'style'
                    ? 'Optional: what to borrow (e.g. "dark slate palette and hairline card elevation")'
                    : 'Optional: what to borrow (e.g. "split-pane layout and warm editorial theme")'
                }
                className="flex-1 bg-zinc-950/80 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-blue-500/60 transition-colors"
              />
              {referenceNote && (
                <button
                  type="button"
                  onClick={() => setReferenceNote('')}
                  disabled={isGenerating || disabled}
                  className="px-2 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-500 hover:text-zinc-200 text-[10px] font-mono uppercase tracking-wider transition-colors whitespace-nowrap shrink-0"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
              <span className="truncate">
                Suggestive reference: <strong className="text-zinc-200 font-medium">{selectedRefCreation.name}</strong>
              </span>
              <span className="text-zinc-500 text-[10px] text-right">
                {referenceMode === 'style'
                  ? 'Suggests palette, typography, and surface feel — prompt & image lead layout'
                  : referenceMode === 'structure'
                  ? 'Suggests layout rhythm & hierarchy only — ignores reference colors/fonts'
                  : 'Suggests visual feel & layout idioms — synthesized holistically with prompt & image'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Guidance Input Box */}
      <div className="relative group animate-in fade-in slide-in-from-bottom-4 duration-500 delay-150">
        <div className="absolute -inset-0.5 bg-gradient-to-r from-blue-500/20 to-purple-500/20 rounded-xl blur opacity-0 group-focus-within:opacity-100 transition duration-500"></div>
        <div className="relative flex flex-col bg-zinc-900/50 backdrop-blur-md border border-zinc-800 rounded-xl overflow-hidden focus-within:border-zinc-600 transition-all">
          <div className="flex items-center px-4 py-2 border-b border-zinc-800/50 bg-zinc-900/30">
            <SparklesIcon className="w-4 h-4 text-blue-400 mr-2" />
            <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">Specific Instructions (Optional)</span>
          </div>
          <textarea
            value={guidance}
            onChange={(e) => setGuidance(e.target.value)}
            placeholder="e.g. 'Make it a dark theme dashboard with interactive charts' or 'Add a login form'..."
            className="w-full bg-transparent p-4 text-sm md:text-base text-zinc-200 placeholder:text-zinc-600 focus:outline-none resize-none min-h-[100px]"
            disabled={isGenerating || disabled}
          />
          <div className="flex items-center justify-between px-4 py-2 bg-zinc-900/30 border-t border-zinc-800/50">
            <div className="flex items-center space-x-2">
              <div className={`w-1.5 h-1.5 rounded-full ${guidance ? 'bg-blue-500 animate-pulse' : 'bg-zinc-700'}`}></div>
              <span className="text-[10px] font-mono text-zinc-600 uppercase tracking-tighter">
                {guidance ? 'Guidance Active' : 'No Guidance'}
              </span>
            </div>
            
            <div className="flex items-center space-x-3">
                {guidance && (
                  <button 
                    onClick={() => setGuidance('')}
                    className="text-[10px] font-mono text-zinc-500 hover:text-zinc-300 transition-colors uppercase tracking-tighter"
                    disabled={isGenerating || disabled}
                  >
                    Clear
                  </button>
                )}
                <button
                    onClick={() => onGenerate(guidance, undefined, getReferenceArtifact())}
                    disabled={isGenerating || disabled || !guidance.trim()}
                    className={`
                        px-4 py-1.5 rounded-lg font-bold text-[10px] uppercase tracking-widest transition-all flex items-center gap-2 whitespace-nowrap
                        ${!guidance.trim() || isGenerating || disabled
                            ? 'bg-zinc-800 text-zinc-600 cursor-not-allowed'
                            : 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/20 active:scale-95'
                        }
                    `}
                >
                    {isGenerating ? (
                      <>
                        <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        Building...
                      </>
                    ) : (
                      <>
                        Build Idea
                        <SparklesIcon className="w-3 h-3" />
                      </>
                    )}
                </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
