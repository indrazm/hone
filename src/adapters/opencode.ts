import type { AgentAdapter, ExtractOptions, TerminalSnapshot } from "../types.ts";
import {
  defaultClearSequence,
  extractBetweenBoxBorders,
  extractContextBefore,
  extractDividerOrTail,
  extractPromptLines,
  getProcessSignals,
  splitLines,
  stripBoxBorders,
} from "./helpers.ts";

const PROMPT_MARKER = /^\s*[❯›>┃│]\s?/;

export const opencodeAdapter: AgentAdapter = {
  id: "opencode",
  displayName: "OpenCode",

  detect(snapshot: TerminalSnapshot): number {
    const signals = getProcessSignals(snapshot);
    let score = 0;

    if (signals.some((s) => /\bopencode\b/.test(s))) {
      score += 0.9;
    }

    const tail = splitLines(snapshot.screenText).slice(-14).join("\n");

    if (/\bopencode\b|tab\s+agents|ctrl\+p\s+commands/i.test(tail)) {
      score += 0.15;
    }

    return Math.min(1, score);
  },

  extract(snapshot: TerminalSnapshot, options?: ExtractOptions) {
    const lines = splitLines(snapshot.screenText);

    const minIndex = Math.max(0, lines.length - 18);
    let accentEnd = -1;
    let accentStart = -1;

    for (let i = lines.length - 1; i >= minIndex; i--) {
      const trimmed = lines[i]!.trim();

      if (trimmed.startsWith("┃") || trimmed.startsWith("│")) {
        if (accentEnd === -1) accentEnd = i;

        accentStart = i;
      } else if (accentEnd !== -1) {
        break;
      }
    }

    if (accentStart !== -1 && accentEnd !== -1) {
      const inner = lines.slice(accentStart, accentEnd + 1).map((l) => {
        const stripped = stripBoxBorders(l);
        return stripped.replace(/^[┃│]\s?/, "").trim();
      });
      const filtered = inner.filter(
        (l) =>
          l.length > 0 && !/^(build|plan)\s*[·•|]/i.test(l) && !/ctrl\+p|tab\s+agents/i.test(l),
      );
      const draft = extractPromptLines(filtered, /^\s*[❯›>]\s?/);
      return {
        confidence: draft ? 0.88 : 0.65,
        draft,
        context: extractContextBefore(lines, accentStart, options),
        reason: draft
          ? "Extracted draft from OpenCode composer panel."
          : "Matched OpenCode composer panel (empty or placeholder).",
      };
    }

    const boxed = extractBetweenBoxBorders(lines, PROMPT_MARKER, 18);

    if (boxed.matched) {
      return {
        confidence: boxed.draft ? 0.85 : 0.65,
        draft: boxed.draft,
        context: extractContextBefore(lines, boxed.startIndex, options),
        reason: boxed.draft
          ? "Extracted draft from OpenCode boxed composer."
          : "Matched OpenCode boxed composer (empty or placeholder).",
      };
    }

    return extractDividerOrTail(lines, PROMPT_MARKER, options, {
      dividerDraftConfidence: 0.8,
      dividerEmptyConfidence: 0.6,
      tailDraftConfidence: 0.5,
      dividerDraftReason: "Extracted draft between OpenCode dividers.",
      dividerEmptyReason: "Matched OpenCode divider region (empty or placeholder).",
      tailDraftReason: "Extracted draft from bottom OpenCode prompt marker.",
      noComposerReason: "No OpenCode prompt composer found.",
    });
  },

  clearSequence: defaultClearSequence,
};
