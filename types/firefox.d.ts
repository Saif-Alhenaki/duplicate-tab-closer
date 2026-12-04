// Firefox-only APIs that @types/chrome does not describe. Global ambient declarations: no import/export here.
// (`declare var browser` is left out on purpose: @types/chrome already declares it.)

declare namespace chrome.tabs {
  interface Tab {
    /** Firefox only: the container (contextual identity) the tab belongs to. */
    cookieStoreId?: string;
    /** Firefox only: hidden by a tab-group extension. */
    hidden?: boolean;
  }
  interface CreateProperties {
    /** Firefox only: open the tab in this container. */
    cookieStoreId?: string;
  }
}

declare namespace chrome.commands {
  /** Firefox only: changes the shortcut or description of a command. */
  function update(detail: { name: string; shortcut?: string | null; description?: string }): Promise<void>;
  /** Firefox only: resets a command to the shortcut set in the manifest. */
  function reset(name: string): Promise<void>;
  /** Firefox only: opens the browser's shortcut settings page. */
  function openShortcutSettings(): Promise<void>;
}

/** Chrome service worker only: loads scripts into the worker. */
declare function importScripts(...urls: string[]): void;
