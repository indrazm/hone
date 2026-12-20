import type { AgentAdapter, TerminalSnapshot } from "../types.ts";
import {
  DEFAULT_CLEAR_BYTES,
  extractBetweenBottomDividers,
  extractContextBefore,
  extractPromptLines,
  getProcessSignals,
  isBoxBorderLine,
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

  extract(snapshot: TerminalSnapshot) {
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
        context: extractContextBefore(lines, accentStart),
        reason: draft
          ? "Extracted draft from OpenCode composer panel."
          : "Matched OpenCode composer panel (empty or placeholder).",
      };
    }

    let bottomBorder = -1;
    let topBorder = -1;
    for (let i = lines.length - 1; i >= minIndex; i--) {
      if (isBoxBorderLine(lines[i]!)) {
        if (bottomBorder === -1) bottomBorder = i;
        else {
          topBorder = i;
          break;
        }
      }
    }

    if (topBorder !== -1 && bottomBorder !== -1) {
      const draft = extractPromptLines(lines.slice(topBorder + 1, bottomBorder), PROMPT_MARKER);
      return {
        confidence: draft ? 0.85 : 0.65,
        draft,
        context: extractContextBefore(lines, topBorder),
        reason: draft
          ? "Extracted draft from OpenCode boxed composer."
          : "Matched OpenCode boxed composer (empty or placeholder).",
      };
    }

    const region = extractBetweenBottomDividers(lines, PROMPT_MARKER, 20);

    if (region.matched) {
      return {
        confidence: region.draft ? 0.8 : 0.6,
        draft: region.draft,
        context: extractContextBefore(lines, region.startIndex),
        reason: region.draft
          ? "Extracted draft between OpenCode dividers."
          : "Matched OpenCode divider region (empty or placeholder).",
      };
    }

    const tailStart = Math.max(0, lines.length - 8);
    const draft = extractPromptLines(lines.slice(tailStart), PROMPT_MARKER);
    return {
      confidence: draft ? 0.5 : 0.2,
      draft,
      context: extractContextBefore(lines, tailStart),
      reason: draft
        ? "Extracted draft from bottom OpenCode prompt marker."
        : "No OpenCode prompt composer found.",
    };
  },

  clearSequence() {
    return {
      bytes: DEFAULT_CLEAR_BYTES,
      description: "Ctrl+E, Ctrl+U (clear line)",
    };
  },
};
