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

export const piAdapter: AgentAdapter = {
  id: "pi",
  displayName: "Pi Coding Agent",

  detect(snapshot: TerminalSnapshot): number {
    const signals = getProcessSignals(snapshot);
    let score = 0;

    if (
      signals.some(
        (s) =>
          /(^|[/\s-])pi(\s|$)/.test(s) ||
          s.includes("pi-coding-agent") ||
          s.includes("@mariozechner/pi"),
      )
    ) {
      score += 0.85;
    }

    const tail = splitLines(snapshot.screenText).slice(-12).join("\n");

    if (/pi-coding-agent|thinking:\s*(off|minimal|low|medium|high)/i.test(tail)) {
      score += 0.15;
    }

    return Math.min(1, score);
  },

  extract(snapshot: TerminalSnapshot) {
    const lines = splitLines(snapshot.screenText);
    const region = extractBetweenBottomDividers(lines, PROMPT_MARKER, 20);

    if (region.matched) {
      return {
        confidence: region.draft ? 0.9 : 0.68,
        draft: region.draft,
        context: extractContextBefore(lines, region.startIndex),
        reason: region.draft
          ? "Extracted draft from Pi composer region."
          : "Matched Pi composer region (empty or placeholder).",
      };
    }

    const tailStart = Math.max(0, lines.length - 8);
    const draft = extractPromptLines(lines.slice(tailStart), PROMPT_MARKER);
    return {
      confidence: draft ? 0.55 : 0.2,
      draft,
      context: extractContextBefore(lines, tailStart),
      reason: draft
        ? "Extracted draft from bottom Pi prompt marker."
        : "No Pi prompt composer found.",
    };
  },

  clearSequence() {
    return {
      bytes: DEFAULT_CLEAR_BYTES,
      description: "Ctrl+E, Ctrl+U (clear line)",
    };
  },
};
