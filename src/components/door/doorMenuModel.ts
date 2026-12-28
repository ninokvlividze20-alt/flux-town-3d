import { resolveSlotStatus } from '../../lib/slotStatus';
import type { SlotRecord, SlotStatus } from '../../lib/types';

export type DoorSectionId =
  | 'profile'
  | 'connections'
  | 'chat'
  | 'interests'
  | 'business'
  | 'interior'
  | 'fluxik'
  | 'access';

/** locked: nothing shown; viewable: read-only content; editable: the owner can write. */
export type DoorAccessMode = 'locked' | 'viewable' | 'editable';

export type DoorIconName = 'user' | 'users' | 'chat' | 'heart' | 'briefcase' | 'window' | 'cube' | 'lock';

export interface DoorSection {
  id: DoorSectionId;
  label: string;
  icon: DoorIconName;
  /** Accessible name of the icon, as written in the concept. */
  iconLabel: string;
  /** Public sections are readable by visitors of an occupied house; private ones only by the owner. */
  visibility: 'public' | 'private';
}

export const DOOR_SECTIONS: readonly DoorSection[] = [
  { id: 'profile', label: 'პროფილი', icon: 'user', iconLabel: 'პროფილის ხატი', visibility: 'public' },
  { id: 'connections', label: 'კავშირები', icon: 'users', iconLabel: 'ხალხის ხატი', visibility: 'public' },
  { id: 'chat', label: 'ჩატი', icon: 'chat', iconLabel: 'ჩატის ხატი', visibility: 'public' },
  { id: 'interests', label: 'ინტერესები', icon: 'heart', iconLabel: 'გულის ხატი', visibility: 'public' },
  { id: 'business', label: 'ბიზნესი', icon: 'briefcase', iconLabel: 'პორტფელის ხატი', visibility: 'public' },
  { id: 'interior', label: 'ინტერიერი', icon: 'window', iconLabel: 'ფანჯრის/ინტერიერის ხატი', visibility: 'private' },
  { id: 'fluxik', label: 'ფლუქსიკი', icon: 'cube', iconLabel: 'კუბის/ფლუქსიკის ხატი', visibility: 'public' },
  { id: 'access', label: 'წვდომა', icon: 'lock', iconLabel: 'ბოქლომის ხატი', visibility: 'private' },
];

export const DOOR_ACCESS_LABELS: Record<DoorAccessMode, string> = {
  locked: 'დაბლოკილი',
  viewable: 'მხოლოდ ნახვა',
  editable: 'რედაქტირება',
};

export function resolveDoorAccessMode(status: SlotStatus): DoorAccessMode {
  switch (status) {
    case 'MINE':
      return 'editable';
    case 'OWNED':
      return 'viewable';
    case 'FOR_SALE':
      return 'locked';
  }
}

export function resolveSectionAccess(section: DoorSection, status: SlotStatus): DoorAccessMode {
  const houseMode = resolveDoorAccessMode(status);
  if (houseMode === 'editable') return 'editable';
  // An empty house still shows its access panel, which is where it can be bought.
  if (houseMode === 'locked') return section.id === 'access' ? 'viewable' : 'locked';
  return section.visibility === 'public' ? 'viewable' : 'locked';
}

export interface DoorMenuItem {
  section: DoorSection;
  access: DoorAccessMode;
}

export interface DoorMenuModel {
  slotId: string;
  status: SlotStatus;
  mode: DoorAccessMode;
  items: DoorMenuItem[];
}

export function buildDoorMenu(slot: SlotRecord, currentUserId: string): DoorMenuModel {
  const status = resolveSlotStatus(slot, currentUserId);
  return {
    slotId: slot.id,
    status,
    mode: resolveDoorAccessMode(status),
    items: DOOR_SECTIONS.map((section) => ({ section, access: resolveSectionAccess(section, status) })),
  };
}
