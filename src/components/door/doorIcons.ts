import type { DoorIconName } from './doorMenuModel';

const SOLID = 'fill="currentColor" stroke="none"';

const PATHS: Record<DoorIconName, string> = {
  user: `<circle cx="12" cy="7.5" r="4.2" ${SOLID}/><path d="M3.8 21c.3-4.6 3.8-7.4 8.2-7.4s7.9 2.8 8.2 7.4z" ${SOLID}/>`,
  users:
    `<circle cx="8.6" cy="8" r="3.4" ${SOLID}/><path d="M2 20c.3-3.8 3-6 6.6-6s6.3 2.2 6.6 6z" ${SOLID}/>` +
    `<circle cx="16.4" cy="8.6" r="2.8" ${SOLID}/><path d="M15.9 13.7c3.4.1 5.8 2.3 6.1 5.8h-5.1c-.2-2.3-1.2-4.2-2.8-5.5.5-.2 1.1-.3 1.8-.3z" ${SOLID}/>`,
  chat:
    `<path d="M4.5 4h15A2.5 2.5 0 0 1 22 6.5v8.5a2.5 2.5 0 0 1-2.5 2.5H11l-5.2 3.8v-3.8H4.5A2.5 2.5 0 0 1 2 15V6.5A2.5 2.5 0 0 1 4.5 4z" ${SOLID}/>` +
    '<circle cx="8" cy="10.8" r="1.1" fill="rgba(20,24,40,.75)" stroke="none"/>' +
    '<circle cx="12" cy="10.8" r="1.1" fill="rgba(20,24,40,.75)" stroke="none"/>' +
    '<circle cx="16" cy="10.8" r="1.1" fill="rgba(20,24,40,.75)" stroke="none"/>',
  heart: `<path d="M12 21s-8.8-5.3-8.8-11.6A4.9 4.9 0 0 1 12 6.6a4.9 4.9 0 0 1 8.8 2.8C20.8 15.7 12 21 12 21z" ${SOLID}/>`,
  briefcase:
    `<path d="M9 6V4.8A1.8 1.8 0 0 1 10.8 3h2.4A1.8 1.8 0 0 1 15 4.8V6" />` +
    `<path d="M4.5 6.5h15A2.5 2.5 0 0 1 22 9v3.2H2V9a2.5 2.5 0 0 1 2.5-2.5zM2 13.6h8.5v1.6h3v-1.6H22v4.9a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 18.5z" ${SOLID}/>`,
  window:
    '<rect x="3.5" y="3.5" width="17" height="17" rx="1.8"/>' +
    `<rect x="6" y="6" width="5" height="5" rx=".6" ${SOLID}/><rect x="13" y="6" width="5" height="5" rx=".6" ${SOLID}/>` +
    `<rect x="6" y="13" width="5" height="5" rx=".6" ${SOLID}/><rect x="13" y="13" width="5" height="5" rx=".6" ${SOLID}/>`,
  cube: '<path d="M12 2.6 20.6 7.4v9.2L12 21.4l-8.6-4.8V7.4z"/><path d="M3.4 7.4 12 12.2l8.6-4.8M12 12.2v9.2"/>',
  lock:
    '<path d="M7.5 10.5V7.6a4.5 4.5 0 0 1 9 0v2.9"/>' +
    `<path d="M5.5 10h13a1.8 1.8 0 0 1 1.8 1.8v7.4A1.8 1.8 0 0 1 18.5 21h-13a1.8 1.8 0 0 1-1.8-1.8v-7.4A1.8 1.8 0 0 1 5.5 10z" ${SOLID}/>` +
    '<circle cx="12" cy="15.4" r="1.5" fill="rgba(20,24,40,.75)" stroke="none"/>',
};

export function doorIconSvg(name: DoorIconName, label: string): string {
  return (
    `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" ` +
    `stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${label}">${PATHS[name]}</svg>`
  );
}
