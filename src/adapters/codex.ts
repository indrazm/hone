import type { AgentAdapter, ExtractOptions, TerminalSnapshot } from "../types.ts";
import {
  defaultClearSequence,
  extractBetweenBoxBorders,
  extractContextBefore,
  extractDividerOrTail,
  getProcessSignals,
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

  extract(snapshot: TerminalSnapshot, options?: ExtractOptions) {
    const lines = splitLines(snapshot.screenText);
    const boxed = extractBetweenBoxBorders(lines, PROMPT_MARKER, 18);

    if (boxed.matched) {
      return {
        confidence: boxed.draft ? 0.92 : 0.72,
        draft: boxed.draft,
        context: extractContextBefore(lines, boxed.startIndex, options),
        reason: boxed.draft
          ? "Extracted draft from Codex boxed composer."
          : "Matched Codex boxed composer (empty or placeholder).",
      };
    }

    return extractDividerOrTail(lines, PROMPT_MARKER, options, {
      dividerDraftConfidence: 0.85,
      dividerEmptyConfidence: 0.65,
      tailDraftConfidence: 0.55,
      dividerDraftReason: "Extracted draft between Codex divider rules.",
      dividerEmptyReason: "Matched Codex composer region (empty or placeholder).",
      tailDraftReason: "Extracted draft from bottom Codex prompt marker.",
      noComposerReason: "No Codex prompt composer found.",
    });
  },

  clearSequence: defaultClearSequence,
};
