/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr'
]);

const RAW_BLOCK_TAGS = new Set(['script', 'style', 'pre', 'textarea']);

/**
 * Deterministic, safe HTML pretty-formatter for on-demand View Source formatting.
 * Preserves <!DOCTYPE>, comments, and verbatim contents inside <script>, <style>,
 * <pre>, and <textarea> blocks so embedded React/Babel JSX or CSS is never corrupted.
 */
export function formatHtmlSource(rawHtml: string, indentUnit = '  '): string {
  if (!rawHtml || !rawHtml.trim()) return rawHtml;

  const src = rawHtml.replace(/\r\n?/g, '\n');
  const len = src.length;
  let pos = 0;

  type Token =
    | { type: 'doctype'; raw: string }
    | { type: 'comment'; raw: string }
    | { type: 'rawBlock'; tag: string; openTag: string; body: string; closeTag: string }
    | { type: 'openTag'; tag: string; raw: string; selfClosing: boolean }
    | { type: 'closeTag'; tag: string; raw: string }
    | { type: 'text'; raw: string };

  const tokens: Token[] = [];

  while (pos < len) {
    if (src[pos] === '<') {
      // HTML Comment
      if (src.startsWith('<!--', pos)) {
        const end = src.indexOf('-->', pos + 4);
        const endPos = end === -1 ? len : end + 3;
        tokens.push({ type: 'comment', raw: src.slice(pos, endPos) });
        pos = endPos;
        continue;
      }

      // Doctype / Processing instruction
      if (/^<!DOCTYPE/i.test(src.slice(pos, pos + 12)) || src.startsWith('<?', pos)) {
        const end = src.indexOf('>', pos + 2);
        const endPos = end === -1 ? len : end + 1;
        tokens.push({ type: 'doctype', raw: src.slice(pos, endPos) });
        pos = endPos;
        continue;
      }

      // Closing tag
      if (src[pos + 1] === '/') {
        const end = src.indexOf('>', pos + 2);
        const endPos = end === -1 ? len : end + 1;
        const raw = src.slice(pos, endPos);
        const tagMatch = raw.match(/^<\/\s*([a-zA-Z0-9:-]+)/);
        tokens.push({
          type: 'closeTag',
          tag: tagMatch ? tagMatch[1].toLowerCase() : '',
          raw
        });
        pos = endPos;
        continue;
      }

      // Opening or self-closing tag (quote-aware scan for closing '>')
      const tagMatch = src.slice(pos).match(/^<([a-zA-Z][a-zA-Z0-9:-]*)/);
      if (tagMatch) {
        const tag = tagMatch[1].toLowerCase();
        let i = pos + tagMatch[0].length;
        let quote: string | null = null;
        while (i < len) {
          const ch = src[i];
          if (quote) {
            if (ch === quote) quote = null;
          } else if (ch === '"' || ch === "'") {
            quote = ch;
          } else if (ch === '>') {
            break;
          }
          i++;
        }
        const openEnd = i < len ? i + 1 : len;
        const openRaw = src.slice(pos, openEnd);
        const isSelfClosing = /\/>\s*$/.test(openRaw) || VOID_ELEMENTS.has(tag);

        if (RAW_BLOCK_TAGS.has(tag) && !isSelfClosing) {
          const closeRe = new RegExp(`</${tag}\\s*>`, 'i');
          const rest = src.slice(openEnd);
          const closeMatch = closeRe.exec(rest);
          if (closeMatch) {
            const body = rest.slice(0, closeMatch.index);
            const closeTag = closeMatch[0];
            tokens.push({
              type: 'rawBlock',
              tag,
              openTag: openRaw,
              body,
              closeTag
            });
            pos = openEnd + closeMatch.index + closeTag.length;
            continue;
          }
        }

        tokens.push({
          type: 'openTag',
          tag,
          raw: openRaw,
          selfClosing: isSelfClosing
        });
        pos = openEnd;
        continue;
      }
    }

    // Plain text until next '<'
    const nextLt = src.indexOf('<', pos + 1);
    const endPos = nextLt === -1 ? len : nextLt;
    tokens.push({ type: 'text', raw: src.slice(pos, endPos) });
    pos = endPos;
  }

  const lines: string[] = [];
  let depth = 0;
  const pad = (d: number) => indentUnit.repeat(Math.max(0, d));

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];

    if (tok.type === 'doctype') {
      lines.push(tok.raw.trim());
      continue;
    }

    if (tok.type === 'comment') {
      lines.push(`${pad(depth)}${tok.raw.trim()}`);
      continue;
    }

    if (tok.type === 'rawBlock') {
      const trimmedBody = tok.body.trim();
      if (!trimmedBody) {
        lines.push(`${pad(depth)}${tok.openTag}${tok.closeTag}`);
      } else if (tok.tag === 'pre' || tok.tag === 'textarea') {
        lines.push(`${pad(depth)}${tok.openTag}${tok.body}${tok.closeTag}`);
      } else {
        // Preserve internal script/style indentation relative to its own minimum indent
        const rawLines = tok.body.replace(/^\n+|\n+$/g, '').split('\n');
        const nonEmptyIndents = rawLines
          .filter((l) => l.trim().length > 0)
          .map((l) => (l.match(/^[ \t]*/) || [''])[0].length);
        const minIndent = nonEmptyIndents.length > 0 ? Math.min(...nonEmptyIndents) : 0;

        lines.push(`${pad(depth)}${tok.openTag}`);
        for (const rl of rawLines) {
          if (rl.trim().length === 0) {
            lines.push('');
          } else {
            lines.push(`${pad(depth + 1)}${rl.slice(minIndent)}`);
          }
        }
        lines.push(`${pad(depth)}${tok.closeTag}`);
      }
      continue;
    }

    if (tok.type === 'openTag') {
      // Keep short leaf elements on a single readable line: <h1 class="...">Title</h1>
      const next = tokens[i + 1];
      const nextNext = tokens[i + 2];
      if (
        !tok.selfClosing &&
        next &&
        next.type === 'text' &&
        nextNext &&
        nextNext.type === 'closeTag' &&
        nextNext.tag === tok.tag
      ) {
        const cleanText = next.raw.replace(/\s+/g, ' ').trim();
        if (cleanText.length <= 100 && !tok.raw.includes('\n')) {
          lines.push(`${pad(depth)}${tok.raw}${cleanText}${nextNext.raw}`);
          i += 2;
          continue;
        }
      }

      // Empty element pair: <div id="root"></div>
      if (
        !tok.selfClosing &&
        next &&
        next.type === 'closeTag' &&
        next.tag === tok.tag &&
        !tok.raw.includes('\n')
      ) {
        lines.push(`${pad(depth)}${tok.raw}${next.raw}`);
        i += 1;
        continue;
      }

      lines.push(`${pad(depth)}${tok.raw}`);
      if (!tok.selfClosing) {
        depth += 1;
      }
      continue;
    }

    if (tok.type === 'closeTag') {
      depth = Math.max(0, depth - 1);
      lines.push(`${pad(depth)}${tok.raw}`);
      continue;
    }

    if (tok.type === 'text') {
      const cleaned = tok.raw.replace(/\s+/g, ' ').trim();
      if (cleaned) {
        lines.push(`${pad(depth)}${cleaned}`);
      }
    }
  }

  return lines.join('\n') + '\n';
}

export function countDataUris(html: string): number {
  if (!html) return 0;
  const matches = html.match(/data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{100,}/gi);
  return matches ? matches.length : 0;
}
