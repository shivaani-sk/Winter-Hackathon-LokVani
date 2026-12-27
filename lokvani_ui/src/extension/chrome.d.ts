declare namespace chrome.runtime {
  function sendMessage(message: unknown): Promise<unknown>;
  const onMessage: {
    addListener(
      callback: (
        message: { type: "LOKVANI_OPEN_WIDGET" | "LOKVANI_TOGGLE_WIDGET" | "LOKVANI_CLOSE_WIDGET" }
      ) => void
    ): void;
  };
}
declare namespace chrome.storage {
  const local: {
    get(keys: string | string[] | null): Promise<Record<string, unknown>>;
    set(items: Record<string, unknown>): Promise<void>;
    remove(keys: string | string[]): Promise<void>;
  };
  type Listener = (changes: Record<string, { newValue?: unknown }>, areaName: string) => void;
  const onChanged: { addListener(cb: Listener): void; removeListener(cb: Listener): void };
}
