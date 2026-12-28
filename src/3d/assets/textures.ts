import { CanvasTexture, NoColorSpace, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import { createRng, type Rng } from '../../lib/random';

/**
 * Procedural canvas textures. Geometry UVs in this project are in meters, so each texture's
 * repeat is 1 / (meters covered by one tile).
 */
export type SurfaceKind =
  | 'brickRed'
  | 'brickBrown'
  | 'stone'
  | 'stuccoCream'
  | 'stuccoOchre'
  | 'stuccoPeach'
  | 'roofTerracotta'
  | 'roofSlate'
  | 'asphalt'
  | 'pavers'
  | 'grass'
  | 'gravel'
  | 'wood';

export interface SurfaceTextures {
  map: Texture;
  bumpMap?: Texture;
}

let maxAnisotropy = 4;

/** Called once by the scene with renderer.capabilities.getMaxAnisotropy(). */
export function configureTextureQuality(anisotropy: number): void {
  maxAnisotropy = Math.max(1, Math.min(anisotropy, 8));
}

type Ctx = CanvasRenderingContext2D;

function makeCanvas(size: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  return [canvas, ctx];
}

function hsl(h: number, s: number, l: number): string {
  return `hsl(${h.toFixed(1)}, ${s.toFixed(1)}%, ${l.toFixed(1)}%)`;
}

function speckle(ctx: Ctx, size: number, rng: Rng, amount: number, strength: number): void {
  const image = ctx.getImageData(0, 0, size, size);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    if (rng() > amount) continue;
    const delta = (rng() - 0.5) * strength;
    data[i] = Math.max(0, Math.min(255, data[i] + delta));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + delta));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + delta));
  }
  ctx.putImageData(image, 0, 0);
}

function blotches(ctx: Ctx, size: number, rng: Rng, count: number, color: string, alpha: number): void {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = size * (0.05 + rng() * 0.18);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha * (0.4 + rng() * 0.6);
    ctx.fillStyle = g;
    // Draw wrapped copies so the blotches tile seamlessly.
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function finish(canvas: HTMLCanvasElement, metersPerTile: number, color: boolean): Texture {
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(1 / metersPerTile, 1 / metersPerTile);
  texture.anisotropy = maxAnisotropy;
  texture.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  return texture;
}

function brick(rng: Rng, hue: number, sat: number, light: number): SurfaceTextures {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const [bumpCanvas, bump] = makeCanvas(size);
  const rows = 16;
  const perRow = 6;
  const rowH = size / rows;
  const brickW = size / perRow;
  const mortar = 2;
  ctx.fillStyle = hsl(36, 22, 70);
  ctx.fillRect(0, 0, size, size);
  bump.fillStyle = '#202020';
  bump.fillRect(0, 0, size, size);
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : brickW / 2;
    for (let c = -1; c <= perRow; c++) {
      const x = c * brickW + offset;
      const y = r * rowH;
      const l = light + (rng() - 0.5) * 12;
      ctx.fillStyle = hsl(hue + (rng() - 0.5) * 8, sat + (rng() - 0.5) * 10, l);
      ctx.fillRect(x + mortar / 2, y + mortar / 2, brickW - mortar, rowH - mortar);
      if (rng() < 0.25) {
        ctx.fillStyle = `rgba(30,15,10,${0.08 + rng() * 0.12})`;
        ctx.fillRect(x + mortar / 2, y + mortar / 2, brickW - mortar, (rowH - mortar) * 0.5);
      }
      const b = 190 + Math.floor(rng() * 50);
      bump.fillStyle = `rgb(${b},${b},${b})`;
      bump.fillRect(x + mortar / 2, y + mortar / 2, brickW - mortar, rowH - mortar);
    }
  }
  speckle(ctx, size, rng, 0.5, 28);
  blotches(ctx, size, rng, 6, 'rgba(40,20,10,1)', 0.08);
  return { map: finish(canvas, 1.3, true), bumpMap: finish(bumpCanvas, 1.3, false) };
}

function stone(rng: Rng): SurfaceTextures {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const [bumpCanvas, bump] = makeCanvas(size);
  ctx.fillStyle = hsl(35, 10, 48);
  ctx.fillRect(0, 0, size, size);
  bump.fillStyle = '#1a1a1a';
  bump.fillRect(0, 0, size, size);
  let y = 0;
  const rowHeights = [40, 28, 36, 32, 44, 28, 48];
  let ri = 0;
  while (y < size) {
    const h = Math.min(rowHeights[ri++ % rowHeights.length], size - y);
    let x = -rng() * 40;
    while (x < size) {
      const w = 44 + rng() * 56;
      const l = 64 + (rng() - 0.5) * 14;
      ctx.fillStyle = hsl(34 + (rng() - 0.5) * 10, 12 + rng() * 10, l);
      ctx.fillRect(x + 2, y + 2, w - 3, h - 3);
      const b = 170 + Math.floor(rng() * 70);
      bump.fillStyle = `rgb(${b},${b},${b})`;
      bump.fillRect(x + 2, y + 2, w - 3, h - 3);
      if (x + w > size) {
        ctx.fillRect(x - size + 2, y + 2, w - 3, h - 3);
        bump.fillRect(x - size + 2, y + 2, w - 3, h - 3);
      }
      x += w;
    }
    y += h;
  }
  speckle(ctx, size, rng, 0.7, 30);
  blotches(ctx, size, rng, 8, 'rgba(60,50,40,1)', 0.1);
  return { map: finish(canvas, 2.2, true), bumpMap: finish(bumpCanvas, 2.2, false) };
}

function stucco(rng: Rng, hue: number, sat: number, light: number): SurfaceTextures {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = hsl(hue, sat, light);
  ctx.fillRect(0, 0, size, size);
  blotches(ctx, size, rng, 14, hsl(hue, sat + 6, light - 10), 0.12);
  blotches(ctx, size, rng, 10, 'rgba(255,250,240,1)', 0.12);
  speckle(ctx, size, rng, 0.9, 16);
  const map = finish(canvas, 3, true);
  return { map, bumpMap: finish(canvas, 3, false) };
}

function roofTiles(rng: Rng, palette: 'terracotta' | 'slate'): SurfaceTextures {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const [bumpCanvas, bump] = makeCanvas(size);
  const rows = palette === 'terracotta' ? 8 : 10;
  const perRow = palette === 'terracotta' ? 8 : 7;
  const rowH = size / rows;
  const tileW = size / perRow;
  ctx.fillStyle = palette === 'terracotta' ? '#5a2414' : '#262b33';
  ctx.fillRect(0, 0, size, size);
  bump.fillStyle = '#000';
  bump.fillRect(0, 0, size, size);
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : tileW / 2;
    // Canvas v grows downward; the eave is at v = 0, so the row's lower edge is its visible lip.
    const y = r * rowH;
    for (let c = -1; c <= perRow; c++) {
      const x = c * tileW + offset;
      if (palette === 'terracotta') {
        const hue = 14 + (rng() - 0.5) * 10;
        const light = 42 + (rng() - 0.5) * 12;
        const g = ctx.createLinearGradient(x, 0, x + tileW, 0);
        g.addColorStop(0, hsl(hue, 58, light - 12));
        g.addColorStop(0.45, hsl(hue + 3, 62, light + 6));
        g.addColorStop(1, hsl(hue, 58, light - 14));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x + 1, y);
        ctx.lineTo(x + tileW - 1, y);
        ctx.lineTo(x + tileW - 1, y + rowH - 4);
        ctx.quadraticCurveTo(x + tileW / 2, y + rowH + 3, x + 1, y + rowH - 4);
        ctx.closePath();
        ctx.fill();
        const bg = bump.createLinearGradient(x, 0, x + tileW, 0);
        bg.addColorStop(0, '#444');
        bg.addColorStop(0.5, '#eee');
        bg.addColorStop(1, '#444');
        bump.fillStyle = bg;
        bump.fillRect(x + 1, y, tileW - 2, rowH - 2);
      } else {
        const light = 26 + (rng() - 0.5) * 10;
        ctx.fillStyle = hsl(215 + (rng() - 0.5) * 16, 10 + rng() * 8, light);
        ctx.fillRect(x + 1.5, y + 1, tileW - 3, rowH - 2);
        const b = 160 + Math.floor(rng() * 80);
        bump.fillStyle = `rgb(${b},${b},${b})`;
        bump.fillRect(x + 1.5, y + 1, tileW - 3, rowH - 2);
      }
      // Shadow cast by the course above onto this tile.
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, y + rowH - 3, tileW, 3);
    }
  }
  speckle(ctx, size, rng, 0.6, 22);
  blotches(ctx, size, rng, 6, palette === 'terracotta' ? 'rgba(70,60,40,1)' : 'rgba(120,130,120,1)', 0.12);
  const meters = palette === 'terracotta' ? 2.4 : 2.2;
  return { map: finish(canvas, meters, true), bumpMap: finish(bumpCanvas, meters, false) };
}

function asphalt(rng: Rng): SurfaceTextures {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = '#3b3d42';
  ctx.fillRect(0, 0, size, size);
  blotches(ctx, size, rng, 16, 'rgba(20,22,26,1)', 0.18);
  blotches(ctx, size, rng, 8, 'rgba(110,105,100,1)', 0.08);
  speckle(ctx, size, rng, 0.95, 34);
  const map = finish(canvas, 6, true);
  return { map, bumpMap: finish(canvas, 6, false) };
}

function pavers(rng: Rng): SurfaceTextures {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const [bumpCanvas, bump] = makeCanvas(size);
  ctx.fillStyle = '#8f8a82';
  ctx.fillRect(0, 0, size, size);
  bump.fillStyle = '#222';
  bump.fillRect(0, 0, size, size);
  const n = 4;
  const s = size / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const l = 70 + (rng() - 0.5) * 8;
      ctx.fillStyle = hsl(36, 8, l);
      ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
      bump.fillStyle = '#ddd';
      bump.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
    }
  }
  speckle(ctx, size, rng, 0.8, 18);
  blotches(ctx, size, rng, 6, 'rgba(70,65,60,1)', 0.1);
  return { map: finish(canvas, 2.4, true), bumpMap: finish(bumpCanvas, 2.4, false) };
}

function grass(rng: Rng): SurfaceTextures {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = hsl(88, 34, 32);
  ctx.fillRect(0, 0, size, size);
  blotches(ctx, size, rng, 18, hsl(78, 40, 40), 0.35);
  blotches(ctx, size, rng, 12, hsl(100, 36, 22), 0.3);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = hsl(80 + rng() * 30, 30 + rng() * 25, 24 + rng() * 22);
    ctx.fillRect(rng() * size, rng() * size, 1, 2 + rng() * 3);
  }
  const map = finish(canvas, 4, true);
  return { map, bumpMap: finish(canvas, 4, false) };
}

function gravel(rng: Rng): SurfaceTextures {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = '#b3a58e';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const r = 2 + rng() * 5;
    ctx.fillStyle = hsl(34 + (rng() - 0.5) * 14, 14 + rng() * 14, 52 + (rng() - 0.5) * 24);
    ctx.beginPath();
    ctx.ellipse(rng() * size, rng() * size, r, r * (0.6 + rng() * 0.4), rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = finish(canvas, 1.6, true);
  return { map, bumpMap: finish(canvas, 1.6, false) };
}

function wood(rng: Rng): SurfaceTextures {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  ctx.fillStyle = '#d8d0c4';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 160; i++) {
    const x = rng() * size;
    ctx.strokeStyle = `rgba(80,60,40,${0.05 + rng() * 0.12})`;
    ctx.lineWidth = 0.5 + rng() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rng() - 0.5) * 6, size / 3, x + (rng() - 0.5) * 6, (2 * size) / 3, x, size);
    ctx.stroke();
  }
  return { map: finish(canvas, 1, true) };
}

const cache = new Map<SurfaceKind, SurfaceTextures>();

export function getSurfaceTextures(kind: SurfaceKind): SurfaceTextures {
  const cached = cache.get(kind);
  if (cached) return cached;
  const rng = createRng(kind.length * 7919 + kind.charCodeAt(0) * 31 + kind.charCodeAt(kind.length - 1));
  let result: SurfaceTextures;
  switch (kind) {
    case 'brickRed':
      result = brick(rng, 10, 46, 40);
      break;
    case 'brickBrown':
      result = brick(rng, 20, 34, 34);
      break;
    case 'stone':
      result = stone(rng);
      break;
    case 'stuccoCream':
      result = stucco(rng, 42, 48, 84);
      break;
    case 'stuccoOchre':
      result = stucco(rng, 36, 58, 64);
      break;
    case 'stuccoPeach':
      result = stucco(rng, 24, 52, 74);
      break;
    case 'roofTerracotta':
      result = roofTiles(rng, 'terracotta');
      break;
    case 'roofSlate':
      result = roofTiles(rng, 'slate');
      break;
    case 'asphalt':
      result = asphalt(rng);
      break;
    case 'pavers':
      result = pavers(rng);
      break;
    case 'grass':
      result = grass(rng);
      break;
    case 'gravel':
      result = gravel(rng);
      break;
    case 'wood':
      result = wood(rng);
      break;
  }
  cache.set(kind, result);
  return result;
}

/** Soft radial sprite used for lamp and lantern glows. */
let glowTexture: Texture | null = null;
export function getGlowTexture(): Texture {
  if (glowTexture) return glowTexture;
  const [canvas, ctx] = makeCanvas(64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  glowTexture = new CanvasTexture(canvas);
  glowTexture.colorSpace = SRGBColorSpace;
  return glowTexture;
}

/** Text label texture (signs, banners). */
export function makeLabelTexture(
  text: string,
  options: { width: number; height: number; background: string; color: string; font: string; border?: string },
): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = options.width;
  canvas.height = options.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  ctx.fillStyle = options.background;
  ctx.fillRect(0, 0, options.width, options.height);
  if (options.border) {
    ctx.strokeStyle = options.border;
    ctx.lineWidth = Math.max(2, options.height * 0.06);
    ctx.strokeRect(ctx.lineWidth, ctx.lineWidth, options.width - ctx.lineWidth * 2, options.height - ctx.lineWidth * 2);
  }
  ctx.fillStyle = options.color;
  ctx.font = options.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, options.width / 2, options.height / 2 + 2, options.width * 0.9);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  return texture;
}
