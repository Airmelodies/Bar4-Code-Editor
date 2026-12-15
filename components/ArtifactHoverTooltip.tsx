/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useLayoutEffect, useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Creation } from './CreationHistory';

export function getArtifactFileType(creation: Pick<Creation, 'name' | 'originalImage'>): string {
  const src = creation.originalImage?.trim().toLowerCase() || '';
  if (src.startsWith('data:application/pdf')) return 'PDF Document';
  if (src.startsWith('data:image/png')) return 'PNG Image';
  if (src.startsWith('data:image/jpeg') || src.startsWith('data:image/jpg')) return 'JPEG Image';
  if (src.startsWith('data:image/webp')) return 'WebP Image';
  if (src.startsWith('data:image/svg+xml')) return 'SVG Image';
  if (src.startsWith('data:image/gif')) return 'GIF Image';
  if (src.startsWith('data:image/')) return 'Image';

  const lowerName = (creation.name || '').trim().toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'PDF Document';
  if (lowerName.endsWith('.png')) return 'PNG Image';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'JPEG Image';
  if (lowerName.endsWith('.webp')) return 'WebP Image';
  if (lowerName.endsWith('.svg')) return 'SVG Image';
  if (lowerName.endsWith('.gif')) return 'GIF Image';
  if (lowerName.endsWith('.json')) return 'JSON Profile';
  return 'HTML Artifact';
}

export function formatArtifactTimestamp(timestamp: Date | string | number): string {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(date.getTime())) return 'Saved';

  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  const datePart = date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' })
  });
  const timePart = date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit'
  });

  return `${datePart}, ${timePart}`;
}

interface ArtifactHoverTooltipProps {
  creation: Creation | null;
  anchorEl: HTMLElement | null;
  id?: string;
}

interface TooltipCoords {
  left: number;
  top: number;
  arrowLeft: number;
  placement: 'top' | 'bottom';
  ready: boolean;
}

const VIEWPORT_PADDING = 12;
const ANCHOR_GAP = 10;

export const ArtifactHoverTooltip: React.FC<ArtifactHoverTooltipProps> = ({
  creation,
  anchorEl,
  id
}) => {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<TooltipCoords>({
    left: 0,
    top: 0,
    arrowLeft: 20,
    placement: 'top',
    ready: false
  });

  const updatePosition = () => {
    if (!anchorEl || !tooltipRef.current) return;
    const anchorRect = anchorEl.getBoundingClientRect();
    const tipRect = tooltipRef.current.getBoundingClientRect();

    const anchorCenterX = anchorRect.left + anchorRect.width / 2;
    const maxLeft = Math.max(VIEWPORT_PADDING, window.innerWidth - tipRect.width - VIEWPORT_PADDING);
    const clampedLeft = Math.min(
      maxLeft,
      Math.max(VIEWPORT_PADDING, anchorCenterX - tipRect.width / 2)
    );

    const spaceAbove = anchorRect.top - ANCHOR_GAP;
    const placement: 'top' | 'bottom' =
      spaceAbove >= tipRect.height + 8 ? 'top' : 'bottom';

    const top =
      placement === 'top'
        ? Math.max(8, anchorRect.top - tipRect.height - ANCHOR_GAP)
        : Math.min(window.innerHeight - tipRect.height - 8, anchorRect.bottom + ANCHOR_GAP);

    const arrowLeft = Math.min(
      Math.max(14, anchorCenterX - clampedLeft),
      Math.max(14, tipRect.width - 14)
    );

    setCoords({
      left: Math.round(clampedLeft),
      top: Math.round(top),
      arrowLeft: Math.round(arrowLeft),
      placement,
      ready: true
    });
  };

  useLayoutEffect(() => {
    if (!creation || !anchorEl) {
      setCoords(prev => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    updatePosition();
  }, [creation, anchorEl]);

  useEffect(() => {
    if (!creation || !anchorEl) return;
    const handleResize = () => updatePosition();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [creation, anchorEl]);

  if (!creation || !anchorEl || typeof document === 'undefined') {
    return null;
  }

  const fileType = getArtifactFileType(creation);
  const savedAt = formatArtifactTimestamp(creation.timestamp);

  return createPortal(
    <div
      ref={tooltipRef}
      id={id}
      role="tooltip"
      style={{
        left: `${coords.left}px`,
        top: `${coords.top}px`
      }}
      className={`fixed z-[110] pointer-events-none max-w-[320px] rounded-lg bg-zinc-950/95 backdrop-blur-md border border-zinc-700/80 shadow-2xl px-3 py-2 transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none ${
        coords.ready
          ? 'opacity-100 translate-y-0'
          : coords.placement === 'top'
          ? 'opacity-0 translate-y-1'
          : 'opacity-0 -translate-y-1'
      }`}
    >
      <p className="text-xs font-medium text-zinc-100 leading-snug break-words">
        {creation.name}
      </p>
      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-400">
        <span className="whitespace-nowrap">{fileType}</span>
        <span aria-hidden="true" className="text-zinc-600">
          ·
        </span>
        <span className="font-mono tabular-nums whitespace-nowrap">{savedAt}</span>
      </div>

      {/* Directional caret aligned to the hovered element */}
      <span
        aria-hidden="true"
        style={{ left: `${coords.arrowLeft}px` }}
        className={`absolute -translate-x-1/2 w-2 h-2 rotate-45 bg-zinc-950 border-zinc-700/80 ${
          coords.placement === 'top'
            ? '-bottom-[5px] border-r border-b'
            : '-top-[5px] border-l border-t'
        }`}
      />
    </div>,
    document.body
  );
};
