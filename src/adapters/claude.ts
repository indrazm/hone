import type { AgentAdapter, TerminalSnapshot } from "../types.ts";
import {
  DEFAULT_CLEAR_BYTES,
  extractBetweenBottomDividers,
  extractContextBefore,
  extractPromptLines,
  getProcessSignals,
  splitLines,
} from "./helpers.ts";

const PROMPT_MARKER = /^\s*[❯>]\s?/;

export const claudeAdapter: AgentAdapter = {
  id: "claude",
  displayName: "Claude Code",

  detect(snapshot: TerminalSnapshot): number {
    const signals = getProcessSignals(snapshot);
    let score = 0;

    if (signals.some((s) => /\bclaude\b/.test(s) || s.includes("@anthropic-ai/claude-code"))) {
      score += 0.85;
    }

    const tail = splitLines(snapshot.screenText).slice(-12).join("\n");

    if (/[❯>]\s/.test(tail) && /───/.test(tail)) score += 0.1;

    if (/bypass permissions|auto-accept|accept edits|for shortcuts/i.test(tail)) {
      score += 0.15;
    }

    return Math.min(1, score);
  },

  extract(snapshot: TerminalSnapshot) {
    const lines = splitLines(snapshot.screenText);
    const region = extractBetweenBottomDividers(lines, PROMPT_MARKER, 20);

    if (region.matched) {
      return {
        confidence: region.draft ? 0.92 : 0.7,
        draft: region.draft,
        context: extractContextBefore(lines, region.startIndex),
        reason: region.draft
          ? "Extracted draft between Claude divider rules."
          : "Matched Claude composer region (empty or placeholder).",
      };
    }

    const tailStart = Math.max(0, lines.length - 8);
    const draft = extractPromptLines(lines.slice(tailStart), PROMPT_MARKER);
    return {
      confidence: draft ? 0.6 : 0.2,
      draft,
      context: extractContextBefore(lines, tailStart),
      reason: draft
        ? "Extracted draft from bottom Claude prompt marker."
        : "No Claude prompt composer found.",
    };
  },

  clearSequence() {
    return {
      bytes: DEFAULT_CLEAR_BYTES,
      description: "Ctrl+E, Ctrl+U (clear line)",
    };
  },
};
