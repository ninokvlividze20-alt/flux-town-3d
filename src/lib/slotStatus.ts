import type { SlotRecord, SlotStatus } from './types';

export function resolveSlotStatus(slot: Pick<SlotRecord, 'ownerId'>, currentUserId: string): SlotStatus {
  if (slot.ownerId === null) return 'FOR_SALE';
  return slot.ownerId === currentUserId ? 'MINE' : 'OWNED';
}

export const SLOT_STATUS_LABELS: Record<SlotStatus, string> = {
  FOR_SALE: 'იყიდება',
  OWNED: 'დაკავებული',
  MINE: 'ჩემი',
};
