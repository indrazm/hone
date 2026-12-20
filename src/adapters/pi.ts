import type { AgentAdapter, ExtractOptions, TerminalSnapshot } from "../types.ts";
import {
  defaultClearSequence,
  extractDividerOrTail,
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

  extract(snapshot: TerminalSnapshot, options?: ExtractOptions) {
    return extractDividerOrTail(splitLines(snapshot.screenText), PROMPT_MARKER, options, {
      dividerDraftConfidence: 0.9,
      dividerEmptyConfidence: 0.68,
      tailDraftConfidence: 0.55,
      dividerDraftReason: "Extracted draft from Pi composer region.",
      dividerEmptyReason: "Matched Pi composer region (empty or placeholder).",
      tailDraftReason: "Extracted draft from bottom Pi prompt marker.",
      noComposerReason: "No Pi prompt composer found.",
    });
  },

  clearSequence: defaultClearSequence,
};
