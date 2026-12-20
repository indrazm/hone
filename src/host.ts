import type { AgentId, TerminalSnapshot } from "./types.ts";

export type HostId = "rex" | "herdr";

export interface HostTarget {
  blockId?: string;
  sessionId?: string;
}

export interface HostWriteResult {
  blockId: string;
  bracketedPaste: boolean;
  bytesWritten: number;
}

export interface LoadingIndicator {
  stop(outcome?: "success" | "error"): Promise<void>;
}

export interface TerminalHost {
  readonly id: HostId;
  captureSnapshot(target?: HostTarget): Promise<TerminalSnapshot>;
  startLoadingIndicator(options: {
    snapshot: TerminalSnapshot;
    agent: AgentId;
    originalDraft: string;
  }): Promise<LoadingIndicator>;
  writeText(options: {
    snapshot: TerminalSnapshot;
    text: string;
    agent: AgentId;
    clear?: boolean;
    submit?: boolean;
  }): Promise<HostWriteResult>;
}
