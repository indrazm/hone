import type { TerminalSnapshot } from "../types.ts";

export function getProcessSignals(snapshot: TerminalSnapshot): string[] {
  const signals: string[] = [];
  const fg = snapshot.process?.foreground;

  if (fg) {
    if (fg.name) signals.push(fg.name.toLowerCase());

    if (fg.argv0) signals.push(fg.argv0.toLowerCase());

    if (fg.script) signals.push(fg.script.toLowerCase());

    if (fg.invoked_path) signals.push(fg.invoked_path.toLowerCase());

    if (fg.path) signals.push(fg.path.toLowerCase());
  }

  if (snapshot.title) signals.push(snapshot.title.toLowerCase());

  return signals;
}

export function splitLines(screenText: string): string[] {
  const lines = screenText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd());
  while (lines.length > 0 && lines[lines.length - 1]!.trim() === "") {
    lines.pop();
  }
  return lines;
}

export function isDividerLine(line: string): boolean {
  const trimmed = line.trim();

  if (trimmed.length < 10) return false;

  return /^[─━═\-_╭╮╰╯┌┐└┘┬┴┼]+$/.test(trimmed);
}

export function isBoxBorderLine(line: string): boolean {
  const trimmed = line.trim();

  if (trimmed.length < 8) return false;

  return /^[╭╰┌└][─━═]+[╮╯┐┘]$/.test(trimmed);
}

export function stripBoxBorders(line: string): string {
  const trimmed = line.trim();

  if (
    (trimmed.startsWith("│") && trimmed.endsWith("│")) ||
    (trimmed.startsWith("┃") && trimmed.endsWith("┃")) ||
    (trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length > 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }

  return trimmed;
}

export function extractContextBefore(
  lines: string[],
  endIndex: number,
  maxLines = 30,
  maxChars = 4000,
): string {
  const safeEnd = Math.max(0, Math.min(endIndex, lines.length));
  const start = Math.max(0, safeEnd - maxLines);
  const chunk = lines.slice(start, safeEnd).join("\n").trim();

  if (chunk.length <= maxChars) return chunk;

  return chunk.slice(chunk.length - maxChars);
}

export function isPlaceholderText(text: string): boolean {
  const t = text.trim().toLowerCase();

  if (!t) return true;

  const known = [
    "ask anything",
    "type a message",
    "type your message",
    "send a message",
    "write a prompt",
    "enter a prompt",
    'try "',
    "help for shortcuts",
    "what should we build",
    "describe a task",
  ];
  return known.some((prefix) => t.startsWith(prefix));
}

export function extractBetweenBottomDividers(
  lines: string[],
  promptMarkerRegex: RegExp,
  maxScanFromBottom = 18,
): { startIndex: number; endIndex: number; draft: string; matched: boolean } {
  const minIndex = Math.max(0, lines.length - maxScanFromBottom);
  const dividers: number[] = [];

  for (let i = lines.length - 1; i >= minIndex; i--) {
    if (isDividerLine(lines[i]!)) {
      dividers.push(i);

      if (dividers.length === 2) break;
    }
  }

  if (dividers.length >= 2) {
    const bottomDiv = dividers[0]!;
    const topDiv = dividers[1]!;
    const inner = lines.slice(topDiv + 1, bottomDiv);
    const cleaned = extractPromptLines(inner, promptMarkerRegex);
    return {
      startIndex: topDiv,
      endIndex: bottomDiv,
      draft: cleaned,
      matched: true,
    };
  }

  if (dividers.length === 1) {
    const onlyDiv = dividers[0]!;
    const after = lines.slice(onlyDiv + 1);
    const cleaned = extractPromptLines(after, promptMarkerRegex);

    if (cleaned) {
      return {
        startIndex: onlyDiv,
        endIndex: lines.length,
        draft: cleaned,
        matched: true,
      };
    }
  }

  return { startIndex: lines.length, endIndex: lines.length, draft: "", matched: false };
}

export function extractPromptLines(rawLines: string[], markerRegex: RegExp): string {
  const nonEmpty: string[] = [];

  for (const raw of rawLines) {
    const stripped = stripBoxBorders(raw);

    if (stripped.length > 0) nonEmpty.push(stripped);
  }

  if (nonEmpty.length === 0) return "";

  const result: string[] = [];
  let started = false;

  for (const line of nonEmpty) {
    if (!started) {
      const m = line.match(markerRegex);

      if (m) {
        started = true;
        result.push(line.slice(m[0].length).trim());
      }
    } else {
      result.push(line.trim());
    }
  }

  const joined = (started ? result : nonEmpty).join("\n").trim();
  return isPlaceholderText(joined) ? "" : joined;
}

export const DEFAULT_CLEAR_BYTES = "\u0005\u0015";
