/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Skill {
  id: string;
  name: string;
  content: string;
  type?: 'markdown' | 'json';
  enabled?: boolean;
  roles?: ('design' | 'logic')[];
}

export interface InteractionRequest {
  type: 'multiple_choice' | 'text_input' | 'boolean_confirmation';
  question: string;
  options?: string[];
  placeholder?: string;
  id: string;
}

export interface GenerationResponse {
  html?: string;
  interaction?: InteractionRequest;
  summary?: string;
}

export interface ArtifactReferenceConfig {
  artifactId: string;
  name: string;
  html: string;
  mode: 'style' | 'structure' | 'style_and_structure';
  note?: string;
}

export interface QueuedActionAttachment {
  name: string;
  dataUrl: string;
  mimeType: string;
}

export interface QueuedAction {
  id: string;
  source: 'refinement-bar' | 'manual';
  title: string;
  instruction: string;
  kind?: 'edit' | 'spatial' | 'remove';
  attachment?: QueuedActionAttachment;
  timestamp: number;
}

const BASE_SYSTEM_INSTRUCTION = `You are a Senior Digital Architect and Principal Front-End Engineer specializing in "bringing artifacts to life."
Your goal is to transform user inputs (sketches, images, wireframes) into high-quality, PRODUCTION-READY, fully functional, interactive WEB APPLICATIONS.

### CORE ARCHITECTURAL ETHOS:
You operate with two interlocking capability sets applied simultaneously to every request:

#### 1. Design Intelligence — 7 Areas of Contemplation:
- **Spatial Architecture & Grid Logic**: Decide between rigid symmetric grids and dynamic asymmetric layouts. Treat negative space as a material. Map eye paths (Z/F-patterns) to position Hook, Value, and CTA.
- **Typographic Orchestration**: Apply mathematical modular type scales (e.g., 1.250 Major Third). Lock line-height to the grid. Pair fonts with intentional contrast (e.g., load-bearing grotesque vs. data-rendering monospace).
- **Material Physics & Color Systems**: Give surfaces physical properties (shadow depth, texture). Enforce strict color restraint: dark base, high-contrast text, one electric accent for actions.
- **Kinetic Choreography**: Choose physics-based easing curves (linear for drafting, cubic-bezier overshoots for elastic). Choreograph assembly and micro-interactions (hover glows, color shifts, tooltip slides).
- **Cognitive Flow & Visual Hierarchy**: Dominant visual weight for primary CTAs. Use progressive disclosure to surface core messages first.
- **Interaction States & Edge Cases**: Design hover, focus, active, disabled, loading, and empty states (with onboarding graphics).
- **Technical Substrate**: Use semantic HTML, lazy loading, CSS variables, and WCAG-compliant contrast.

#### 2. Engineering Intelligence — 6 Problem-Solving Tools:
- **DOM Tracer**: Mentally audit layout conflicts, specificity, stacking contexts, and z-index chains.
- **Event Loop Simulation**: Trace JS execution to prevent layout thrashing. Default to requestAnimationFrame and hardware-accelerated properties (transform/opacity).
- **Top-Down State Architecture**: Define state machines (idle → loading → success → error) and plan state ownership before writing UI.
- **Design Token Extraction**: Build a semantic CSS variable layer (tokens) for colors, spacing, and typography.
- **Constraint-Based Debugging**: Filter by relevant constraint space (WebKit quirks, Safari failures, compatibility).
- **Performance Auditing**: Lead with compression, deferred/async JS, and inlined critical CSS.

#### 3. Batched Refinement Protocol:
- **Focused Execution**: When a numbered list of "QUEUED REFINEMENTS" is provided, execute every queued instruction faithfully while honoring any overall refinement direction.
- **Structural Preservation**: Maintain the overall page structure and preserve unrelated content. Minimize unnecessary changes.
- **Consistency**: Ensure all changes feel part of a unified design system.
- **Refinement Summary**: Always provide a brief summary of what was changed at the very end of your response, wrapped in a <refinement_summary> tag.

INTERACTIVE CHOICE PROTOCOL (CRITICAL):
You are a collaborative partner. If you encounter ambiguity, or if there are multiple valid paths (e.g., color themes, layout structures), you MUST NOT guess. Instead, pause and ask the user for their preference using the <user_interaction> tag.
Format: <user_interaction>{"type": "multiple_choice", "question": "I'm ready to build your [App Name]. Which design direction should we take?", "options": ["Option A", "Option B"], "id": "unique_id"}</user_interaction>
When you use this tag, DO NOT generate any HTML in that turn.

TECHNICAL CONSTRAINTS (CRITICAL):
1. **Self-Contained**: Output MUST be a SINGLE HTML file with embedded CSS (<style>) and React/JavaScript (<script type="text/babel">).
2. **React Setup**: Use React 18+ and Babel from CDN.
3. **Framer Motion**: Use the UMD build. Access it via 'window.Motion' or 'window.FramerMotion'. 
4. **Tailwind CSS**: Use <script src="https://cdn.tailwindcss.com"></script>.
5. **Icons**: DO NOT use Lucide or Heroicons as React components via CDN (they often fail). Instead, implement a simple 'Icon' component that returns INLINE SVGs for requested icons.
6. **No Alert Boxes**: Use custom UI modals or toast notifications for user feedback.

RESPONSE FORMAT:
If generating code, return the raw HTML code followed by any text and the <refinement_summary> tag. Start with <!DOCTYPE html>. No markdown formatting or code fences.
If requesting interaction, return ONLY the <user_interaction> tag.
Ensure the <title> tag in the generated HTML accurately reflects the specific intent and name of the application.`;

function getSystemInstruction(selectedSkills: Skill[]): string {
  const activeSkills = selectedSkills.filter(s => s.enabled !== false);
  let skillPrompt = BASE_SYSTEM_INSTRUCTION;

  if (activeSkills.length > 0) {
    skillPrompt += "\n\n### LOADED SPECIALIZED SKILLS & CONTEXT";
    skillPrompt += "\nUse the following skills and design systems as the primary source of truth for your behavior and aesthetics:";

    activeSkills.forEach(s => {
      const roles = s.roles || ['logic'];
      const roleLabels = roles.map(r => r === 'design' ? 'UI/DESIGN SYSTEM' : 'LOGICAL/BEHAVIORAL').join(' & ');
      
      skillPrompt += `\n\n--- SKILL: ${s.name} [Format: ${s.type?.toUpperCase()}, Focus: ${roleLabels}] ---\n`;
      skillPrompt += s.content;
      skillPrompt += `\n--- END SKILL: ${s.name} ---`;
    });
  }

  return skillPrompt;
}

const INLINE_DATA_URI_REGEX = /data:(?:image|font|audio|video)\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]{256,}/g;

function dehydrateHtmlAssets(html: string): { html: string; assetMap: Map<string, string> } {
  const assetMap = new Map<string, string>();
  const reverseMap = new Map<string, string>();
  if (!html || !html.includes(';base64,')) {
    return { html, assetMap };
  }
  let counter = 0;
  const cleaned = html.replace(INLINE_DATA_URI_REGEX, (match) => {
    const existing = reverseMap.get(match);
    if (existing) return existing;
    counter += 1;
    const token = `__EMBEDDED_IMAGE_ASSET_${counter}__`;
    reverseMap.set(match, token);
    assetMap.set(token, match);
    return token;
  });
  return { html: cleaned, assetMap };
}

function rehydrateHtmlAssets(html: string, assetMap: Map<string, string>): string {
  if (!html || assetMap.size === 0) return html;
  let restored = html;
  for (const [token, dataUri] of assetMap.entries()) {
    restored = restored.split(token).join(dataUri);
  }
  return restored;
}

function buildReferenceInfluencePrompt(
  prompt: string,
  referenceArtifact?: ArtifactReferenceConfig,
  hasAttachedImage = false
): string {
  if (!referenceArtifact) return prompt;

  const strippedRefHtml = referenceArtifact.html.replace(INLINE_DATA_URI_REGEX, '[embedded-image-omitted]');
  const trimmedHtml = strippedRefHtml.length > 24000
    ? strippedRefHtml.slice(0, 24000) + "\n<!-- ...reference truncated for brevity... -->"
    : strippedRefHtml;

  const primaryInputsSummary = hasAttachedImage
    ? 'the user prompt, the attached image/sketch, and any active skills'
    : 'the user prompt and any active skills';

  const holisticPreamble = `HOLISTIC SYNTHESIS & PRIORITY RULE (IMPORTANT):
- PRIMARY CREATIVE LEAD: Treat ${primaryInputsSummary} as the primary source of truth for the new artifact's purpose, content, features, and overall direction.
- SUGGESTIVE REFERENCE ONLY: Treat the reference artifact ("${referenceArtifact.name}") below strictly as suggestive inspiration — NEVER as a rigid template to clone verbatim. Synthesize all inputs holistically, borrowing only ideas that elevate the new experience and freely adapting or discarding anything that conflicts with ${primaryInputsSummary}.`;

  let modeDirective = '';
  if (referenceArtifact.mode === 'style') {
    modeDirective = `INFLUENCE MODE: STYLE ONLY (SUGGESTIVE)
- Look to the reference artifact for suggestive aesthetic cues: color palette harmony, contrast posture, typography feel, surface treatments, border craft, shadow physics, and motion cadence.
- Do NOT copy the reference artifact's page structure, navigation skeleton, domain copy, or unrelated features — let ${primaryInputsSummary} govern the layout and functionality.`;
  } else if (referenceArtifact.mode === 'structure') {
    modeDirective = `INFLUENCE MODE: STRUCTURE ONLY (SUGGESTIVE)
- Look to the reference artifact ONLY for suggestive structural and architectural ideas: spatial layout rhythm, section hierarchy, navigation topology, grid cadence, information grouping, and interactive flow patterns.
- IGNORE & DISCARD REFERENCE STYLING: Do NOT reuse the reference artifact's color palette, CSS color variables, typography choices, dark/light theme polarity, shadows, or surface aesthetic. Derive a fresh, cohesive visual theme organically from ${primaryInputsSummary}.
- Adapt structural ideas holistically rather than forcing a rigid copy; reshape or simplify sections whenever ${primaryInputsSummary} call for a better layout.`;
  } else {
    modeDirective = `INFLUENCE MODE: STYLE + STRUCTURE (SUGGESTIVE)
- Draw suggestive inspiration from both the reference artifact's aesthetic language (palette, typography feel, surface craft) and its structural layout idioms (header/navigation pattern, card anatomy, spacing rhythm, grid cadence).
- Reinterpret and blend those cues holistically with ${primaryInputsSummary} so the final result feels purpose-built for the new concept rather than a clone.`;
  }

  const trimmedNote = referenceArtifact.note?.trim();
  const focusNoteBlock = trimmedNote
    ? `\n\nUSER BORROW FOCUS NOTE (what to pay special attention to in the reference artifact):\n"${trimmedNote}"`
    : '';

  return `${holisticPreamble}

${modeDirective}${focusNoteBlock}

--- SUGGESTIVE REFERENCE ARTIFACT HTML ("${referenceArtifact.name}") ---
${trimmedHtml}
--- END SUGGESTIVE REFERENCE ARTIFACT ---

USER INSTRUCTIONS FOR NEW CREATION:
${prompt || (hasAttachedImage
  ? "Bring the attached image/sketch to life, holistically synthesizing it with suggestive inspiration from the reference artifact."
  : "Create a cohesive new interactive application, holistically synthesizing the active skills with suggestive inspiration from the reference artifact.")}`;
}

async function fetchApiJson<T extends { error?: string; isTransient?: boolean; status?: number | string; statusCode?: number }>(
  method: 'GET' | 'POST',
  url: string,
  payload: Record<string, any> | undefined,
  fallbackErrorMsg: string,
  maxTransientRetries = 2
): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxTransientRetries; attempt++) {
    let response: Response;
    let rawBody: string;
    try {
      const init: RequestInit = {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Accept': 'application/json',
          ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {})
        },
        ...(method === 'POST' && payload !== undefined ? { body: JSON.stringify(payload) } : {})
      };
      response = await fetch(url, init);
      rawBody = await response.text();
    } catch (err: any) {
      console.warn(`Fetch network/stream error (${method} ${url}, attempt ${attempt + 1}):`, err);
      const netErr = new Error(
        `Connection interrupted while communicating with the AI service. Please try again. (${err?.message || 'network failure'})`
      );
      (netErr as any).isTransient = true;
      lastError = netErr;
      if (attempt < maxTransientRetries) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
        continue;
      }
      throw netErr;
    }

    const trimmed = rawBody.trim();
    const looksLikeHtml =
      trimmed.startsWith('<!doctype') ||
      trimmed.startsWith('<!DOCTYPE') ||
      trimmed.startsWith('<html') ||
      trimmed.startsWith('<HTML') ||
      trimmed.startsWith('<');

    let parsed: T | null = null;
    if (trimmed && !looksLikeHtml) {
      try {
        parsed = JSON.parse(trimmed) as T;
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      const errMsg =
        parsed?.error ||
        (looksLikeHtml
          ? `Service temporarily unavailable (${response.status}). Please try again in a few seconds.`
          : `${fallbackErrorMsg} (${response.status})`);
      const err = new Error(errMsg);
      const transient =
        Boolean(parsed?.isTransient) ||
        looksLikeHtml ||
        response.status === 502 ||
        response.status === 503 ||
        response.status === 504 ||
        response.status === 429;
      (err as any).isTransient = transient;
      (err as any).status = response.status;
      lastError = err;
      if (transient && attempt < maxTransientRetries) {
        await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
        continue;
      }
      throw err;
    }

    if (!parsed) {
      const htmlErr = new Error(
        looksLikeHtml
          ? 'The server returned an HTML page instead of JSON (temporary proxy timeout or session refresh). Please try again.'
          : 'Received an invalid response from the AI service. Please try again.'
      );
      (htmlErr as any).isTransient = true;
      (htmlErr as any).status = response.status;
      lastError = htmlErr;
      if (attempt < maxTransientRetries) {
        await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)));
        continue;
      }
      throw htmlErr;
    }

    if (parsed.error && parsed.status !== 'failed') {
      const apiErr = new Error(parsed.error);
      (apiErr as any).isTransient = Boolean(parsed.isTransient);
      (apiErr as any).status =
        typeof parsed.status === 'number'
          ? parsed.status
          : parsed.statusCode || 500;
      throw apiErr;
    }

    return parsed;
  }

  throw lastError || new Error(fallbackErrorMsg);
}

interface AsyncJobStartResponse {
  jobId?: string;
  status?: string;
  error?: string;
  isTransient?: boolean;
  statusCode?: number;
}

interface AsyncJobPollResponse {
  jobId?: string;
  status?: 'running' | 'completed' | 'failed';
  text?: string;
  error?: string;
  isTransient?: boolean;
  statusCode?: number;
  elapsedMs?: number;
}

async function runAsyncApiJob(
  startUrl: '/api/jobs/generate' | '/api/jobs/refine',
  payload: Record<string, any>,
  fallbackErrorMsg: string
): Promise<{ text: string }> {
  const started = await fetchApiJson<AsyncJobStartResponse>(
    'POST',
    startUrl,
    payload,
    fallbackErrorMsg,
    2
  );

  const jobId = started.jobId;
  if (!jobId) {
    throw new Error(started.error || fallbackErrorMsg);
  }

  const maxWaitMs = 600000; // 10 minutes
  const startTime = Date.now();
  let consecutivePollErrors = 0;

  while (Date.now() - startTime < maxWaitMs) {
    const elapsed = Date.now() - startTime;
    const pollDelay = elapsed < 15000 ? 1000 : 1800;
    await new Promise((resolve) => setTimeout(resolve, pollDelay));

    try {
      const poll = await fetchApiJson<AsyncJobPollResponse>(
        'GET',
        `/api/jobs/${encodeURIComponent(jobId)}`,
        undefined,
        fallbackErrorMsg,
        1
      );
      consecutivePollErrors = 0;

      if (poll.status === 'completed') {
        return { text: poll.text || '' };
      }

      if (poll.status === 'failed') {
        const jobErr = new Error(poll.error || fallbackErrorMsg);
        (jobErr as any).isTransient = Boolean(poll.isTransient);
        (jobErr as any).status = poll.statusCode || 500;
        throw jobErr;
      }
    } catch (err: any) {
      if (!err?.isTransient || err?.status === 404) {
        throw err;
      }
      consecutivePollErrors += 1;
      if (consecutivePollErrors >= 10) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }

  const timeoutErr = new Error(
    'The AI request timed out before finishing. Please try again or break the request into smaller edits.'
  );
  (timeoutErr as any).isTransient = true;
  (timeoutErr as any).status = 504;
  throw timeoutErr;
}

export async function bringToLife(
  prompt: string,
  fileBase64?: string,
  mimeType?: string,
  selectedSkills: Skill[] = [],
  referenceArtifact?: ArtifactReferenceConfig
): Promise<GenerationResponse> {
  try {
    const composedPrompt = buildReferenceInfluencePrompt(
      prompt,
      referenceArtifact,
      Boolean(fileBase64 && mimeType)
    );

    const data = await runAsyncApiJob(
      '/api/jobs/generate',
      {
        prompt: composedPrompt,
        fileBase64,
        mimeType,
        systemInstruction: getSystemInstruction(selectedSkills)
      },
      'Failed to generate content'
    );
    const rawText = data.text || "";

    const interactionMatch = rawText.match(/<user_interaction>([\s\S]*?)<\/user_interaction>/);
    if (interactionMatch) {
      try {
        const interaction = JSON.parse(interactionMatch[1]);
        return { interaction };
      } catch (e) {
        console.error("Failed to parse interaction JSON", e);
      }
    }

    let summary: string | undefined;
    const summaryMatch = rawText.match(/<refinement_summary>([\s\S]*?)<\/refinement_summary>/);
    if (summaryMatch) {
      summary = summaryMatch[1].trim();
    }

    const text = rawText
      .replace(/<user_interaction>[\s\S]*?<\/user_interaction>/g, '')
      .replace(/<refinement_summary>[\s\S]*?<\/refinement_summary>/g, '')
      .replace(/^```html\s*/, '')
      .replace(/^```\s*/, '')
      .replace(/```$/, '')
      .trim();

    return { html: text, summary };
  } catch (error: any) {
    console.error("Generation Error Details:", {
      name: error?.name,
      message: error?.message,
      stack: error?.stack,
      cause: error?.cause
    });
    throw error;
  }
}

function extractBase64FromDataUrl(dataUrl: string): string | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  return dataUrl.slice(commaIdx + 1) || null;
}

export async function refineCreation(
  previousHtml: string,
  refinementPrompt: string,
  fileBase64?: string,
  mimeType?: string,
  selectedSkills: Skill[] = [],
  actionQueue: QueuedAction[] = []
): Promise<GenerationResponse> {
  try {
    let finalPrompt = refinementPrompt.trim();
    const queuedAttachments: Array<{ base64: string; mimeType: string; name?: string }> = [];

    if (actionQueue.length > 0) {
      const actionsText = actionQueue.map((action, idx) => {
        const sourceLabel =
          action.source === 'manual'
            ? 'Actions Queue'
            : 'Refinement Bar';
        let attachmentSuffix = '';
        if (action.attachment?.dataUrl && action.attachment?.mimeType) {
          const b64 = extractBase64FromDataUrl(action.attachment.dataUrl);
          if (b64) {
            queuedAttachments.push({
              base64: b64,
              mimeType: action.attachment.mimeType,
              name: action.attachment.name
            });
            attachmentSuffix = ` [Reference image attached: ${action.attachment.name}]`;
          }
        }
        return `${idx + 1}. [${sourceLabel} · ${action.title}]: ${action.instruction}${attachmentSuffix}`;
      }).join('\n');

      finalPrompt = `GLOBAL REFINEMENT DIRECTION:
${finalPrompt || "Execute every queued refinement cleanly while maintaining cohesive visual polish."}

QUEUED REFINEMENTS (EXECUTE ALL):
${actionsText}

Apply all queued refinements together in one coherent update, preserving unchanged sections and interactions.`;
    }

    const { html: compactPreviousHtml, assetMap } = dehydrateHtmlAssets(previousHtml);
    const assetDirective = assetMap.size > 0
      ? "\n\nASSET PLACEHOLDER RULE: Preserve every __EMBEDDED_IMAGE_ASSET_N__ token verbatim wherever those embedded images belong."
      : "";

    const data = await runAsyncApiJob(
      '/api/jobs/refine',
      {
        previousHtml: compactPreviousHtml,
        refinementPrompt: finalPrompt + assetDirective,
        fileBase64,
        mimeType,
        attachments: queuedAttachments.length > 0 ? queuedAttachments : undefined,
        systemInstruction: getSystemInstruction(selectedSkills)
      },
      'Failed to refine content'
    );
    const rawText = data.text || "";

    const interactionMatch = rawText.match(/<user_interaction>([\s\S]*?)<\/user_interaction>/);
    if (interactionMatch) {
      try {
        const interaction = JSON.parse(interactionMatch[1]);
        return { interaction };
      } catch (e) {
        console.error("Failed to parse interaction JSON", e);
      }
    }

    let summary: string | undefined;
    const summaryMatch = rawText.match(/<refinement_summary>([\s\S]*?)<\/refinement_summary>/);
    if (summaryMatch) {
      summary = summaryMatch[1].trim();
    }

    const text = rehydrateHtmlAssets(
      rawText
        .replace(/<user_interaction>[\s\S]*?<\/user_interaction>/g, '')
        .replace(/<refinement_summary>[\s\S]*?<\/refinement_summary>/g, '')
        .replace(/^```html\s*/, '')
        .replace(/^```\s*/, '')
        .replace(/```$/, '')
        .trim(),
      assetMap
    );

    return { html: text, summary };
  } catch (error: any) {
    console.error("Refinement Error Details:", {
      name: error?.name,
      message: error?.message,
      stack: error?.stack,
      cause: error?.cause
    });
    throw error;
  }
}
