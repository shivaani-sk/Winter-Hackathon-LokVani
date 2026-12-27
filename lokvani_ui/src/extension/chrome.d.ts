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
