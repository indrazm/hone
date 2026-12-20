import type { AgentAdapter, ExtractOptions, TerminalSnapshot } from "../types.ts";
import {
  defaultClearSequence,
  extractDividerOrTail,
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

  extract(snapshot: TerminalSnapshot, options?: ExtractOptions) {
    return extractDividerOrTail(splitLines(snapshot.screenText), PROMPT_MARKER, options, {
      dividerDraftConfidence: 0.9,
      dividerEmptyConfidence: 0.7,
      tailDraftConfidence: 0.6,
      dividerDraftReason: "Extracted draft from agy divider composer.",
      dividerEmptyReason: "Matched agy composer region (empty or placeholder).",
      tailDraftReason: "Extracted draft from bottom agy prompt marker.",
      noComposerReason: "No agy prompt composer found.",
    });
  },

  clearSequence: defaultClearSequence,
};
