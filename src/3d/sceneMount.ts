import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  Points,
  PointsMaterial,
  Raycaster,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  Timer,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { resolveSlotStatus } from '../lib/slotStatus';
import type { TownStore } from '../lib/townStore';
import type { SlotId, SlotStatus, TownState } from '../lib/types';
import { buildHouse, type BuiltHouse, type GlowPoint } from './assets/houseBuilder';
import { buildStreetProps } from './assets/streetProps';
import { configureTextureQuality, getGlowTexture } from './assets/textures';
import { createAmbientLife } from './assets/vehicleAndBirdAssets';
import { CameraController } from './cameraController';
import { DISTRICT_BOUNDS, LOT_GROUND_Y_UNITS, getAllSlotPlacements, type SlotPlacement } from './districtLayout';
import { MotionEngine } from './motionEngine';
import { buildRoadNetwork } from './roadNetwork';

export interface HoverInfo {
  slotId: SlotId;
  clientX: number;
  clientY: number;
}

export interface MountTownSceneOptions {
  container: HTMLElement;
  store: TownStore;
  onProgress?: (fraction: number) => void;
  onHover?: (info: HoverInfo | null) => void;
}

export interface TownSceneHandle {
  dispose(): void;
}

interface HouseEntry {
  placement: SlotPlacement;
  root: Group;
  built: BuiltHouse;
  status: SlotStatus;
  proxy: Mesh;
}

const SUN_COLOR = '#ffc68a';
const FOG_COLOR = '#e7b88f';

function skyTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#6f86ab');
  g.addColorStop(0.45, '#c9a9a0');
  g.addColorStop(0.75, '#f0bf8f');
  g.addColorStop(1, FOG_COLOR);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function createRenderer(container: HTMLElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  // three r188 folded PCFSoftShadowMap into PCFShadowMap; softness now comes from shadow.radius.
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.domElement.className = 'town-canvas';
  container.append(renderer.domElement);
  return renderer;
}

function addLighting(scene: Scene): DirectionalLight {
  scene.add(new HemisphereLight('#ffdcb4', '#4a3d33', 0.62));
  scene.add(new AmbientLight('#ffd9ad', 0.14));

  const sun = new DirectionalLight(SUN_COLOR, 3.3);
  // Low golden-hour sun from the south-west, about 25 degrees above the horizon.
  sun.position.set(-150, 88, 118);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const extent = 150;
  sun.shadow.camera.left = -extent;
  sun.shadow.camera.right = extent;
  sun.shadow.camera.top = extent;
  sun.shadow.camera.bottom = -extent;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 480;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  return sun;
}

function glowCloud(glows: GlowPoint[]): Group {
  const group = new Group();
  group.name = 'glows';
  const bySize = new Map<number, GlowPoint[]>();
  for (const glow of glows) {
    const list = bySize.get(glow.size);
    if (list) list.push(glow);
    else bySize.set(glow.size, [glow]);
  }
  const color = new Color();
  for (const [size, list] of bySize) {
    const positions: number[] = [];
    const colors: number[] = [];
    for (const g of list) {
      positions.push(g.x, g.y, g.z);
      color.set(g.color);
      colors.push(color.r, color.g, color.b);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const points = new Points(
      geometry,
      new PointsMaterial({
        size,
        map: getGlowTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        blending: AdditiveBlending,
        sizeAttenuation: true,
      }),
    );
    points.frustumCulled = false;
    group.add(points);
  }
  return group;
}

function disposeGroup(group: Group): void {
  group.traverse((node) => {
    if (node instanceof Mesh || node instanceof Points) {
      node.geometry.dispose();
    }
  });
}

export async function mountTownScene(options: MountTownSceneOptions): Promise<TownSceneHandle> {
  const { container, store, onProgress, onHover } = options;
  const renderer = createRenderer(container);
  configureTextureQuality(renderer.capabilities.getMaxAnisotropy());

  const scene = new Scene();
  scene.background = skyTexture();
  scene.fog = new Fog(FOG_COLOR, 230, 620);
  addLighting(scene);

  const camera = new PerspectiveCamera(36, container.clientWidth / Math.max(container.clientHeight, 1), 0.5, 1800);
  const cameraController = new CameraController(camera, renderer.domElement, { bounds: DISTRICT_BOUNDS });

  const network = buildRoadNetwork();
  const engine = new MotionEngine();
  const street = buildStreetProps(network);
  scene.add(street.group);
  onProgress?.(0.1);
  await yieldToBrowser();

  const houses = new Map<SlotId, HouseEntry>();
  const housesGroup = new Group();
  housesGroup.name = 'houses';
  scene.add(housesGroup);
  const hitMaterial = new MeshBasicMaterial({ visible: false });
  const proxies: Mesh[] = [];

  const placeHouse = (placement: SlotPlacement, status: SlotStatus): HouseEntry => {
    const built = buildHouse({ slotId: placement.slotId, status });
    const root = new Group();
    root.name = `lot-${placement.slotId}`;
    root.position.set(placement.x, LOT_GROUND_Y_UNITS, placement.z);
    root.rotation.y = placement.rotationY;
    root.add(built.group);
    const size = new Vector3();
    const center = new Vector3();
    built.bounds.getSize(size);
    built.bounds.getCenter(center);
    const proxy = new Mesh(new BoxGeometry(size.x, size.y, size.z), hitMaterial);
    proxy.position.copy(center);
    proxy.userData.slotId = placement.slotId;
    root.add(proxy);
    root.updateMatrixWorld(true);
    housesGroup.add(root);
    return { placement, root, built, status, proxy };
  };

  const initial = store.getState();
  const placements = getAllSlotPlacements();
  for (let i = 0; i < placements.length; i++) {
    const placement = placements[i];
    const slot = initial.slots[placement.slotId];
    const entry = placeHouse(placement, resolveSlotStatus(slot, initial.currentUserId));
    houses.set(placement.slotId, entry);
    proxies.push(entry.proxy);
    if (i % 6 === 5) {
      onProgress?.(0.1 + (0.8 * (i + 1)) / placements.length);
      await yieldToBrowser();
    }
  }

  let glows = new Group();
  const rebuildGlows = () => {
    scene.remove(glows);
    disposeGroup(glows);
    const all: GlowPoint[] = [...street.glows];
    const v = new Vector3();
    for (const entry of houses.values()) {
      for (const g of entry.built.glows) {
        v.set(g.x, g.y, g.z);
        entry.root.localToWorld(v);
        all.push({ ...g, x: v.x, y: v.y, z: v.z });
      }
    }
    glows = glowCloud(all);
    scene.add(glows);
  };
  rebuildGlows();

  const life = createAmbientLife(network, engine);
  scene.add(life.group);
  onProgress?.(1);

  // Selection feedback: a pulsing ring at the selected door, a softer one under the hovered lot,
  // and a single warm light that follows the selection (always present so shaders never recompile).
  const selectRing = new Mesh(
    new RingGeometry(1.5, 1.9, 48),
    new MeshBasicMaterial({ color: '#ffc457', transparent: true, opacity: 0.85, depthWrite: false, blending: AdditiveBlending }),
  );
  selectRing.rotation.x = -Math.PI / 2;
  selectRing.visible = false;
  const hoverRing = new Mesh(
    new RingGeometry(3.6, 4, 48),
    new MeshBasicMaterial({ color: '#fff1d6', transparent: true, opacity: 0.4, depthWrite: false, blending: AdditiveBlending }),
  );
  hoverRing.rotation.x = -Math.PI / 2;
  hoverRing.visible = false;
  const doorLight = new PointLight('#ffb35c', 0, 14, 1.6);
  scene.add(selectRing, hoverRing, doorLight);

  const doorWorld = (entry: HouseEntry) => entry.root.localToWorld(entry.built.doorLocal.clone());

  const applySelection = (state: TownState) => {
    const entry = state.selectedSlotId ? houses.get(state.selectedSlotId) : undefined;
    if (state.viewMode === 'DOOR_VIEW' && entry) {
      const door = doorWorld(entry);
      const facing = new Vector3(entry.placement.facingX, 0, entry.placement.facingZ);
      cameraController.focusDoor({ door, facing });
      selectRing.position.set(door.x + facing.x * 1.6, LOT_GROUND_Y_UNITS + 0.05, door.z + facing.z * 1.6);
      selectRing.visible = true;
      doorLight.position.set(door.x + facing.x * 2.2, door.y + 2.4, door.z + facing.z * 2.2);
      doorLight.intensity = entry.status === 'MINE' ? 26 : 16;
    } else {
      cameraController.showOverview();
      selectRing.visible = false;
      doorLight.intensity = 0;
    }
  };

  const unsubscribe = store.subscribe((state, previous) => {
    let changed = false;
    for (const [slotId, entry] of houses) {
      const slot = state.slots[slotId];
      if (slot === previous.slots[slotId]) continue;
      const status = resolveSlotStatus(slot, state.currentUserId);
      if (status === entry.status) continue;
      housesGroup.remove(entry.root);
      disposeGroup(entry.root);
      const next = placeHouse(entry.placement, status);
      houses.set(slotId, next);
      proxies[proxies.indexOf(entry.proxy)] = next.proxy;
      changed = true;
    }
    if (changed) rebuildGlows();
    if (changed || state.selectedSlotId !== previous.selectedSlotId || state.viewMode !== previous.viewMode) {
      applySelection(state);
    }
  });

  // Picking: raycast only against one invisible box per house.
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  let pointerDirty = false;
  let pointerInside = false;
  let lastClient = { x: 0, y: 0 };
  let hovered: SlotId | null = null;
  let downAt: { x: number; y: number; t: number } | null = null;

  const pick = (clientX: number, clientY: number): SlotId | null => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(proxies, false)[0];
    return (hit?.object.userData.slotId as SlotId | undefined) ?? null;
  };

  const onPointerMove = (event: PointerEvent) => {
    lastClient = { x: event.clientX, y: event.clientY };
    pointerDirty = true;
    pointerInside = true;
  };
  const onPointerLeave = () => {
    pointerInside = false;
    pointerDirty = true;
  };
  const onPointerDown = (event: PointerEvent) => {
    downAt = { x: event.clientX, y: event.clientY, t: performance.now() };
  };
  const onPointerUp = (event: PointerEvent) => {
    if (!downAt) return;
    const moved = Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y);
    const quick = performance.now() - downAt.t < 600;
    downAt = null;
    if (moved > 6 || !quick || cameraController.isTransitioning) return;
    const slotId = pick(event.clientX, event.clientY);
    if (slotId) store.selectSlot(slotId);
  };
  const canvas = renderer.domElement;
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);

  const updateHover = () => {
    const next = pointerInside && !cameraController.isTransitioning ? pick(lastClient.x, lastClient.y) : null;
    if (next !== hovered) {
      hovered = next;
      canvas.style.cursor = hovered ? 'pointer' : '';
    }
    const entry = hovered ? houses.get(hovered) : undefined;
    if (entry) {
      hoverRing.position.set(entry.root.position.x, LOT_GROUND_Y_UNITS + 0.04, entry.root.position.z);
      hoverRing.visible = hovered !== store.getState().selectedSlotId;
      onHover?.({ slotId: entry.placement.slotId, clientX: lastClient.x, clientY: lastClient.y });
    } else {
      hoverRing.visible = false;
      onHover?.(null);
    }
  };

  const resize = () => {
    const width = container.clientWidth;
    const height = Math.max(container.clientHeight, 1);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);

  const timer = new Timer();
  renderer.setAnimationLoop((time) => {
    timer.update(time);
    const dt = timer.getDelta();
    engine.tick(dt);
    cameraController.update(dt);
    if (pointerDirty) {
      pointerDirty = false;
      updateHover();
    }
    const pulse = 0.5 + 0.5 * Math.sin(engine.elapsed * 3);
    if (selectRing.visible) {
      (selectRing.material as MeshBasicMaterial).opacity = 0.45 + 0.45 * pulse;
      selectRing.scale.setScalar(1 + pulse * 0.08);
    }
    renderer.render(scene, camera);
  });

  applySelection(store.getState());

  return {
    dispose() {
      renderer.setAnimationLoop(null);
      timer.dispose();
      unsubscribe();
      resizeObserver.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      life.dispose();
      engine.clear();
      cameraController.dispose();
      disposeGroup(housesGroup);
      disposeGroup(street.group);
      disposeGroup(glows);
      renderer.dispose();
      canvas.remove();
    },
  };
}
