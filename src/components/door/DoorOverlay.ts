import { SLOT_STATUS_LABELS } from '../../lib/slotStatus';
import type { TownStore } from '../../lib/townStore';
import type { SlotRecord, TownState } from '../../lib/types';
import { doorIconSvg } from './doorIcons';
import {
  DOOR_ACCESS_LABELS,
  DOOR_SECTIONS,
  buildDoorMenu,
  type DoorAccessMode,
  type DoorMenuModel,
  type DoorSection,
  type DoorSectionId,
} from './doorMenuModel';

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const priceFormat = new Intl.NumberFormat('ka-GE');

function neighbours(state: TownState, slot: SlotRecord): string[] {
  const names: string[] = [];
  for (const [dr, dc] of [[0, -1], [0, 1], [1, 0], [-1, 0], [0, -2], [0, 2]]) {
    const other = state.slots[`r${slot.row + dr}c${slot.col + dc}`];
    if (other?.resident && other.ownerId !== state.currentUserId) names.push(other.resident.displayName);
  }
  return names.slice(0, 3);
}

export class DoorOverlay {
  private readonly root: HTMLElement;
  private readonly store: TownStore;
  private readonly panel: HTMLElement;
  private readonly detail: HTMLElement;
  private activeSection: DoorSectionId | null = null;
  private renderedSlotId: string | null = null;
  private readonly unsubscribe: () => void;
  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    if (event.target instanceof HTMLTextAreaElement) return;
    if (this.activeSection) {
      this.activeSection = null;
      this.render();
    } else {
      this.store.clearSelection();
    }
  };

  constructor(root: HTMLElement, store: TownStore) {
    this.root = root;
    this.store = store;
    this.detail = document.createElement('section');
    this.detail.className = 'door-detail glass';
    this.detail.setAttribute('aria-live', 'polite');
    this.panel = document.createElement('nav');
    this.panel.className = 'door-panel glass';
    this.panel.setAttribute('aria-label', 'კარის მენიუ');
    const wrap = document.createElement('div');
    wrap.className = 'door-overlay';
    wrap.append(this.detail, this.panel);
    root.append(wrap);

    this.panel.addEventListener('click', (event) => this.handlePanelClick(event));
    this.detail.addEventListener('click', (event) => this.handleDetailClick(event));
    window.addEventListener('keydown', this.onKeyDown);
    this.unsubscribe = store.subscribe(() => this.render());
    this.render();
  }

  dispose(): void {
    this.unsubscribe();
    window.removeEventListener('keydown', this.onKeyDown);
    this.root.querySelector('.door-overlay')?.remove();
  }

  private currentSlot(): SlotRecord | null {
    const state = this.store.getState();
    return state.selectedSlotId ? state.slots[state.selectedSlotId] ?? null : null;
  }

  private render(): void {
    const state = this.store.getState();
    const slot = this.currentSlot();
    if (slot?.id !== this.renderedSlotId) {
      this.activeSection = null;
      this.renderedSlotId = slot?.id ?? null;
    }
    const menu = slot ? buildDoorMenu(slot, state.currentUserId) : null;
    this.panel.innerHTML = this.panelHtml(slot, menu);
    this.panel.dataset.status = menu?.status ?? 'NONE';
    this.renderDetail(state, slot, menu);
  }

  private panelHtml(slot: SlotRecord | null, menu: DoorMenuModel | null): string {
    const head = slot && menu
      ? `<div class="door-head">
          <div class="door-head-text">
            <span class="door-title">${esc(slot.address)}</span>
            <span class="door-sub">${esc(
              slot.resident ? slot.resident.displayName : `${priceFormat.format(slot.price)} ₾`,
            )}</span>
          </div>
          <span class="status-chip" data-status="${menu.status}">${SLOT_STATUS_LABELS[menu.status]}</span>
          <button type="button" class="icon-btn" data-action="close" aria-label="უკან უბანში" title="უკან უბანში (Esc)">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
          </button>
        </div>`
      : `<div class="door-head door-head--idle">
          <span class="door-title">კარის მენიუ</span>
          <span class="door-sub">დააწკაპუნე სახლზე, რომ კართან მიხვიდე</span>
        </div>`;

    const items = menu
      ? menu.items
      : DOOR_SECTIONS.map((section) => ({ section, access: 'locked' as DoorAccessMode }));
    const tiles = items
      .map(({ section, access }) => {
        const active = this.activeSection === section.id;
        const disabled = !menu;
        return `<button type="button" class="door-tile" data-section="${section.id}" data-access="${access}"
            aria-pressed="${active}" ${disabled ? 'disabled' : ''}
            title="${esc(section.label)} · ${DOOR_ACCESS_LABELS[access]}">
            <span class="door-tile-icon">${doorIconSvg(section.icon, section.iconLabel)}</span>
            <span class="door-tile-label">${esc(section.label)}</span>
            ${access === 'locked' && menu ? '<span class="door-tile-lock" aria-hidden="true"></span>' : ''}
          </button>`;
      })
      .join('');
    return `${head}<div class="door-grid">${tiles}</div>`;
  }

  private renderDetail(state: TownState, slot: SlotRecord | null, menu: DoorMenuModel | null): void {
    const item = menu?.items.find((entry) => entry.section.id === this.activeSection);
    if (!slot || !menu || !item) {
      this.detail.hidden = true;
      this.detail.innerHTML = '';
      return;
    }
    this.detail.hidden = false;
    this.detail.dataset.access = item.access;
    const { section, access } = item;
    const body = access === 'locked' ? this.lockedHtml(menu) : this.sectionHtml(state, slot, section, menu);
    const note = slot.notes[section.id];
    const editor =
      access === 'editable' && section.id !== 'access'
        ? `<label class="note-label" for="door-note">შენი ჩანაწერი</label>
           <textarea id="door-note" class="note-input" rows="3" maxlength="400"
             placeholder="დაწერე, რაც მეზობლებმა უნდა ნახონ…">${esc(note ?? '')}</textarea>
           <div class="detail-actions">
             <button type="button" class="btn btn-primary" data-action="save-note">შენახვა</button>
           </div>`
        : access === 'viewable' && note
          ? `<blockquote class="note-view">${esc(note)}</blockquote>`
          : '';
    this.detail.innerHTML = `
      <header class="detail-head">
        <span class="detail-icon">${doorIconSvg(section.icon, section.iconLabel)}</span>
        <h2 class="detail-title">${esc(section.label)}</h2>
        <span class="access-chip" data-access="${access}">${DOOR_ACCESS_LABELS[access]}</span>
        <button type="button" class="icon-btn" data-action="close-detail" aria-label="დახურვა">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </header>
      <div class="detail-body">${body}${editor}</div>`;
  }

  private lockedHtml(menu: DoorMenuModel): string {
    const message =
      menu.status === 'FOR_SALE'
        ? 'ეს სახლი ცარიელია და იყიდება. შესაძენად გახსენი „წვდომა“.'
        : 'ეს განყოფილება მხოლოდ სახლის მეპატრონისთვისაა ხელმისაწვდომი.';
    return `<p class="detail-locked">${message}</p>`;
  }

  private sectionHtml(state: TownState, slot: SlotRecord, section: DoorSection, menu: DoorMenuModel): string {
    const r = slot.resident;
    switch (section.id) {
      case 'profile':
        return r
          ? `<p class="detail-lead">${esc(r.displayName)}</p><p>${esc(r.bio)}</p>`
          : '<p>მცხოვრები ჯერ არ არის.</p>';
      case 'connections': {
        const names = neighbours(state, slot);
        return `<p class="detail-lead">${r?.connections ?? 0} კავშირი</p>
          ${names.length ? `<ul class="chip-row">${names.map((n) => `<li class="chip">${esc(n)}</li>`).join('')}</ul>` : ''}
          <p class="muted">მეზობლები იმავე კვარტალიდან.</p>`;
      }
      case 'chat':
        return menu.mode === 'editable'
          ? '<p>შენი კარის ჩატი. სტუმრები აქ დაგიტოვებენ შეტყობინებას.</p><p class="muted">ახალი შეტყობინება არ არის.</p>'
          : `<div class="bubble">გამარჯობა! კარი ღიაა, შემოიარე ყავაზე ☕</div>
             <p class="muted">${esc(r?.displayName ?? '')} · ბოლოს აქტიური იყო დღეს</p>`;
      case 'interests':
        return r && r.interests.length
          ? `<ul class="chip-row">${r.interests.map((i) => `<li class="chip">${esc(i)}</li>`).join('')}</ul>`
          : '<p class="muted">ინტერესები ჯერ არ არის დამატებული.</p>';
      case 'business':
        return r?.business
          ? `<p class="detail-lead">${esc(r.business)}</p><p class="muted">${esc(slot.address)}</p>`
          : '<p class="muted">ბიზნესი ჯერ არ არის რეგისტრირებული.</p>';
      case 'interior':
        return `<p class="detail-lead">${esc(r?.interiorStyle ?? '')}</p><p class="muted">ინტერიერი ჩანს მხოლოდ შენთვის.</p>`;
      case 'fluxik': {
        const score = r?.fluxScore ?? 0;
        const pct = Math.min(100, Math.round((score / 1000) * 100));
        return `<p class="detail-lead">${score} ფლუქსიკი</p>
          <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="1000" aria-valuenow="${score}"><span style="width:${pct}%"></span></div>
          <p class="muted">დონე ${1 + Math.floor(score / 200)} · უბნის აქტივობის ქულა</p>`;
      }
      case 'access':
        if (menu.status === 'FOR_SALE') {
          return `<p class="detail-lead">${priceFormat.format(slot.price)} ₾</p>
            <p>სახლი თავისუფალია. შეძენის შემდეგ ყველა განყოფილება შენთვის რედაქტირებადი გახდება.</p>
            <div class="detail-actions"><button type="button" class="btn btn-gold" data-action="claim">სახლის შეძენა</button></div>`;
        }
        return `<p>ეს შენი სახლია. საჯარო განყოფილებებს მეზობლები ხედავენ, დახურულს მხოლოდ შენ.</p>
          <ul class="access-list">${DOOR_SECTIONS.map(
            (s) => `<li><span>${esc(s.label)}</span><span class="muted">${s.visibility === 'public' ? 'საჯარო' : 'დახურული'}</span></li>`,
          ).join('')}</ul>`;
    }
  }

  private handlePanelClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target.closest('[data-action="close"]')) {
      this.store.clearSelection();
      return;
    }
    const tile = target.closest<HTMLButtonElement>('.door-tile');
    if (!tile || tile.disabled) return;
    const id = tile.dataset.section as DoorSectionId;
    this.activeSection = this.activeSection === id ? null : id;
    this.render();
    if (this.activeSection) this.detail.querySelector<HTMLTextAreaElement>('.note-input')?.focus();
  }

  private handleDetailClick(event: MouseEvent): void {
    const action = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
    const slot = this.currentSlot();
    if (!action || !slot) return;
    if (action === 'close-detail') {
      this.activeSection = null;
      this.render();
    } else if (action === 'claim') {
      this.store.claimSlot(slot.id);
    } else if (action === 'save-note' && this.activeSection) {
      const text = this.detail.querySelector<HTMLTextAreaElement>('.note-input')?.value ?? '';
      if (this.store.updateNote(slot.id, this.activeSection, text)) this.flashSaved();
    }
  }

  private flashSaved(): void {
    const button = this.detail.querySelector<HTMLButtonElement>('[data-action="save-note"]');
    if (!button) return;
    button.textContent = 'შენახულია ✓';
    button.disabled = true;
    window.setTimeout(() => {
      button.textContent = 'შენახვა';
      button.disabled = false;
    }, 1400);
  }
}
