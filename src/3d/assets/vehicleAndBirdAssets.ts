import { DoubleSide, Group, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { createRng, range, type Rng } from '../../lib/random';
import { CURB_HEIGHT_UNITS, DISTRICT_BOUNDS } from '../districtLayout';
import { createPath, samplePath, type MotionEngine, type PolylinePath } from '../motionEngine';
import type { Point2, RoadNetwork } from '../roadNetwork';
import { blobGeometry, boxGeometry } from './geometry';
import { createCarModel, createPedestrianModel, randomCarColor } from './streetProps';

export interface AmbientLife {
  group: Group;
  dispose(): void;
}

interface PathFollower {
  object: Object3D;
  path: PolylinePath;
  distance: number;
  speed: number;
  y: number;
  bob: number;
  phase: number;
}

function followerAgent(f: PathFollower) {
  return {
    update(dt: number, elapsed: number) {
      f.distance += f.speed * dt;
      const s = samplePath(f.path, f.distance, 2.4);
      f.object.position.set(s.x, f.y + Math.abs(Math.sin(elapsed * 7 + f.phase)) * f.bob, s.z);
      f.object.rotation.y = f.speed >= 0 ? s.heading : s.heading + Math.PI;
    },
  };
}

function insetLoop(loop: Point2[], inset: number): Point2[] {
  const cx = loop.reduce((sum, p) => sum + p.x, 0) / loop.length;
  const cz = loop.reduce((sum, p) => sum + p.z, 0) / loop.length;
  return loop.map((p) => ({ x: p.x + Math.sign(cx - p.x) * inset, z: p.z + Math.sign(cz - p.z) * inset }));
}

function spawnCars(network: RoadNetwork, engine: MotionEngine, rng: Rng, group: Group, stops: Array<() => void>) {
  network.vehicleLoops.forEach((loop, index) => {
    const path = createPath(loop, true);
    const outer = index === network.vehicleLoops.length - 1;
    const count = outer ? 6 : 1 + Math.floor(rng() * 2);
    const speed = range(rng, 6.5, 9.5);
    const start = rng() * path.length;
    for (let i = 0; i < count; i++) {
      const car = createCarModel(randomCarColor(rng));
      group.add(car);
      const follower: PathFollower = {
        object: car,
        path,
        distance: start + (i * path.length) / count,
        speed,
        y: 0,
        bob: 0,
        phase: 0,
      };
      stops.push(engine.add(followerAgent(follower)));
    }
  });
}

function spawnWalkers(network: RoadNetwork, engine: MotionEngine, rng: Rng, group: Group, stops: Array<() => void>) {
  for (const loop of network.sidewalkLoops) {
    const walkers = 3 + Math.floor(rng() * 2);
    for (let i = 0; i < walkers; i++) {
      const lateral = range(rng, -0.35, 0.45);
      const path = createPath(insetLoop(loop, lateral), true);
      const person = createPedestrianModel(rng);
      group.add(person);
      const follower: PathFollower = {
        object: person,
        path,
        distance: rng() * path.length,
        speed: (rng() < 0.5 ? -1 : 1) * range(rng, 1.1, 1.6),
        y: CURB_HEIGHT_UNITS,
        bob: 0.05,
        phase: rng() * 10,
      };
      stops.push(engine.add(followerAgent(follower)));
    }
  }
}

function createBird(materialBody: MeshStandardMaterial, materialWing: MeshStandardMaterial) {
  const bird = new Group();
  const body = new Mesh(blobGeometry(0.16, 1), materialBody);
  body.scale.set(0.8, 0.7, 2.2);
  bird.add(body);
  const wings: Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new Group();
    const wing = new Mesh(boxGeometry(0.85, 0.025, 0.34), materialWing);
    wing.position.x = side * 0.44;
    wing.rotation.y = side * -0.18;
    pivot.add(wing);
    pivot.userData.side = side;
    bird.add(pivot);
    wings.push(pivot);
  }
  bird.scale.setScalar(1.3);
  return { bird, wings };
}

function spawnFlocks(engine: MotionEngine, rng: Rng, group: Group, stops: Array<() => void>) {
  const bodyMat = new MeshStandardMaterial({ color: '#3b3530', roughness: 0.9 });
  const wingMat = new MeshStandardMaterial({ color: '#4a423b', roughness: 0.9, side: DoubleSide });
  const rx = (DISTRICT_BOUNDS.maxX - DISTRICT_BOUNDS.minX) * 0.42;
  const rz = (DISTRICT_BOUNDS.maxZ - DISTRICT_BOUNDS.minZ) * 0.4;

  for (let f = 0; f < 3; f++) {
    const size = 6 + Math.floor(rng() * 4);
    const altitude = range(rng, 30, 42);
    const omega = range(rng, 0.045, 0.07) * (rng() < 0.5 ? -1 : 1);
    const phase0 = rng() * Math.PI * 2;
    const members = Array.from({ length: size }, (_, i) => {
      const { bird, wings } = createBird(bodyMat, wingMat);
      group.add(bird);
      // Loose V: alternate sides, trailing further back each pair.
      const rank = Math.ceil(i / 2);
      const side = i === 0 ? 0 : i % 2 === 0 ? 1 : -1;
      return {
        bird,
        wings,
        back: rank * 1.6 + rng() * 0.6,
        lateral: side * rank * 1.3 + (rng() - 0.5) * 0.5,
        lift: (rng() - 0.5) * 1.2,
        flapPhase: rng() * Math.PI * 2,
      };
    });

    const centerAt = (t: number) => {
      const a = omega * t + phase0;
      return { x: rx * Math.sin(a), z: (rz * Math.sin(2 * a)) / 2, y: altitude + Math.sin(a * 3) * 3 };
    };

    stops.push(
      engine.add({
        update(_dt, elapsed) {
          const c = centerAt(elapsed);
          const ahead = centerAt(elapsed + 0.5);
          const behindPt = centerAt(elapsed - 0.5);
          const hx = ahead.x - behindPt.x;
          const hz = ahead.z - behindPt.z;
          const heading = Math.atan2(hx, hz);
          const len = Math.hypot(hx, hz) || 1;
          const fx = hx / len;
          const fz = hz / len;
          const turn = Math.atan2(ahead.x - c.x, ahead.z - c.z) - Math.atan2(c.x - behindPt.x, c.z - behindPt.z);
          const bank = Math.max(-0.6, Math.min(0.6, -turn * 6));
          for (const m of members) {
            m.bird.position.set(
              c.x - fx * m.back + fz * m.lateral,
              c.y + m.lift + Math.sin(elapsed * 0.8 + m.flapPhase) * 0.4,
              c.z - fz * m.back - fx * m.lateral,
            );
            m.bird.rotation.set(0, heading, 0);
            m.bird.rotateZ(bank);
            const burst = Math.max(0, Math.sin(elapsed * 0.6 + m.flapPhase));
            const amp = 0.08 + 0.55 * burst * burst;
            const flap = Math.sin(elapsed * 9 + m.flapPhase) * amp;
            for (const wing of m.wings) wing.rotation.z = (wing.userData.side as number) * flap;
          }
        },
      }),
    );
  }
}

/** Moving cars, walking pedestrians and bird flocks, all animated through the motion engine. */
export function createAmbientLife(network: RoadNetwork, engine: MotionEngine, seed = 99): AmbientLife {
  const rng = createRng(seed);
  const group = new Group();
  group.name = 'ambient-life';
  const stops: Array<() => void> = [];
  spawnCars(network, engine, rng, group, stops);
  spawnWalkers(network, engine, rng, group, stops);
  spawnFlocks(engine, rng, group, stops);
  for (const child of group.children) {
    child.traverse((node) => {
      if (node instanceof Mesh) {
        node.castShadow = node.parent?.name === 'car' || node.parent?.name === 'pedestrian';
        node.receiveShadow = false;
      }
    });
  }
  return {
    group,
    dispose() {
      for (const stop of stops) stop();
      group.traverse((node) => {
        if (node instanceof Mesh) node.geometry.dispose();
      });
    },
  };
}
