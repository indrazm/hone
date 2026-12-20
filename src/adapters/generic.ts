import type { AgentAdapter, TerminalSnapshot } from "../types.ts";
import {
  DEFAULT_CLEAR_BYTES,
  extractContextBefore,
  isPlaceholderText,
  splitLines,
} from "./helpers.ts";

const GENERIC_PROMPT = /^\s*[❯›>$%#]\s+(.+)$/;

export const genericAdapter: AgentAdapter = {
  id: "generic",
  displayName: "Generic Terminal",

  detect(): number {
    return 0.1;
  },

  extract(snapshot: TerminalSnapshot) {
    const lines = splitLines(snapshot.screenText);
    const minIndex = Math.max(0, lines.length - 10);

    for (let i = lines.length - 1; i >= minIndex; i--) {
      const m = lines[i]!.match(GENERIC_PROMPT);

      if (m) {
        const draft = m[1]!.trim();

        if (!isPlaceholderText(draft)) {
          return {
            confidence: 0.4,
            draft,
            context: extractContextBefore(lines, i),
            reason: "Extracted draft from generic terminal prompt marker.",
          };
        }
      }
    }

    return {
      confidence: 0.1,
      draft: "",
      context: extractContextBefore(lines, lines.length),
      reason: "No prompt draft detected in generic fallback.",
    };
  },

  clearSequence() {
    return {
      bytes: DEFAULT_CLEAR_BYTES,
      description: "Ctrl+E, Ctrl+U (clear line)",
    };
  },
};
