/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useRef, useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Plus,
  Trash2,
  Upload,
  Check,
  AlertCircle,
  Trash,
  FileCode,
  Sparkles,
  BookOpen,
  Eye,
  EyeOff,
  ClipboardPaste,
  Pencil,
  ArrowLeft,
  Braces
} from 'lucide-react';
import { Skill } from '../services/gemini';

interface SkillManagerProps {
  isOpen: boolean;
  onClose: () => void;
  skills: Skill[];
  onAddSkill: (skill: Skill) => void;
  onUpdateSkill: (skill: Skill) => void;
  onToggleSkill: (skillId: string) => void;
  onUpdateSkillRole: (skillId: string, role: 'design' | 'logic') => void;
  onDeleteSkill: (skillId: string) => void;
  onClearAll?: () => void;
}

function detectSkillFormat(content: string): 'markdown' | 'json' {
  const trimmed = content.trim();
  if (!trimmed) return 'markdown';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === 'object' && parsed !== null) {
        return 'json';
      }
    } catch {
      // Check if it looks strongly like a JSON object/array with a syntax typo
      if (/^[\[{]\s*"[^"]+"\s*:/.test(trimmed)) {
        return 'json';
      }
    }
  }
  return 'markdown';
}

function inferSkillName(content: string, type: 'markdown' | 'json'): string {
  const trimmed = content.trim();
  if (!trimmed) return type === 'json' ? 'Custom JSON Tokens' : 'Custom Skill';

  if (type === 'json') {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const candidate = parsed.name || parsed.title || parsed.themeName || parsed.id;
        if (typeof candidate === 'string' && candidate.trim()) {
          return candidate.trim().slice(0, 60);
        }
      }
    } catch {
      // Fallback below
    }
    return 'Custom JSON Tokens';
  }

  // Try YAML frontmatter name:
  const frontmatterMatch = trimmed.match(/^---\s*\n([\s\S]*?)\n---/);
  if (frontmatterMatch) {
    const nameLine = frontmatterMatch[1].match(/^name:\s*['"]?([^\n'"]+)['"]?/m);
    if (nameLine && nameLine[1].trim()) {
      return nameLine[1].trim().slice(0, 60);
    }
  }

  // Try first Markdown heading (# / ## / ###)
  const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/m);
  if (headingMatch && headingMatch[1].trim()) {
    return headingMatch[1].replace(/[*_`]/g, '').trim().slice(0, 60);
  }

  // Fallback to first clean line
  const firstLine = trimmed
    .split('\n')
    .map(l => l.trim())
    .find(l => l && !l.startsWith('---'));
  if (firstLine) {
    return firstLine.replace(/^#+\s*/, '').slice(0, 40);
  }

  return 'Custom Skill';
}

function inferDefaultRoles(content: string, type: 'markdown' | 'json'): ('design' | 'logic')[] {
  const lower = content.toLowerCase();
  const roles: ('design' | 'logic')[] = [];
  if (
    lower.includes('theme') ||
    lower.includes('color') ||
    lower.includes('token') ||
    lower.includes('spacing') ||
    lower.includes('palette') ||
    lower.includes('typography')
  ) {
    roles.push('design');
  }
  if (
    lower.includes('function') ||
    lower.includes('logic') ||
    lower.includes('step') ||
    lower.includes('instruction') ||
    lower.includes('behavior') ||
    lower.includes('rule')
  ) {
    roles.push('logic');
  }
  if (roles.length === 0) {
    return type === 'json' ? ['design'] : ['logic'];
  }
  return roles;
}

export const SkillManager: React.FC<SkillManagerProps> = ({
  isOpen,
  onClose,
  skills,
  onAddSkill,
  onUpdateSkill,
  onToggleSkill,
  onUpdateSkillRole,
  onDeleteSkill,
  onClearAll
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pasteTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [viewMode, setViewMode] = useState<'list' | 'paste' | 'edit'>('list');
  const [editingSkill, setEditingSkill] = useState<Skill | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [formatMode, setFormatMode] = useState<'auto' | 'markdown' | 'json'>('auto');
  const [draftRoles, setDraftRoles] = useState<('design' | 'logic')[]>(['logic']);
  const [rolesTouched, setRolesTouched] = useState(false);

  // Reset modal view when reopened
  useEffect(() => {
    if (!isOpen) {
      setViewMode('list');
      setEditingSkill(null);
      setDraftName('');
      setDraftContent('');
      setFormatMode('auto');
      setDraftRoles(['logic']);
      setRolesTouched(false);
    }
  }, [isOpen]);

  // Focus editor when switching to paste or edit
  useEffect(() => {
    if (isOpen && (viewMode === 'paste' || viewMode === 'edit')) {
      const t = setTimeout(() => pasteTextareaRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
  }, [isOpen, viewMode]);

  const detectedType = useMemo(() => detectSkillFormat(draftContent), [draftContent]);
  const effectiveType = formatMode === 'auto' ? detectedType : formatMode;
  const inferredName = useMemo(
    () => inferSkillName(draftContent, effectiveType),
    [draftContent, effectiveType]
  );

  // Auto-update roles while pasting unless user manually toggled roles
  useEffect(() => {
    if (viewMode === 'paste' && !rolesTouched) {
      setDraftRoles(inferDefaultRoles(draftContent, effectiveType));
    }
  }, [draftContent, effectiveType, viewMode, rolesTouched]);

  const jsonSyntaxError = useMemo(() => {
    if (effectiveType !== 'json' || !draftContent.trim()) return null;
    try {
      JSON.parse(draftContent.trim());
      return null;
    } catch (err: any) {
      return err?.message || 'Invalid JSON syntax';
    }
  }, [draftContent, effectiveType]);

  if (!isOpen) return null;

  const openPasteMode = () => {
    setEditingSkill(null);
    setDraftName('');
    setDraftContent('');
    setFormatMode('auto');
    setDraftRoles(['logic']);
    setRolesTouched(false);
    setViewMode('paste');
  };

  const openEditMode = (skill: Skill) => {
    setEditingSkill(skill);
    setDraftName(skill.name);
    setDraftContent(skill.content);
    setFormatMode(skill.type || 'auto');
    setDraftRoles(skill.roles && skill.roles.length > 0 ? skill.roles : [skill.type === 'json' ? 'design' : 'logic']);
    setRolesTouched(true);
    setViewMode('edit');
  };

  const toggleDraftRole = (role: 'design' | 'logic') => {
    setRolesTouched(true);
    setDraftRoles(prev => {
      if (prev.includes(role)) {
        return prev.length > 1 ? prev.filter(r => r !== role) : prev;
      }
      return [...prev, role];
    });
  };

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(draftContent.trim());
      setDraftContent(JSON.stringify(parsed, null, 2));
    } catch {
      // Ignore if invalid
    }
  };

  const handleSaveDraft = () => {
    const trimmed = draftContent.trim();
    if (!trimmed) return;
    if (effectiveType === 'json' && jsonSyntaxError) return;

    const finalName = draftName.trim() || inferredName;

    if (viewMode === 'edit' && editingSkill) {
      onUpdateSkill({
        ...editingSkill,
        name: finalName,
        content: draftContent,
        type: effectiveType,
        roles: draftRoles
      });
    } else {
      onAddSkill({
        id: crypto.randomUUID(),
        name: finalName,
        content: draftContent,
        type: effectiveType,
        enabled: true,
        roles: draftRoles
      });
    }

    setViewMode('list');
    setEditingSkill(null);
    setDraftName('');
    setDraftContent('');
    setFormatMode('auto');
    setRolesTouched(false);
  };

  const processFiles = (files: FileList | File[]) => {
    const fileList = Array.from(files);

    fileList.forEach(file => {
      const isMd = file.name.endsWith('.md');
      const isJson = file.name.endsWith('.json');

      if (!isMd && !isJson) {
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        const skillName = file.name
          .replace(/\.(md|json)$/, '')
          .replace(/-/g, ' ')
          .replace(/_/g, ' ');

        const fileType = isMd ? 'markdown' : 'json';
        onAddSkill({
          id: crypto.randomUUID(),
          name: skillName,
          content,
          type: fileType,
          enabled: true,
          roles: inferDefaultRoles(content, fileType)
        });
      };
      reader.readAsText(file);
    });

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) processFiles(e.target.files);
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (viewMode !== 'list') return;
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (viewMode !== 'list') return;
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files) processFiles(e.dataTransfer.files);
  };

  const lineCount = draftContent ? draftContent.split('\n').length : 0;
  const byteKb = (draftContent.length / 1024).toFixed(1);
  const canSaveDraft = Boolean(draftContent.trim()) && !(effectiveType === 'json' && jsonSyntaxError);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-300">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="bg-zinc-900 border border-zinc-800 rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh]"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-zinc-800 bg-zinc-900/50 backdrop-blur-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <FileCode className="w-5 h-5 text-blue-400 shrink-0" />
                <span>Manage Skills</span>
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Upload .md / .json files, paste text directly, or edit saved skills.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-zinc-500 hover:text-white hover:bg-zinc-800 rounded-full transition-all shrink-0"
              aria-label="Close skill manager"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Mode Toggle or Edit Breadcrumb */}
          {viewMode === 'edit' && editingSkill ? (
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Saved Skills</span>
              </button>
              <span className="text-xs text-zinc-500 truncate">
                Editing: <strong className="text-zinc-200 font-medium">{editingSkill.name}</strong>
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-950 border border-zinc-800 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 ${
                  viewMode === 'list'
                    ? 'bg-zinc-800 text-white shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <FileCode className="w-3.5 h-3.5" />
                <span className="tabular-nums">Saved Skills ({skills.length})</span>
              </button>
              <button
                type="button"
                onClick={openPasteMode}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 ${
                  viewMode === 'paste'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Paste Skill Text</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 relative custom-scrollbar">
          {isDragging && viewMode === 'list' && (
            <div className="absolute inset-0 z-20 bg-blue-600/10 border-4 border-dashed border-blue-500/50 m-4 rounded-2xl flex flex-col items-center justify-center backdrop-blur-[2px] transition-all">
              <Upload className="w-12 h-12 text-blue-400 animate-bounce mb-4" />
              <p className="text-blue-400 font-bold text-lg">Drop markdown or JSON files here</p>
            </div>
          )}

          {viewMode === 'list' ? (
            skills.length === 0 ? (
              <div className="text-center py-12 px-6 border-2 border-dashed border-zinc-800 rounded-2xl bg-zinc-950/30 space-y-4">
                <div className="w-14 h-14 bg-zinc-900 rounded-2xl flex items-center justify-center mx-auto border border-zinc-800">
                  <FileCode className="w-7 h-7 text-zinc-600" />
                </div>
                <div>
                  <p className="text-zinc-300 font-medium text-sm">No skills added yet</p>
                  <p className="text-zinc-500 text-xs mt-1">
                    Upload .md or .json files, or paste skill instructions straight from your clipboard.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={openPasteMode}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Paste Skill Text</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Files</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest tabular-nums">
                    Active Skills & Context ({skills.length})
                  </span>
                  {onClearAll && (
                    <button
                      type="button"
                      onClick={onClearAll}
                      className="text-[10px] font-bold text-red-500/70 hover:text-red-500 uppercase tracking-widest transition-colors flex items-center gap-1 whitespace-nowrap"
                    >
                      <Trash className="w-3 h-3" /> Clear
                    </button>
                  )}
                </div>
                <div className="grid gap-3">
                  {skills.map(skill => (
                    <SkillItem
                      key={skill.id}
                      skill={skill}
                      onToggle={onToggleSkill}
                      onToggleRole={onUpdateSkillRole}
                      onEdit={openEditMode}
                      onDelete={onDeleteSkill}
                    />
                  ))}
                </div>
              </div>
            )
          ) : (
            /* Paste New or Edit Existing Skill Form */
            <div className="space-y-4">
              {/* Name + Format Row */}
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <label className="sm:col-span-3 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                    Skill Name (Optional)
                  </span>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder={inferredName}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-blue-500/60 transition-colors"
                  />
                </label>

                <div className="sm:col-span-2 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                    Format
                  </span>
                  <div className="grid grid-cols-3 gap-0.5 p-1 bg-zinc-950 border border-zinc-800 rounded-xl">
                    {(
                      [
                        ['auto', 'Auto'],
                        ['markdown', 'MD'],
                        ['json', 'JSON']
                      ] as const
                    ).map(([modeVal, lbl]) => (
                      <button
                        key={modeVal}
                        type="button"
                        onClick={() => setFormatMode(modeVal)}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          formatMode === modeVal
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Roles + Detection Summary */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <RoleTag
                    role="design"
                    active={draftRoles.includes('design')}
                    onClick={() => toggleDraftRole('design')}
                    disabled={false}
                    icon={<Sparkles className="w-3 h-3" />}
                    label="UI / Design System"
                  />
                  <RoleTag
                    role="logic"
                    active={draftRoles.includes('logic')}
                    onClick={() => toggleDraftRole('logic')}
                    disabled={false}
                    icon={<BookOpen className="w-3 h-3" />}
                    label="Logic / Instructions"
                  />
                </div>

                <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-zinc-500">
                  <span>{effectiveType === 'json' ? 'JSON' : 'Markdown'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{byteKb} KB</span>
                  <span aria-hidden="true">·</span>
                  <span>{lineCount} lines</span>
                </div>
              </div>

              {/* Skill Text Editor */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Skill Content
                  </span>
                  {effectiveType === 'json' && !jsonSyntaxError && draftContent.trim() && (
                    <button
                      type="button"
                      onClick={handleFormatJson}
                      className="text-[11px] font-medium text-blue-400 hover:text-blue-300 flex items-center gap-1 whitespace-nowrap"
                    >
                      <Braces className="w-3 h-3" />
                      <span>Format JSON</span>
                    </button>
                  )}
                </div>

                <textarea
                  ref={pasteTextareaRef}
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  placeholder="Paste SKILL.md markdown, YAML frontmatter, design system guidelines, or JSON tokens..."
                  spellCheck={false}
                  className="w-full min-h-[240px] bg-zinc-950 border border-zinc-800 rounded-2xl p-3.5 font-mono text-xs leading-relaxed text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-blue-500/60 transition-colors resize-y"
                />
              </div>

              {/* Inline JSON Syntax Notice */}
              {effectiveType === 'json' && jsonSyntaxError && (
                <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span className="truncate">JSON syntax issue: {jsonSyntaxError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormatMode('markdown')}
                    className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-semibold text-zinc-200 whitespace-nowrap shrink-0"
                  >
                    Use Markdown
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-5 bg-zinc-950/50 border-t border-zinc-800 space-y-3">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept=".md,.json"
            multiple
            className="hidden"
          />

          {viewMode === 'list' ? (
            <div className="flex flex-col gap-2.5">
              {skills.length > 0 ? (
                <>
                  <motion.button
                    layout
                    type="button"
                    onClick={onClose}
                    className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3.5 rounded-2xl flex items-center justify-center gap-2 transition-all shadow-lg shadow-blue-500/20 active:scale-[0.98]"
                  >
                    <Check className="w-4 h-4" />
                    <span>Done</span>
                  </motion.button>
                  <div className="flex items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-zinc-400 hover:text-zinc-200 text-xs font-medium py-1 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Upload files (.md, .json)</span>
                    </button>
                    <span className="text-zinc-700" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={openPasteMode}
                      className="text-blue-400 hover:text-blue-300 text-xs font-medium py-1 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      <span>Paste skill text</span>
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 font-semibold py-3 rounded-2xl flex items-center justify-center gap-2 transition-all text-sm"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload Skill Files (.md, .json)</span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="px-4 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={!canSaveDraft}
                className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:bg-zinc-800 text-white font-bold py-3 rounded-2xl flex items-center justify-center gap-2 transition-all shadow-lg shadow-blue-500/20 text-sm whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                <span>{viewMode === 'edit' ? 'Save Changes' : 'Save Skill'}</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-2 text-[10px] text-zinc-600 justify-center">
            <AlertCircle className="w-3 h-3" />
            <span>Skills are stored locally in your browser</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

const SkillItem: React.FC<{
  skill: Skill;
  onToggle: (id: string) => void;
  onToggleRole: (id: string, role: 'design' | 'logic') => void;
  onEdit: (skill: Skill) => void;
  onDelete: (id: string) => void;
}> = ({ skill, onToggle, onToggleRole, onEdit, onDelete }) => {
  const currentRoles = skill.roles || [];

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className={`
        group relative p-4 rounded-2xl border transition-all duration-300
        ${skill.enabled
          ? 'bg-zinc-900/50 border-zinc-800 hover:border-zinc-700 shadow-lg shadow-black/20'
          : 'bg-zinc-900/10 border-zinc-900/50 opacity-50 grayscale'
        }
      `}
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => onEdit(skill)}
            className="flex items-start gap-3 min-w-0 text-left flex-1 group/name"
            title="Click to view or edit skill text"
          >
            <div className={`p-2 rounded-xl border shrink-0 ${skill.type === 'json' ? 'bg-purple-500/10 border-purple-500/20 text-purple-400' : 'bg-blue-500/10 border-blue-500/20 text-blue-400'}`}>
              {skill.type === 'json' ? (
                <Sparkles className="w-4 h-4" />
              ) : (
                <BookOpen className="w-4 h-4" />
              )}
            </div>
            <div className="overflow-hidden">
              <p className={`text-sm font-semibold truncate group-hover/name:text-white transition-colors ${skill.enabled ? 'text-zinc-200' : 'text-zinc-500'}`}>
                {skill.name}
              </p>
              <p className="text-[10px] text-zinc-500 font-mono tabular-nums mt-0.5 uppercase tracking-tight">
                {(skill.content.length / 1024).toFixed(1)} KB · {skill.type?.toUpperCase() || 'MARKDOWN'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onEdit(skill)}
              className="p-2 text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800 rounded-xl transition-all"
              title="View or edit skill text"
              aria-label={`View or edit ${skill.name}`}
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggle(skill.id)}
              className={`
                p-2 rounded-xl transition-all duration-200
                ${skill.enabled ? 'text-blue-500 bg-blue-500/10 hover:bg-blue-500/20' : 'text-zinc-700 bg-zinc-900 hover:bg-zinc-800 hover:text-zinc-400'}
              `}
              title={skill.enabled ? 'Active - Click to disable' : 'Disabled - Click to enable'}
            >
              {skill.enabled ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => onDelete(skill.id)}
              className="p-2 text-zinc-700 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all"
              title="Delete"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <RoleTag
            role="design"
            active={currentRoles.includes('design')}
            onClick={() => onToggleRole(skill.id, 'design')}
            disabled={!skill.enabled}
            icon={<Sparkles className="w-3 h-3" />}
            label="UI / Design System"
          />
          <RoleTag
            role="logic"
            active={currentRoles.includes('logic')}
            onClick={() => onToggleRole(skill.id, 'logic')}
            disabled={!skill.enabled}
            icon={<BookOpen className="w-3 h-3" />}
            label="Logic / Instructions"
          />
        </div>
      </div>
    </motion.div>
  );
};

const RoleTag = ({ role, active, onClick, disabled, icon, label }: any) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className={`
      flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider transition-all whitespace-nowrap shrink-0
      ${active
        ? role === 'design' ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30' : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
        : 'bg-zinc-800/50 text-zinc-600 border border-transparent hover:border-zinc-700'
      }
      ${disabled ? 'opacity-30 cursor-not-allowed' : ''}
    `}
  >
    {icon}
    {label}
  </button>
);
