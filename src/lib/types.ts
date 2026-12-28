export type SlotId = string;

export type SlotStatus = 'FOR_SALE' | 'OWNED' | 'MINE';

export type ViewMode = 'OVERVIEW' | 'DOOR_VIEW';

export interface ResidentProfile {
  displayName: string;
  bio: string;
  interests: string[];
  business: string;
  interiorStyle: string;
  connections: number;
  fluxScore: number;
}

export interface SlotRecord {
  id: SlotId;
  row: number;
  col: number;
  address: string;
  ownerId: string | null;
  resident: ResidentProfile | null;
  price: number;
  /** Free-form text per door section, keyed by section id. Only the owner may write. */
  notes: Record<string, string>;
}

export interface TownState {
  currentUserId: string;
  slots: Record<SlotId, SlotRecord>;
  selectedSlotId: SlotId | null;
  viewMode: ViewMode;
}
