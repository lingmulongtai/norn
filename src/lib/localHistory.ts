export interface SavedIdentity {
  responseId: string;
  name: string;
  updatedAt: string;
}

const IDENTITY_PREFIX = 'norn_my_resp_v1:';

export function getSavedIdentity(eventId: string): SavedIdentity | null {
  try {
    const raw = window.localStorage.getItem(`${IDENTITY_PREFIX}${eventId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedIdentity>;
    if (parsed.responseId && parsed.name) {
      return {
        responseId: parsed.responseId,
        name: parsed.name,
        updatedAt: parsed.updatedAt ?? '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setSavedIdentity(eventId: string, identity: SavedIdentity): void {
  try {
    window.localStorage.setItem(`${IDENTITY_PREFIX}${eventId}`, JSON.stringify(identity));
  } catch {
    // ignore storage quota errors
  }
}

export function clearSavedIdentity(eventId: string): void {
  try {
    window.localStorage.removeItem(`${IDENTITY_PREFIX}${eventId}`);
  } catch {
    // ignore
  }
}
