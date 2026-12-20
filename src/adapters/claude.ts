import type { AgentAdapter, ExtractOptions, TerminalSnapshot } from "../types.ts";
import { extractDividerOrTail, getProcessSignals, getTailText, splitLines } from "./helpers.ts";

const PROMPT_MARKER = /^\s*[❯>]\s?/;

export const CLAUDE_CLEAR_BYTES = "\u0005\u0015\u007f".repeat(80);

export const claudeAdapter: AgentAdapter = {
  id: "claude",
  displayName: "Claude Code",

  detect(snapshot: TerminalSnapshot): number {
    const signals = getProcessSignals(snapshot);
    let score = 0;

    if (signals.some((s) => /\bclaude\b/.test(s) || s.includes("@anthropic-ai/claude-code"))) {
      score += 0.85;
    }

    const tail = getTailText(snapshot.screenText, 12);

    if (/[❯>]\s/.test(tail) && /───/.test(tail)) score += 0.1;

    if (/bypass permissions|auto-accept|accept edits|for shortcuts/i.test(tail)) {
      score += 0.15;
    }

    return Math.min(1, score);
  },

  extract(snapshot: TerminalSnapshot, options?: ExtractOptions) {
    return extractDividerOrTail(splitLines(snapshot.screenText), PROMPT_MARKER, options, {
      dividerDraftConfidence: 0.92,
      dividerEmptyConfidence: 0.7,
      tailDraftConfidence: 0.6,
      dividerDraftReason: "Extracted draft between Claude divider rules.",
      dividerEmptyReason: "Matched Claude composer region (empty or placeholder).",
      tailDraftReason: "Extracted draft from bottom Claude prompt marker.",
      noComposerReason: "No Claude prompt composer found.",
    });
  },

  clearSequence: () => ({
    bytes: CLAUDE_CLEAR_BYTES,
    description: "Ctrl+E, Ctrl+U, Backspace x80 (clear every wrapped line)",
  }),
};
