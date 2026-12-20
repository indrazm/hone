import type { AgentAdapter, TerminalSnapshot } from "../types.ts";
import {
  DEFAULT_CLEAR_BYTES,
  extractBetweenBottomDividers,
  extractContextBefore,
  extractPromptLines,
  getProcessSignals,
  splitLines,
} from "./helpers.ts";

const PROMPT_MARKER = /^\s*[❯›>]\s?/;

export const agyAdapter: AgentAdapter = {
  id: "agy",
  displayName: "Antigravity CLI",

  detect(snapshot: TerminalSnapshot): number {
    const signals = getProcessSignals(snapshot);
    let score = 0;

    if (
      signals.some(
        (s) => /\bagy\b/.test(s) || s.includes("antigravity-cli") || /\bantigravity\b/.test(s),
      )
    ) {
      score += 0.9;
    }

    const tail = splitLines(snapshot.screenText).slice(-14).join("\n");

    if (/antigravity|\bagy\b/i.test(tail)) score += 0.12;

    if (/\/plan|\/boost|\/teamwork|\/compact/i.test(tail)) score += 0.08;

    return Math.min(1, score);
  },

  extract(snapshot: TerminalSnapshot) {
    const lines = splitLines(snapshot.screenText);
    const region = extractBetweenBottomDividers(lines, PROMPT_MARKER, 20);

    if (region.matched) {
      return {
        confidence: region.draft ? 0.9 : 0.7,
        draft: region.draft,
        context: extractContextBefore(lines, region.startIndex),
        reason: region.draft
          ? "Extracted draft from agy divider composer."
          : "Matched agy composer region (empty or placeholder).",
      };
    }

    const tailStart = Math.max(0, lines.length - 8);
    const draft = extractPromptLines(lines.slice(tailStart), PROMPT_MARKER);
    return {
      confidence: draft ? 0.6 : 0.2,
      draft,
      context: extractContextBefore(lines, tailStart),
      reason: draft
        ? "Extracted draft from bottom agy prompt marker."
        : "No agy prompt composer found.",
    };
  },

  clearSequence() {
    return {
      bytes: DEFAULT_CLEAR_BYTES,
      description: "Ctrl+E, Ctrl+U (clear line)",
    };
  },
};
