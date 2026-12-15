/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { InteractionRequest } from '../services/gemini';
import { QuestionMarkCircleIcon, XMarkIcon } from '@heroicons/react/24/solid';

interface InteractionDialogProps {
  interaction: InteractionRequest | null;
  onSelect: (choice: string) => void;
  onCancel: () => void;
}

export const InteractionDialog: React.FC<InteractionDialogProps> = ({ interaction, onSelect, onCancel }) => {
  if (!interaction) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onCancel}
          className="absolute inset-0 bg-zinc-950/80 backdrop-blur-sm"
        />

        {/* Modal */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="relative w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/50">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <QuestionMarkCircleIcon className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">AI Design Inquiry</h3>
                <p className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">Awaiting User Input</p>
              </div>
            </div>
            <button 
              onClick={onCancel}
              className="p-2 text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 rounded-lg transition-all"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="p-8">
            <p className="text-lg font-medium text-zinc-200 mb-8 leading-relaxed">
              {interaction.question}
            </p>

            {interaction.type === 'multiple_choice' && interaction.options && (
              <div className="grid grid-cols-1 gap-3">
                {interaction.options.map((option, index) => (
                  <motion.button
                    key={index}
                    whileHover={{ scale: 1.01, x: 4 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onSelect(option)}
                    className="group relative flex items-center justify-between p-4 bg-zinc-800/50 hover:bg-zinc-800 border border-zinc-700/50 hover:border-blue-500/50 rounded-xl transition-all text-left"
                  >
                    <span className="text-sm font-medium text-zinc-300 group-hover:text-zinc-100">{option}</span>
                    <div className="w-5 h-5 rounded-full border-2 border-zinc-700 group-hover:border-blue-500/50 flex items-center justify-center transition-colors">
                      <div className="w-2 h-2 rounded-full bg-blue-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                  </motion.button>
                ))}
              </div>
            )}

            {interaction.type === 'boolean_confirmation' && (
              <div className="flex gap-4">
                <button
                  onClick={() => onSelect('Yes')}
                  className="flex-1 py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold transition-colors shadow-lg shadow-blue-500/10"
                >
                  Yes, proceed
                </button>
                <button
                  onClick={() => onSelect('No')}
                  className="flex-1 py-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-xl font-semibold transition-colors border border-zinc-700"
                >
                  No
                </button>
              </div>
            )}

            {interaction.type === 'text_input' && (
              <div className="space-y-4">
                <input 
                  type="text"
                  autoFocus
                  placeholder={interaction.placeholder || "Type your response..."}
                  className="w-full bg-zinc-800/50 border border-zinc-700 rounded-xl px-4 py-4 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onSelect((e.target as HTMLInputElement).value);
                    }
                  }}
                />
                <button
                  onClick={(e) => {
                    const input = e.currentTarget.previousElementSibling as HTMLInputElement;
                    onSelect(input.value);
                  }}
                  className="w-full py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold transition-colors"
                >
                  Confirm Choice
                </button>
              </div>
            )}
          </div>

          {/* Footer Decoration */}
          <div className="h-1 w-full bg-gradient-to-r from-transparent via-blue-500/20 to-transparent" />
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
