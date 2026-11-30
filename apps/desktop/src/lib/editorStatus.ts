export type EditorStatus = {
  installed: boolean;
  running: boolean;
  installing?: boolean;
  version?: string;
};

export async function readEditorStatus(): Promise<EditorStatus | null> {
  if (!("__TAURI_INTERNALS__" in window)) return null;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<EditorStatus>("editor_status");
  } catch {
    return null;
  }
}
