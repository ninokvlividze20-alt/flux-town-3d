import { MathUtils, PerspectiveCamera, TOUCH, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Rect } from './districtLayout';
import { easeInOutCubic } from './motionEngine';

export type CameraMode = 'OVERVIEW' | 'DOOR_VIEW';

export interface DoorFocus {
  /** World position of the front door (bottom center of the opening). */
  door: Vector3;
  /** Unit vector pointing out of the door toward the street. */
  facing: Vector3;
}

interface Transition {
  fromPosition: Vector3;
  fromTarget: Vector3;
  toPosition: Vector3;
  toTarget: Vector3;
  /** Flight altitude; the camera climbs to it before travelling and descends from it on arrival. */
  cruiseY: number;
  elapsed: number;
  duration: number;
}

export interface CameraControllerOptions {
  bounds: Rect;
  overviewTarget?: Vector3;
  overviewOffset?: Vector3;
}

const DOOR_VIEW_DISTANCE = 13.5;
const DOOR_VIEW_HEIGHT = 5.2;
const DOOR_VIEW_SIDE = 4.2;
/** Minimum climb above the lower end of a camera flight, enough to clear every ridge and chimney. */
const FLIGHT_CLEARANCE = 32;
/** Extra roaming margin outside district bounds so streets near edges stay reachable. */
const PAN_MARGIN = 48;

export class CameraController {
  readonly controls: OrbitControls;
  private currentMode: CameraMode = 'OVERVIEW';
  private transition: Transition | null = null;
  private readonly bounds: Rect;
  private readonly overviewPosition = new Vector3();
  private readonly overviewTarget = new Vector3();
  private readonly camera: PerspectiveCamera;
  private readonly handleControlStart: () => void;

  constructor(camera: PerspectiveCamera, domElement: HTMLElement, options: CameraControllerOptions) {
    this.camera = camera;
    this.bounds = options.bounds;
    const target = options.overviewTarget ?? new Vector3(0, 0, 0);
    const offset = options.overviewOffset ?? new Vector3(-52, 104, 100);
    this.overviewTarget.copy(target);
    this.overviewPosition.copy(target).add(offset);

    camera.position.copy(this.overviewPosition);
    camera.lookAt(target);

    this.controls = new OrbitControls(camera, domElement);
    this.controls.target.copy(target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enableRotate = true;
    this.controls.enableZoom = true;
    this.controls.screenSpacePanning = true;
    this.controls.panSpeed = 1.15;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 1.0;
    this.controls.maxPolarAngle = MathUtils.degToRad(82);
    this.controls.touches = {
      ONE: TOUCH.PAN,
      TWO: TOUCH.DOLLY_ROTATE,
    };

    // Cancel automatic camera flights immediately when the user grabs the controls.
    this.handleControlStart = () => {
      if (this.transition) {
        this.transition = null;
        this.applyModeLimits();
      }
    };
    this.controls.addEventListener('start', this.handleControlStart);

    this.applyModeLimits();
    this.controls.update();
  }

  get mode(): CameraMode {
    return this.currentMode;
  }

  get isTransitioning(): boolean {
    return this.transition !== null;
  }

  focusDoor(focus: DoorFocus, duration = 1.5): void {
    if (this.currentMode === 'OVERVIEW' && !this.transition) {
      this.overviewPosition.copy(this.camera.position);
      this.overviewTarget.copy(this.controls.target);
    }
    const facing = focus.facing.clone().setY(0).normalize();
    const side = new Vector3(facing.z, 0, -facing.x).multiplyScalar(DOOR_VIEW_SIDE);
    const toTarget = focus.door.clone().add(new Vector3(0, 2.2, 0));
    const toPosition = focus.door
      .clone()
      .addScaledVector(facing, DOOR_VIEW_DISTANCE)
      .add(side)
      .add(new Vector3(0, DOOR_VIEW_HEIGHT, 0));
    this.currentMode = 'DOOR_VIEW';
    this.startTransition(toPosition, toTarget, duration);
  }

  showOverview(duration = 1.5): void {
    if (this.currentMode === 'OVERVIEW' && !this.transition) return;
    this.currentMode = 'OVERVIEW';
    this.startTransition(this.overviewPosition.clone(), this.overviewTarget.clone(), duration);
  }

  update(dt: number): void {
    const t = this.transition;
    if (t) {
      t.elapsed += dt;
      const k = easeInOutCubic(Math.min(t.elapsed / t.duration, 1));
      const u = 1 - k;
      const h = k * k * k * (10 - 15 * k + 6 * k * k);
      this.camera.position.lerpVectors(t.fromPosition, t.toPosition, h);
      this.camera.position.y =
        t.fromPosition.y * u * u * u + t.cruiseY * 3 * u * k + t.toPosition.y * k * k * k;
      this.controls.target.lerpVectors(t.fromTarget, t.toTarget, k);
      this.camera.lookAt(this.controls.target);
      if (k >= 1) {
        this.transition = null;
        this.applyModeLimits();
      }
      return;
    }
    if (this.currentMode === 'OVERVIEW') this.clampTarget();
    this.controls.update();
  }

  dispose(): void {
    this.controls.removeEventListener('start', this.handleControlStart);
    this.controls.dispose();
  }

  private startTransition(toPosition: Vector3, toTarget: Vector3, duration: number): void {
    this.controls.minDistance = 0;
    this.controls.maxDistance = Infinity;
    const fromPosition = this.camera.position.clone();
    const travel = Math.hypot(toPosition.x - fromPosition.x, toPosition.z - fromPosition.z);
    const clearance = Math.max(FLIGHT_CLEARANCE, travel * 0.35);
    const cruiseY = Math.max(fromPosition.y, toPosition.y, Math.min(fromPosition.y, toPosition.y) + clearance);
    this.transition = {
      fromPosition,
      fromTarget: this.controls.target.clone(),
      toPosition,
      toTarget,
      cruiseY,
      elapsed: 0,
      duration: Math.max(duration, 0.01),
    };
  }

  private applyModeLimits(): void {
    if (this.currentMode === 'DOOR_VIEW') {
      this.controls.minDistance = 5;
      this.controls.maxDistance = 65;
      this.controls.enablePan = true;
    } else {
      this.controls.minDistance = 12;
      this.controls.maxDistance = 420;
      this.controls.enablePan = true;
    }
  }

  private clampTarget(): void {
    const target = this.controls.target;
    const minX = this.bounds.minX - PAN_MARGIN;
    const maxX = this.bounds.maxX + PAN_MARGIN;
    const minZ = this.bounds.minZ - PAN_MARGIN;
    const maxZ = this.bounds.maxZ + PAN_MARGIN;
    const clampedX = MathUtils.clamp(target.x, minX, maxX);
    const clampedZ = MathUtils.clamp(target.z, minZ, maxZ);
    const dx = clampedX - target.x;
    const dz = clampedZ - target.z;
    if (dx !== 0 || dz !== 0) {
      target.x = clampedX;
      target.z = clampedZ;
      this.camera.position.x += dx;
      this.camera.position.z += dz;
    }
  }
}
