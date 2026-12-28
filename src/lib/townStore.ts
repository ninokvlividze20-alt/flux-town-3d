import { resolveSlotStatus } from './slotStatus';
import { CURRENT_USER_ID, seedTownSlots } from './seedTown';
import type { ResidentProfile, SlotId, SlotRecord, TownState } from './types';

export type TownListener = (state: TownState, previous: TownState) => void;

export interface TownStore {
  getState(): TownState;
  subscribe(listener: TownListener): () => void;
  selectSlot(slotId: SlotId): void;
  clearSelection(): void;
  /** Buys a FOR_SALE slot for the current user. Returns false if the slot is not for sale. */
  claimSlot(slotId: SlotId): boolean;
  /** Writes a section note. Only the owner (status MINE) may write; returns false otherwise. */
  updateNote(slotId: SlotId, sectionId: string, text: string): boolean;
}

interface PersistedTown {
  claimed: SlotId[];
  notes: Record<SlotId, Record<string, string>>;
}

const STORAGE_KEY = 'flux-town:v1';

function readPersisted(): PersistedTown | null {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedTown>;
    return {
      claimed: Array.isArray(parsed.claimed) ? parsed.claimed.filter((id) => typeof id === 'string') : [],
      notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {},
    };
  } catch {
    return null;
  }
}

function newOwnerProfile(): ResidentProfile {
  return {
    displayName: 'შენ',
    bio: 'ახალი მეზობელი Flux Town-ში.',
    interests: [],
    business: '',
    interiorStyle: 'ჯერ არ არის არჩეული',
    connections: 0,
    fluxScore: 100,
  };
}

export interface CreateTownStoreOptions {
  rows: number;
  cols: number;
  persist?: boolean;
}

export function createTownStore({ rows, cols, persist = true }: CreateTownStoreOptions): TownStore {
  const slots = seedTownSlots(rows, cols);
  const claimed = new Set<SlotId>();

  if (persist) {
    const saved = readPersisted();
    for (const id of saved?.claimed ?? []) {
      const slot = slots[id];
      if (slot && slot.ownerId === null) {
        slots[id] = { ...slot, ownerId: CURRENT_USER_ID, resident: newOwnerProfile() };
        claimed.add(id);
      }
    }
    for (const [id, notes] of Object.entries(saved?.notes ?? {})) {
      const slot = slots[id];
      if (slot && resolveSlotStatus(slot, CURRENT_USER_ID) === 'MINE') {
        slots[id] = { ...slot, notes: { ...notes } };
      }
    }
  }

  let state: TownState = {
    currentUserId: CURRENT_USER_ID,
    slots,
    selectedSlotId: null,
    viewMode: 'OVERVIEW',
  };
  const listeners = new Set<TownListener>();

  const save = () => {
    if (!persist) return;
    const notes: PersistedTown['notes'] = {};
    for (const slot of Object.values(state.slots)) {
      if (Object.keys(slot.notes).length > 0) notes[slot.id] = slot.notes;
    }
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify({ claimed: [...claimed], notes }));
    } catch {
      // Storage can be unavailable (private mode, quota); the town still works in memory.
    }
  };

  const setState = (next: TownState) => {
    const previous = state;
    state = next;
    for (const listener of listeners) listener(state, previous);
  };

  const patchSlot = (slotId: SlotId, patch: Partial<SlotRecord>) => {
    setState({ ...state, slots: { ...state.slots, [slotId]: { ...state.slots[slotId], ...patch } } });
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    selectSlot(slotId) {
      if (!state.slots[slotId]) return;
      if (state.selectedSlotId === slotId && state.viewMode === 'DOOR_VIEW') return;
      setState({ ...state, selectedSlotId: slotId, viewMode: 'DOOR_VIEW' });
    },
    clearSelection() {
      if (state.selectedSlotId === null && state.viewMode === 'OVERVIEW') return;
      setState({ ...state, selectedSlotId: null, viewMode: 'OVERVIEW' });
    },
    claimSlot(slotId) {
      const slot = state.slots[slotId];
      if (!slot || resolveSlotStatus(slot, state.currentUserId) !== 'FOR_SALE') return false;
      claimed.add(slotId);
      patchSlot(slotId, { ownerId: state.currentUserId, resident: newOwnerProfile() });
      save();
      return true;
    },
    updateNote(slotId, sectionId, text) {
      const slot = state.slots[slotId];
      if (!slot || resolveSlotStatus(slot, state.currentUserId) !== 'MINE') return false;
      const notes = { ...slot.notes };
      const trimmed = text.trim();
      if (trimmed) notes[sectionId] = trimmed;
      else delete notes[sectionId];
      patchSlot(slotId, { notes });
      save();
      return true;
    },
  };
}
