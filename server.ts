import express from "express";
import path from "path";
import dns from "dns";
import crypto from "crypto";
import cors from "cors";
import dotenv from "dotenv";

dotenv.config();
dns.setDefaultResultOrder("ipv4first");

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });
  
  // Request logging
  app.use((req, res, next) => {
    const size = req.headers['content-length'] ? (parseInt(req.headers['content-length'] as string) / 1024 / 1024).toFixed(2) + 'MB' : 'unknown';
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} - Size: ${size}`);
    next();
  });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn("[WARNING] GEMINI_API_KEY is not defined in environment variables.");
  } else {
    console.log("[INFO] GEMINI_API_KEY is configured.");
  }
  let genAIInstance: any = null;
  let thinkingLevelEnum: any = null;
  let genAIPromise: Promise<any> | null = null;

  async function getGenAI() {
    if (!apiKey) return null;
    if (genAIInstance) return genAIInstance;
    if (!genAIPromise) {
      genAIPromise = import("@google/genai").then(({ GoogleGenAI, ThinkingLevel }) => {
        thinkingLevelEnum = ThinkingLevel;
        genAIInstance = new GoogleGenAI({
          apiKey,
          httpOptions: {
            timeout: 300000,
            headers: {
              'User-Agent': 'aistudio-build',
            }
          }
        });
        return genAIInstance;
      });
    }
    return genAIPromise;
  }

  // Recommended active models from gemini-api skill
  const PRIMARY_MODEL = "gemini-4-hydrogen";
  const REFINEMENT_MODEL = "gemini-4-hydrogen";

  const FIRST_TEXT_TIMEOUT_MS = 90000;  // 90s to produce first visible text token
  const IDLE_CHUNK_TIMEOUT_MS = 60000;  // 60s without visible text progress
  const MAX_STREAM_DURATION_MS = 210000; // 3.5 minutes max per attempt

  const DATA_URI_PATTERN = /data:(?:(?:image|font|audio|video|application)\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\s]{256,}|image\/svg\+xml[^"'`\s)]{512,})/g;
  const ASSET_TOKEN_PATTERN = /__EMBEDDED_IMAGE_ASSET_\d+__/g;

  function hasBabelOrReactMount(html: string): boolean {
    if (!html) return false;
    return (
      /<script[^>]*type=["']text\/babel["']/i.test(html) ||
      /ReactDOM\.(createRoot|render)\s*\(/i.test(html) ||
      /createRoot\s*\(\s*document\.getElementById\s*\(\s*["'](root|app)["']\s*\)\s*\)/i.test(html)
    );
  }

  function stripHydratedSpaRoots(html: string): string {
    if (!html || !hasBabelOrReactMount(html)) return html;

    let result = html;
    const mountIds = ["root", "app"];
    for (const mountId of mountIds) {
      const openPattern = new RegExp(`<div\\b[^>]*\\bid=["']${mountId}["'][^>]*>`, "i");
      const match = openPattern.exec(result);
      if (!match) continue;

      const contentStart = match.index + match[0].length;
      const tagRegex = /<\/?div\b[^>]*>/gi;
      tagRegex.lastIndex = contentStart;
      let depth = 1;
      let closeStart = -1;
      let tagMatch: RegExpExecArray | null;

      while ((tagMatch = tagRegex.exec(result)) !== null) {
        const token = tagMatch[0];
        if (token.startsWith("</")) {
          depth -= 1;
          if (depth === 0) {
            closeStart = tagMatch.index;
            break;
          }
        } else if (!token.endsWith("/>")) {
          depth += 1;
        }
      }

      if (closeStart > contentStart) {
        result = result.slice(0, contentStart) + result.slice(closeStart);
      }
    }
    return result;
  }

  function dehydrateInlineAssets(text: string): {
    text: string;
    assetMap: Map<string, string>;
  } {
    const assetMap = new Map<string, string>();
    const reverseMap = new Map<string, string>();
    const canonical = stripHydratedSpaRoots(text || "");
    if (!canonical || (!canonical.includes(";base64,") && !canonical.includes("data:image/svg+xml"))) {
      return { text: canonical, assetMap };
    }
    let counter = 0;
    const stripped = canonical.replace(DATA_URI_PATTERN, (match) => {
      const existing = reverseMap.get(match);
      if (existing) return existing;
      counter += 1;
      const token = `__EMBEDDED_IMAGE_ASSET_${counter}__`;
      reverseMap.set(match, token);
      assetMap.set(token, match);
      return token;
    });
    return { text: stripped, assetMap };
  }

  function rehydrateInlineAssets(text: string, assetMap: Map<string, string>): string {
    if (!text) return text;
    const canonical = stripHydratedSpaRoots(text);
    if (assetMap.size === 0) return canonical;

    // Reference-counted Asset GC: only rehydrate tokens actively referenced in canonical source
    const activeTokens = new Set<string>(canonical.match(ASSET_TOKEN_PATTERN) || []);
    let restored = canonical;
    let pruned = 0;
    for (const [token, dataUri] of assetMap.entries()) {
      if (!activeTokens.has(token)) {
        pruned += 1;
        continue;
      }
      restored = restored.split(token).join(dataUri);
    }
    if (pruned > 0) {
      console.log(`[INFO] Asset GC pruned ${pruned} unreferenced image token(s) on rehydration.`);
    }
    return restored;
  }

  const isAbortOrTimeoutError = (error: any) => {
    const name = (error?.name || "").toLowerCase();
    const msg = (error?.message || "").toLowerCase();
    const code = (error?.cause?.code || error?.code || "").toLowerCase();
    return (
      name === "aborterror" ||
      name === "timeouterror" ||
      msg.includes("operation was aborted") ||
      msg.includes("aborted") ||
      msg.includes("timed out") ||
      msg.includes("timeout") ||
      msg.includes("deadline") ||
      code.includes("etimedout") ||
      code.includes("abort")
    );
  };

  const isTransientError = (status: number, errorMsg: string, causeCode?: string, error?: any) => {
    const lower = errorMsg.toLowerCase();
    const code = (causeCode || "").toLowerCase();
    return (
      status === 503 ||
      status === 504 ||
      status === 429 ||
      isAbortOrTimeoutError(error) ||
      lower.includes("overloaded") ||
      lower.includes("high demand") ||
      lower.includes("unavailable") ||
      lower.includes("deadline") ||
      lower.includes("fetch failed") ||
      lower.includes("socket hang up") ||
      lower.includes("econnreset") ||
      lower.includes("etimedout") ||
      code.includes("econnreset") ||
      code.includes("etimedout") ||
      code.includes("und_err")
    );
  };

  function hasDegenerateRepetitionLoop(text: string): boolean {
    if (text.length < 2400) return false;
    const tail = text.slice(-2400);
    // Check if any 40..280 char sequence repeats 6+ consecutive times at the end of the stream
    for (let unitLen = 40; unitLen <= 280; unitLen += 20) {
      const unit = tail.slice(-unitLen);
      if (!unit.trim()) continue;
      let count = 1;
      let cursor = tail.length - unitLen * 2;
      while (cursor >= 0 && tail.slice(cursor, cursor + unitLen) === unit) {
        count += 1;
        if (count >= 6) return true;
        cursor -= unitLen;
      }
    }
    return false;
  }

  async function streamTextFromModel(
    genAI: any,
    model: string,
    contents: any,
    systemInstruction?: string,
    options?: {
      thinkingLevel?: any;
      maxOutputChars?: number;
    }
  ): Promise<string> {
    const controller = new AbortController();
    let timedOutReason: string | null = null;

    const triggerTimeout = (reason: string) => {
      if (timedOutReason) return;
      timedOutReason = reason;
      controller.abort();
    };

    let receivedVisibleText = false;
    let idleTimer: ReturnType<typeof setTimeout> | null = setTimeout(
      () => triggerTimeout("AI response stalled before producing output"),
      FIRST_TEXT_TIMEOUT_MS
    );
    const hardTimer: ReturnType<typeof setTimeout> = setTimeout(
      () => triggerTimeout("AI response exceeded maximum generation time"),
      MAX_STREAM_DURATION_MS
    );

    const resetVisibleTextIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(
        () => triggerTimeout("AI response stream timed out waiting for next text chunk"),
        IDLE_CHUNK_TIMEOUT_MS
      );
    };

    const maxOutputChars = options?.maxOutputChars ?? 360000;
    const config: Record<string, any> = {
      systemInstruction,
      abortSignal: controller.signal,
    };
    if (options?.thinkingLevel) {
      config.thinkingConfig = {
        thinkingLevel: options.thinkingLevel,
      };
    }

    const startedAt = Date.now();
    try {
      const stream = await genAI.models.generateContentStream({
        model,
        contents,
        config,
      });

      let fullText = "";
      let nextLoopCheckAt = 16000;
      for await (const chunk of stream) {
        if (chunk.text) {
          receivedVisibleText = true;
          resetVisibleTextIdleTimer();
          fullText += chunk.text;

          if (fullText.length > maxOutputChars) {
            triggerTimeout("AI response exceeded safe output length (possible generation loop)");
            break;
          }
          if (fullText.length >= nextLoopCheckAt) {
            nextLoopCheckAt = fullText.length + 8000;
            if (hasDegenerateRepetitionLoop(fullText)) {
              triggerTimeout("AI response entered a repetition loop and was aborted");
              break;
            }
          }
        }
      }

      if (timedOutReason) {
        const timeoutErr = new Error(timedOutReason);
        timeoutErr.name = "TimeoutError";
        (timeoutErr as any).status = 504;
        throw timeoutErr;
      }

      console.log(
        `[INFO] Stream completed (${model}, thinking=${options?.thinkingLevel || "default"}, chars=${fullText.length}, ms=${Date.now() - startedAt})`
      );
      return fullText;
    } catch (error: any) {
      if (timedOutReason) {
        const timeoutErr = new Error(timedOutReason);
        timeoutErr.name = "TimeoutError";
        (timeoutErr as any).status = 504;
        throw timeoutErr;
      }
      if (!receivedVisibleText && isAbortOrTimeoutError(error)) {
        const timeoutErr = new Error("AI response stalled before producing output");
        timeoutErr.name = "TimeoutError";
        (timeoutErr as any).status = 504;
        throw timeoutErr;
      }
      throw error;
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
      clearTimeout(hardTimer);
    }
  }

  function beginKeepaliveJsonResponse(res: express.Response) {
    res.status(200);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();
    // Write an initial leading space (valid RFC 8259 JSON whitespace) so reverse proxies see immediate first-byte activity
    if (!res.writableEnded && !res.destroyed) {
      res.write(" ");
    }

    const keepaliveTimer = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(" ");
      }
    }, 4000);

    const stop = () => clearInterval(keepaliveTimer);
    res.on("close", stop);

    const finish = (payload: Record<string, any>) => {
      stop();
      if (!res.writableEnded && !res.destroyed) {
        res.end(JSON.stringify(payload));
      }
    };

    return { finish, stop };
  }

  interface JobRecord {
    id: string;
    type: "generate" | "refine";
    status: "running" | "completed" | "failed";
    text?: string;
    error?: string;
    isTransient?: boolean;
    statusCode?: number;
    createdAt: number;
    updatedAt: number;
  }

  const jobs = new Map<string, JobRecord>();
  const JOB_TTL_MS = 15 * 60 * 1000;

  const jobCleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, job] of jobs.entries()) {
      if (job.status !== "running" && now - job.updatedAt > JOB_TTL_MS) {
        jobs.delete(id);
      } else if (job.status === "running" && now - job.createdAt > MAX_STREAM_DURATION_MS + 120000) {
        jobs.delete(id);
      }
    }
  }, 120000);
  jobCleanupTimer.unref?.();

  function formatGeminiError(error: any, phase: "generation" | "refinement") {
    const errorMsg = error?.message || "";
    const causeCode = error?.cause?.code || error?.cause?.message || "";
    const aborted = isAbortOrTimeoutError(error);
    const status = error?.status || (aborted ? 504 : errorMsg.includes("503") ? 503 : errorMsg.includes("429") ? 429 : 500);

    if (aborted || status === 504) {
      return {
        error: phase === "refinement"
          ? "The AI refinement timed out before finishing. Try retrying or applying fewer edits at once."
          : "The AI generation timed out before finishing. Try retrying or breaking the request into smaller edits.",
        isTransient: true,
        status: 504
      };
    }

    if (
      status === 503 ||
      errorMsg.toLowerCase().includes("overloaded") ||
      errorMsg.toLowerCase().includes("high demand") ||
      errorMsg.toLowerCase().includes("unavailable") ||
      errorMsg.toLowerCase().includes("fetch failed") ||
      causeCode
    ) {
      return {
        error: "The AI service is temporarily unreachable or experiencing high demand. Please wait a few seconds and try again.",
        isTransient: true,
        status: 503
      };
    }

    if (status === 429 || errorMsg.toLowerCase().includes("quota") || errorMsg.toLowerCase().includes("rate limit")) {
      let cleanMessage = "Rate limit exceeded. Please wait a moment before sending another request.";
      const retryMatch = errorMsg.match(/retry in ([\d.]+)s/);
      if (retryMatch) {
        cleanMessage = `Rate limit exceeded. Please try again in about ${Math.ceil(parseFloat(retryMatch[1]))} seconds.`;
      } else if (errorMsg.includes("FreeTier")) {
        cleanMessage = "You've reached the free tier daily limit for the Gemini API. Please try again later or check your billing settings.";
      }

      return {
        error: cleanMessage,
        isTransient: true,
        status: 429
      };
    }

    return {
      error: errorMsg || `An unexpected error occurred during ${phase}`,
      isTransient: false,
      status: status || 500
    };
  }

  async function executeGenerate(genAI: any, body: any): Promise<string> {
    const { prompt, fileBase64, mimeType, systemInstruction, history } = body || {};
    const { text: cleanPrompt, assetMap } = dehydrateInlineAssets(typeof prompt === "string" ? prompt : "");
    const assetNote = assetMap.size > 0
      ? "\n\nASSET PLACEHOLDER RULE: Preserve any __EMBEDDED_IMAGE_ASSET_N__ placeholders verbatim wherever those images belong."
      : "";
    const maxOutputChars = Math.min(450000, Math.max(220000, cleanPrompt.length * 2.5 + 80000));

    async function generateWithRetry(
      retries = 4,
      delay = 1000,
      timeoutRetries = 1,
      useFastThinking = false
    ): Promise<string> {
      const thinkingLevel = useFastThinking
        ? thinkingLevelEnum?.LOW
        : thinkingLevelEnum?.MEDIUM;

      try {
        const currentParts: any[] = [{ text: cleanPrompt }];
        if (fileBase64 && mimeType) {
          currentParts.push({
            inlineData: {
              data: fileBase64,
              mimeType: mimeType,
            },
          });
        }

        const contents = Array.isArray(history) && history.length > 0
          ? [...history, { role: 'user', parts: currentParts }]
          : { parts: currentParts };

        console.log(
          `[INFO] Calling Gemini generateContentStream (model=${PRIMARY_MODEL}, attempt=${5 - retries}, thinking=${thinkingLevel || "default"}, inputChars=${cleanPrompt.length})`
        );
        const text = await streamTextFromModel(
          genAI,
          PRIMARY_MODEL,
          contents,
          (systemInstruction || "") + assetNote,
          { thinkingLevel, maxOutputChars }
        );

        if (!text.trim()) {
          throw new Error("Empty response from AI model");
        }

        return rehydrateInlineAssets(text, assetMap);
      } catch (error: any) {
        const errorMsg = error?.message || "";
        const causeCode = error?.cause?.code || error?.cause?.message || "";
        const aborted = isAbortOrTimeoutError(error);
        const status = error?.status || (aborted ? 504 : errorMsg.includes("503") ? 503 : errorMsg.includes("429") ? 429 : 500);
        const retryable = isTransientError(status, errorMsg, causeCode, error);
        const remaining = aborted ? Math.min(retries, timeoutRetries) : retries;

        if (remaining > 0 && retryable) {
          const jitter = Math.random() * 1500;
          const nextDelay = Math.min(delay + jitter, 15000);
          console.warn(
            `[RETRY] Gemini transient error (Attempt ${5 - retries}, Status ${status}): ${errorMsg}${causeCode ? ` (${causeCode})` : ''}. Retrying${aborted ? ' with fast thinking' : ''} in ${Math.round(nextDelay)}ms... (${remaining} left)`
          );
          await new Promise(resolve => setTimeout(resolve, nextDelay));
          return generateWithRetry(
            retries - 1,
            Math.min(delay * 2.0, 15000),
            aborted ? timeoutRetries - 1 : timeoutRetries,
            useFastThinking || aborted
          );
        }

        console.error(`[ERROR] Gemini Error (Attempt ${5 - retries}): Status ${status} - ${errorMsg}`, error?.cause || "");
        throw error;
      }
    }

    return generateWithRetry();
  }

  async function executeRefine(genAI: any, body: any): Promise<string> {
    const { previousHtml, refinementPrompt, systemInstruction, fileBase64, mimeType, attachments } = body || {};
    const { text: cleanPreviousHtml, assetMap } = dehydrateInlineAssets(
      typeof previousHtml === "string" ? previousHtml : ""
    );
    const assetNote = assetMap.size > 0
      ? "\n\nASSET PLACEHOLDER RULE: The HTML contains compact tokens like __EMBEDDED_IMAGE_ASSET_1__ for embedded base64 images. Keep every placeholder token EXACTLY as written wherever those images belong."
      : "";
    const maxOutputChars = Math.min(450000, Math.max(220000, cleanPreviousHtml.length * 2.5 + 80000));

    const validAttachments: Array<{ base64: string; mimeType: string; name?: string }> = [];
    if (Array.isArray(attachments)) {
      for (const att of attachments) {
        if (att && typeof att.base64 === "string" && att.base64 && typeof att.mimeType === "string" && att.mimeType) {
          validAttachments.push({
            base64: att.base64,
            mimeType: att.mimeType,
            name: typeof att.name === "string" ? att.name : undefined
          });
        }
      }
    }
    if (fileBase64 && mimeType) {
      validAttachments.push({ base64: fileBase64, mimeType });
    }

    async function refineWithRetry(
      retries = 4,
      delay = 1000,
      timeoutRetries = 1,
      useFastThinking = false
    ): Promise<string> {
      const thinkingLevel = useFastThinking
        ? thinkingLevelEnum?.LOW
        : thinkingLevelEnum?.MEDIUM;

      try {
        const parts: any[] = [
          { text: `Here is the current HTML code of my web application:\n\n${cleanPreviousHtml}` },
          { text: `Please refine and update this application based on the following request: ${refinementPrompt}\n\nReturn the ENTIRE updated HTML code cleanly and concisely without repeating code.` }
        ];

        if (validAttachments.length > 0) {
          for (const att of validAttachments) {
            parts.push({
              inlineData: {
                data: att.base64,
                mimeType: att.mimeType,
              },
            });
          }
          parts[1].text += validAttachments.length === 1
            ? "\n\nI have also attached a reference image for additional refinement instructions."
            : `\n\nI have also attached ${validAttachments.length} reference images corresponding to the refinement instructions.`;
        }

        const contents = [
          {
            role: 'user',
            parts: parts
          }
        ];

        const fullSystemInstruction =
          (systemInstruction || "") +
          "\n\nREFINEMENT MODE: You are updating existing code. Maintain the core functionality, keep unchanged sections intact, and apply the requested changes cleanly and concisely." +
          assetNote;

        console.log(
          `[INFO] Calling Gemini refineContentStream (model=${REFINEMENT_MODEL}, attempt=${5 - retries}, thinking=${thinkingLevel || "default"}, htmlChars=${cleanPreviousHtml.length}, assets=${assetMap.size})`
        );
        const text = await streamTextFromModel(
          genAI,
          REFINEMENT_MODEL,
          contents,
          fullSystemInstruction,
          { thinkingLevel, maxOutputChars }
        );

        if (!text.trim()) {
          throw new Error("Empty response from AI model during refinement");
        }

        return rehydrateInlineAssets(text, assetMap);
      } catch (error: any) {
        const errorMsg = error?.message || "";
        const causeCode = error?.cause?.code || error?.cause?.message || "";
        const aborted = isAbortOrTimeoutError(error);
        const status = error?.status || (aborted ? 504 : errorMsg.includes("503") ? 503 : errorMsg.includes("429") ? 429 : 500);
        const retryable = isTransientError(status, errorMsg, causeCode, error);
        const remaining = aborted ? Math.min(retries, timeoutRetries) : retries;

        if (remaining > 0 && retryable) {
          const jitter = Math.random() * 1500;
          const nextDelay = Math.min(delay + jitter, 15000);
          console.warn(
            `[RETRY] Gemini refine transient error (Attempt ${5 - retries}, Status ${status}): ${errorMsg}${causeCode ? ` (${causeCode})` : ''}. Retrying${aborted ? ' with fast thinking' : ''} in ${Math.round(nextDelay)}ms... (${remaining} left)`
          );
          await new Promise(resolve => setTimeout(resolve, nextDelay));
          return refineWithRetry(
            retries - 1,
            Math.min(delay * 2.0, 15000),
            aborted ? timeoutRetries - 1 : timeoutRetries,
            useFastThinking || aborted
          );
        }

        console.error(`[ERROR] Gemini Refine Error (Attempt ${5 - retries}): Status ${status} - ${errorMsg}`, error?.cause || "");
        throw error;
      }
    }

    return refineWithRetry();
  }

  // Async Job Routes (immune to reverse-proxy request timeouts and HTTP/2 stream resets)
  app.post("/api/jobs/generate", async (req, res) => {
    const genAI = await getGenAI();
    if (!genAI) {
      return res.status(500).json({ error: "Gemini API key not configured" });
    }

    const jobId = crypto.randomUUID();
    const now = Date.now();
    const job: JobRecord = {
      id: jobId,
      type: "generate",
      status: "running",
      createdAt: now,
      updatedAt: now
    };
    jobs.set(jobId, job);

    const payload = req.body;
    executeGenerate(genAI, payload)
      .then((text) => {
        job.status = "completed";
        job.text = text;
        job.updatedAt = Date.now();
      })
      .catch((error: any) => {
        console.error(`Async generate job ${jobId} failed:`, error);
        const formatted = formatGeminiError(error, "generation");
        job.status = "failed";
        job.error = formatted.error;
        job.isTransient = formatted.isTransient;
        job.statusCode = formatted.status;
        job.updatedAt = Date.now();
      });

    return res.status(202).json({ jobId, status: "running" });
  });

  app.post("/api/jobs/refine", async (req, res) => {
    const genAI = await getGenAI();
    if (!genAI) {
      return res.status(500).json({ error: "Gemini API key not configured" });
    }

    const jobId = crypto.randomUUID();
    const now = Date.now();
    const job: JobRecord = {
      id: jobId,
      type: "refine",
      status: "running",
      createdAt: now,
      updatedAt: now
    };
    jobs.set(jobId, job);

    const payload = req.body;
    executeRefine(genAI, payload)
      .then((text) => {
        job.status = "completed";
        job.text = text;
        job.updatedAt = Date.now();
      })
      .catch((error: any) => {
        console.error(`Async refine job ${jobId} failed:`, error);
        const formatted = formatGeminiError(error, "refinement");
        job.status = "failed";
        job.error = formatted.error;
        job.isTransient = formatted.isTransient;
        job.statusCode = formatted.status;
        job.updatedAt = Date.now();
      });

    return res.status(202).json({ jobId, status: "running" });
  });

  app.get("/api/jobs/:jobId", (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      return res.status(404).json({
        error: "The request session expired or the server restarted. Please try again.",
        isTransient: true,
        status: 404
      });
    }

    res.setHeader("Cache-Control", "no-store");
    if (job.status === "running") {
      return res.status(200).json({
        jobId: job.id,
        status: "running",
        elapsedMs: Date.now() - job.createdAt
      });
    }

    if (job.status === "completed") {
      return res.status(200).json({
        jobId: job.id,
        status: "completed",
        text: job.text || ""
      });
    }

    return res.status(200).json({
      jobId: job.id,
      status: "failed",
      error: job.error || "Request failed",
      isTransient: Boolean(job.isTransient),
      statusCode: job.statusCode || 500
    });
  });

  // Legacy Synchronous API Routes (retained for direct callers)
  app.post("/api/generate", async (req, res) => {
    const genAI = await getGenAI();
    if (!genAI) {
      return res.status(500).json({ error: "Gemini API key not configured" });
    }

    const { finish } = beginKeepaliveJsonResponse(res);
    try {
      const text = await executeGenerate(genAI, req.body);
      finish({ text });
    } catch (error: any) {
      console.error("Generate error handler:", error);
      finish(formatGeminiError(error, "generation"));
    }
  });

  app.post("/api/refine", async (req, res) => {
    const genAI = await getGenAI();
    if (!genAI) {
      return res.status(500).json({ error: "Gemini API key not configured" });
    }

    const { finish } = beginKeepaliveJsonResponse(res);
    try {
      const text = await executeRefine(genAI, req.body);
      finish({ text });
    } catch (error: any) {
      console.error("Refine error handler:", error);
      finish(formatGeminiError(error, "refinement"));
    }
  });

  // API 404 handler (registered before SPA fallback)
  app.all(/^\/api\/.*/, (req, res) => {
    res.status(404).json({ error: "API route not found" });
  });

  // Vite middleware for development (initialized lazily after server binds port 3000)
  let getVite: (() => Promise<any>) | null = null;
  let viteInstance: any = null;
  if (process.env.NODE_ENV !== "production") {
    let vitePromise: Promise<any> | null = null;
    getVite = () => {
      if (!vitePromise) {
        const t0 = Date.now();
        vitePromise = import("vite").then(async ({ createServer }) => {
          const vite = await createServer({
            server: { middlewareMode: true, hmr: false, ws: false },
            appType: "spa",
          });
          viteInstance = vite;
          console.log(`[INFO] Vite middleware ready in ${Date.now() - t0}ms`);
          return vite;
        });
        vitePromise.catch((err) => {
          console.error("CRITICAL: Failed to initialize Vite dev server:", err);
          process.exit(1);
        });
      }
      return vitePromise;
    };

    app.use(async (req, res, next) => {
      try {
        const vite = await getVite!();
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get(/^(?!\/api).*/, (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Global error handler
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error("Global Error:", err);
    if (res.headersSent) {
      return next(err);
    }
    const status = err.status || 500;
    res.status(status).json({ 
      error: err.message || "Internal Server Error",
      path: req.path
    });
  });

  let listenAttempts = 0;
  const maxListenAttempts = 10;

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    if (getVite) {
      setImmediate(() => {
        getVite!().catch(() => {});
      });
    }
  });

  server.on("error", (err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE" && listenAttempts < maxListenAttempts) {
      listenAttempts += 1;
      console.warn(`[WARN] Port ${PORT} in use, retrying listen (${listenAttempts}/${maxListenAttempts})...`);
      setTimeout(() => {
        server.close();
        server.listen(PORT, "0.0.0.0");
      }, 300);
      return;
    }
    console.error("CRITICAL: HTTP server error:", err);
    process.exit(1);
  });

  // Increase timeout for long Gemini requests
  server.timeout = 600000; // 10 minutes
  server.requestTimeout = 600000;
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  const shutdown = () => {
    server.close(async () => {
      if (viteInstance) {
        await viteInstance.close().catch(() => {});
      }
      process.exit(0);
    });
    server.closeAllConnections?.();
    setTimeout(() => process.exit(0), 1000).unref();
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

startServer().catch(err => {
  console.error("CRITICAL: Failed to start server:", err);
  process.exit(1);
});
