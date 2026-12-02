import type { FilePickerOpenArgs, FilesystemLocation } from "@edenapp/types";

export interface FilePickerCaller {
  appId?: string;
  webContentsId?: number;
}

export interface FilePickerRequest {
  requestId: string;
  allowedVolumes?: string[];
  mode: "open" | "save";
  opener: { appId: string; viewId: number };
}

/** A busy open waiting for the operator to force it open. */
export interface FilePickerWaitingRequest {
  requestId: string;
  args: FilePickerOpenArgs & { initialLocation: FilesystemLocation };
  opener: FilePickerRequest["opener"];
  noticeId: string;
}
