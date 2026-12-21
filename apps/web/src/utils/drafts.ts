// Unsent text survives a reload or a wrong click. Only in this tab (shared computers), gone after sending.
const PREFIX = "support-draft:";

export function loadDraft<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** `null` deletes the draft */
export function saveDraft(key: string, value: unknown) {
  try {
    if (value === null || value === "") sessionStorage.removeItem(PREFIX + key);
    else sessionStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* private window: no draft */
  }
}
