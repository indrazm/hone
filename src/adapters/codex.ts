import type { AgentAdapter, TerminalSnapshot } from "../types.ts";
import {
  DEFAULT_CLEAR_BYTES,
  extractBetweenBottomDividers,
  extractContextBefore,
  extractPromptLines,
  getProcessSignals,
  isBoxBorderLine,
  splitLines,
} from "./helpers.ts";

const PROMPT_MARKER = /^\s*[›❯>]\s?/;

export const codexAdapter: AgentAdapter = {
  id: "codex",
  displayName: "Codex CLI",

  detect(snapshot: TerminalSnapshot): number {
    const signals = getProcessSignals(snapshot);
    let score = 0;

    if (signals.some((s) => /\bcodex\b/.test(s) || s.includes("@openai/codex"))) {
      score += 0.85;
    }

    const tail = splitLines(snapshot.screenText).slice(-14).join("\n");

    if (/context left|openai codex|›\s/i.test(tail)) score += 0.12;

    if (/⏎ send|ctrl\+j|ask codex/i.test(tail)) score += 0.15;

    return Math.min(1, score);
  },

  extract(snapshot: TerminalSnapshot) {
    const lines = splitLines(snapshot.screenText);

    const minIndex = Math.max(0, lines.length - 18);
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
        confidence: draft ? 0.92 : 0.72,
        draft,
        context: extractContextBefore(lines, topBorder),
        reason: draft
          ? "Extracted draft from Codex boxed composer."
          : "Matched Codex boxed composer (empty or placeholder).",
      };
    }

    const region = extractBetweenBottomDividers(lines, PROMPT_MARKER, 20);

    if (region.matched) {
      return {
        confidence: region.draft ? 0.85 : 0.65,
        draft: region.draft,
        context: extractContextBefore(lines, region.startIndex),
        reason: region.draft
          ? "Extracted draft between Codex divider rules."
          : "Matched Codex composer region (empty or placeholder).",
      };
    }

    const tailStart = Math.max(0, lines.length - 8);
    const draft = extractPromptLines(lines.slice(tailStart), PROMPT_MARKER);
    return {
      confidence: draft ? 0.55 : 0.2,
      draft,
      context: extractContextBefore(lines, tailStart),
      reason: draft
        ? "Extracted draft from bottom Codex prompt marker."
        : "No Codex prompt composer found.",
    };
  },

  clearSequence() {
    return {
      bytes: DEFAULT_CLEAR_BYTES,
      description: "Ctrl+E, Ctrl+U (clear line)",
    };
  },
};
