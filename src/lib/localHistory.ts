export interface SavedIdentity {
  responseId: string;
  name: string;
  editToken?: string;
  updatedAt: string;
}

export type TrackedRole = 'creator' | 'participant';

export interface TrackedEventEntry {
  id: string;
  role: TrackedRole;
  creatorToken?: string;
  hidden?: boolean;
  addedAt: string;
  lastVisitedAt: string;
}

const IDENTITY_PREFIX = 'norn_my_resp_v1:';
const TRACKED_EVENTS_KEY = 'norn_my_events_v1';
const LAST_NAME_KEY = 'norn_last_name_v1';

export function getLastDisplayName(): string {
  try {
    return window.localStorage.getItem(LAST_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setLastDisplayName(name: string): void {
  try {
    const trimmed = name.trim().slice(0, 32);
    if (trimmed) window.localStorage.setItem(LAST_NAME_KEY, trimmed);
  } catch {
    // ignore
  }
}

export function getSavedIdentity(eventId: string): SavedIdentity | null {
  try {
    const raw = window.localStorage.getItem(`${IDENTITY_PREFIX}${eventId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedIdentity>;
    if (parsed.responseId && (parsed.name || parsed.editToken)) {
      return {
        responseId: parsed.responseId,
        name: parsed.name ?? '',
        editToken: parsed.editToken,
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
    const existing = getSavedIdentity(eventId);
    const merged: SavedIdentity = {
      responseId: identity.responseId,
      name: identity.name || existing?.name || '',
      editToken: identity.editToken ?? (existing?.responseId === identity.responseId ? existing.editToken : undefined),
      updatedAt: identity.updatedAt,
    };
    window.localStorage.setItem(`${IDENTITY_PREFIX}${eventId}`, JSON.stringify(merged));
    if (merged.name) setLastDisplayName(merged.name);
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

function readAllTracked(): TrackedEventEntry[] {
  try {
    const raw = window.localStorage.getItem(TRACKED_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TrackedEventEntry =>
        Boolean(
          item &&
            typeof item.id === 'string' &&
            (item.role === 'creator' || item.role === 'participant'),
        ),
    );
  } catch {
    return [];
  }
}

function writeAllTracked(entries: TrackedEventEntry[]): void {
  try {
    window.localStorage.setItem(TRACKED_EVENTS_KEY, JSON.stringify(entries.slice(0, 60)));
  } catch {
    // ignore storage quota errors
  }
}

export function getVisibleTrackedEvents(): TrackedEventEntry[] {
  return readAllTracked()
    .filter((e) => !e.hidden)
    .sort((a, b) => b.lastVisitedAt.localeCompare(a.lastVisitedAt));
}

export function getTrackedEvent(id: string): TrackedEventEntry | null {
  return readAllTracked().find((e) => e.id === id) ?? null;
}

export function trackCreatedEvent(id: string, creatorToken: string): void {
  const now = new Date().toISOString();
  const list = readAllTracked().filter((e) => e.id !== id);
  list.unshift({
    id,
    role: 'creator',
    creatorToken,
    hidden: false,
    addedAt: now,
    lastVisitedAt: now,
  });
  writeAllTracked(list);
}

/** Claim organizer role on another device via shareable #manage=<token> link */
export function claimCreatorAccess(id: string, creatorToken: string): void {
  trackCreatedEvent(id, creatorToken);
}

export function trackVisitedEvent(id: string): void {
  const now = new Date().toISOString();
  const list = readAllTracked();
  const existing = list.find((e) => e.id === id);
  if (existing) {
    existing.hidden = false;
    existing.lastVisitedAt = now;
    writeAllTracked(list);
    return;
  }
  list.unshift({
    id,
    role: 'participant',
    hidden: false,
    addedAt: now,
    lastVisitedAt: now,
  });
  writeAllTracked(list);
}

export function hideTrackedEvent(id: string): void {
  const list = readAllTracked();
  const target = list.find((e) => e.id === id);
  if (!target) return;
  target.hidden = true;
  writeAllTracked(list);
}

export function removeTrackedEvent(id: string): void {
  const list = readAllTracked().filter((e) => e.id !== id);
  writeAllTracked(list);
  clearSavedIdentity(id);
}

export function pruneMissingTrackedEvents(
  requestedIds: string[],
  existingIds: Set<string>,
): void {
  const missing = new Set(requestedIds.filter((id) => !existingIds.has(id)));
  if (missing.size === 0) return;
  const list = readAllTracked().filter((e) => !missing.has(e.id));
  writeAllTracked(list);
}
