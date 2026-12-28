import './style.css';
import { DoorOverlay } from './components/door/DoorOverlay';
import { GRID_COLS, GRID_ROWS } from './3d/districtLayout';
import { mountTownScene, type HoverInfo } from './3d/sceneMount';
import { SLOT_STATUS_LABELS, resolveSlotStatus } from './lib/slotStatus';
import { createTownStore } from './lib/townStore';
import type { SlotStatus, TownState } from './lib/types';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app container missing');

app.innerHTML = `
  <div class="stage" id="stage"></div>
  <header class="hud glass">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true"></span>
      <div>
        <h1>Flux Town</h1>
        <p>ევროპული უბანი · ${GRID_ROWS}×${GRID_COLS}</p>
      </div>
    </div>
    <ul class="legend" aria-label="სახლების სტატუსი">
      <li data-status="FOR_SALE"><span class="dot"></span>${SLOT_STATUS_LABELS.FOR_SALE}<b data-count="FOR_SALE">0</b></li>
      <li data-status="OWNED"><span class="dot"></span>${SLOT_STATUS_LABELS.OWNED}<b data-count="OWNED">0</b></li>
      <li data-status="MINE"><span class="dot"></span>${SLOT_STATUS_LABELS.MINE}<b data-count="MINE">0</b></li>
    </ul>
  </header>
  <button type="button" class="overview-btn glass" id="overview-btn" hidden>
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>
    უბნის ხედი
  </button>
  <p class="controls-hint glass" id="controls-hint">გადაათრიე მოსაბრუნებლად · ბორბალი მასშტაბისთვის · დააწკაპუნე სახლზე</p>
  <div class="tooltip glass" id="tooltip" hidden></div>
  <div class="loader" id="loader" role="status" aria-live="polite">
    <div class="loader-card glass">
      <span class="loader-title">უბანი შენდება…</span>
      <div class="loader-bar"><span id="loader-fill"></span></div>
      <span class="loader-sub">სახლები, ქუჩები და ბაღები იხატება</span>
    </div>
  </div>
  <div class="ui-root" id="ui-root"></div>
`;

const store = createTownStore({ rows: GRID_ROWS, cols: GRID_COLS });
if (import.meta.env.DEV) (window as unknown as { __fluxTown: typeof store }).__fluxTown = store;
const stage = document.querySelector<HTMLDivElement>('#stage')!;
const uiRoot = document.querySelector<HTMLDivElement>('#ui-root')!;
const loader = document.querySelector<HTMLDivElement>('#loader')!;
const loaderFill = document.querySelector<HTMLSpanElement>('#loader-fill')!;
const tooltip = document.querySelector<HTMLDivElement>('#tooltip')!;
const overviewBtn = document.querySelector<HTMLButtonElement>('#overview-btn')!;

overviewBtn.addEventListener('click', () => store.clearSelection());

function renderHud(state: TownState): void {
  const counts: Record<SlotStatus, number> = { FOR_SALE: 0, OWNED: 0, MINE: 0 };
  for (const slot of Object.values(state.slots)) counts[resolveSlotStatus(slot, state.currentUserId)]++;
  for (const status of Object.keys(counts) as SlotStatus[]) {
    const el = document.querySelector(`[data-count="${status}"]`);
    if (el) el.textContent = String(counts[status]);
  }
  overviewBtn.hidden = state.viewMode !== 'DOOR_VIEW';
  document.body.dataset.view = state.viewMode;
}

function renderTooltip(info: HoverInfo | null): void {
  const state = store.getState();
  if (!info || info.slotId === state.selectedSlotId) {
    tooltip.hidden = true;
    return;
  }
  const slot = state.slots[info.slotId];
  const status = resolveSlotStatus(slot, state.currentUserId);
  const who = slot.resident ? slot.resident.displayName : 'თავისუფალი';
  tooltip.innerHTML = `<strong></strong><span class="status-chip" data-status="${status}">${SLOT_STATUS_LABELS[status]}</span><small></small>`;
  tooltip.querySelector('strong')!.textContent = slot.address;
  tooltip.querySelector('small')!.textContent = who;
  tooltip.hidden = false;
  const x = Math.min(info.clientX + 16, window.innerWidth - tooltip.offsetWidth - 8);
  const y = Math.max(info.clientY - tooltip.offsetHeight - 12, 8);
  tooltip.style.transform = `translate(${x}px, ${y}px)`;
}

function showError(error: unknown): void {
  const reason = error instanceof Error ? error.message : String(error);
  loader.hidden = false;
  loader.innerHTML = `
    <div class="loader-card glass loader-card--error" role="alert">
      <span class="loader-title">3D ხედი ვერ ჩაიტვირთა</span>
      <span class="loader-sub">შენს ბრაუზერს WebGL სჭირდება. ჩართე აპარატურული აჩქარება ან სცადე სხვა ბრაუზერი.</span>
      <code></code>
      <button type="button" class="btn btn-primary" id="retry">თავიდან ცდა</button>
    </div>`;
  loader.querySelector('code')!.textContent = reason;
  loader.querySelector('#retry')?.addEventListener('click', () => window.location.reload());
}

store.subscribe((state) => renderHud(state));
renderHud(store.getState());

mountTownScene({
  container: stage,
  store,
  onProgress: (fraction) => {
    loaderFill.style.width = `${Math.round(fraction * 100)}%`;
  },
  onHover: renderTooltip,
})
  .then(() => {
    new DoorOverlay(uiRoot, store);
    loader.classList.add('loader--done');
    window.setTimeout(() => (loader.hidden = true), 600);
  })
  .catch((error: unknown) => {
    console.error(error);
    showError(error);
  });
