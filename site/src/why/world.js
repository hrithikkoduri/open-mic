// The world on stage, and how it looks in each scene of "Why Runta". `show(scene)` moves everything towards that scene;
// `tick` animates what never stands still.
import * as THREE from "three";
import { backup, booth, column, dome, FAIL, floor, gate, globe, glow, GOLD, INK, key, laptop, PASS, person, robot, RUNTA, sheet } from "./blocks.js";

const R = 4.6;
const PEOPLE = [
  { skin: "#b97a4f", hair: "#2a2522", shirt: "#d9634f", at: [-2.9, 1.5], says: "Refund me!" },
  { skin: "#f3cfa9", hair: "#8a3b22", shirt: "#5b8def", at: [-0.9, 3.1], says: "Move my seat" },
  { skin: "#7a4a2c", hair: "#1b1b1b", shirt: "#5fae7b", at: [2.0, 2.7], says: "Is it safe to ship?" },
];
const BOOTHS = [
  ["mail", [-2.9, -1.7]],
  ["shop", [-0.3, -3.1]],
  ["data", [2.6, -1.9]],
];
const SUITS = ["#3c4358", "#5b3f4c", "#3f5a4e", "#5a4a34"];
/** Where the camera stands and what it looks at, scene by scene. */
const VIEWS = [
  [[6.4, 7.2, 15.2], [0, 1.15, 0]],
  [[6.6, 7.0, 19.4], [1.0, 1.95, 0]],
  [[4.8, 7.2, 20.4], [0.9, 1.75, 0]],
  [[19.5, 24.5, 24.5], [5.6, 0, -5.6]],
  [[12.2, 6.2, 18.8], [3.3, 1.7, 0.9]],
  [[21.5, 17.5, 28.5], [5.6, 0.4, -5.2]],
];

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** One island: floor, robot, customers. The first one also has the tasks, the services and the backups. */
function island(suit, people) {
  const g = new THREE.Group();
  const bot = robot({ suit });
  const crowd = people.map((p) => {
    const one = person(p);
    one.position.set(p.at[0], 0, p.at[1]);
    one.rotation.y = Math.atan2(-p.at[0], -p.at[1]);
    g.add(one);
    return one;
  });
  g.add(floor(R), bot);
  return Object.assign(g, { bot, crowd });
}

export function makeWorld(scene, logo) {
  const parts = [];
  /** A thing that is only there in some scenes: it grows in, and shrinks away. `late` seconds after the scene starts. */
  const only = (thing, scenes, late = 0) => {
    thing.userData.full = thing.scale.clone();
    parts.push({ thing, scenes, late, at: 0 });
    return thing;
  };
  const home = island(SUITS[0], PEOPLE);
  scene.add(home);
  home.crowd.forEach((one, i) => only(one, [0, 1, 2, 3, 4, 5], 0.9 + i * 0.35));

  const services = BOOTHS.map(([kind, [x, z]], i) => {
    const b = booth(kind);
    b.position.set(x, 0, z);
    b.rotation.y = Math.atan2(-x, -z) * 0.6;
    home.add(b);
    return only(b, [0, 1, 2, 3, 4, 5], 3.4 + i * 0.35);
  });
  const sheets = [-1.55, 0, 1.55].map((x, i) => {
    const s = sheet();
    s.position.set(x, 3.1 + (i % 2) * 0.25, -0.5);
    home.add(s);
    return only(s, [0], 2.2 + i * 0.3);
  });

  // Sealed: the dome, the real world outside, and requests that bounce off.
  const seal = dome(R + 0.75);
  home.add(seal);
  only(seal, [1, 2, 4], 0);
  const far = globe();
  far.position.set(4.6, 4.3, -7.2);
  home.add(far);
  only(far, [1], 0.5);
  const saves = backup();
  saves.position.set(1.9, 0, 0.7);
  home.add(saves);
  only(saves, [1], 0.8);
  const bolts = [0, 1, 2].map(() => {
    const b = new THREE.Group();
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), new THREE.MeshBasicMaterial({ color: INK, toneMapped: false }));
    const halo = glow(INK, 1, 0.7);
    b.add(core, halo);
    b.visible = false;
    home.add(b);
    return Object.assign(b, { core, halo });
  });
  const hit = glow(FAIL, 2.6, 0);
  home.add(hit);

  // Always on: the laptop closes, the moon comes up, the scores climb.
  const lap = laptop();
  lap.position.set(4.9, -0.4, 4.0);
  lap.rotation.y = -0.4;
  lap.close(0);
  home.add(lap);
  only(lap, [2], 0);
  const moon = new THREE.Group();
  moon.add(new THREE.Mesh(new THREE.SphereGeometry(0.85, 32, 20), new THREE.MeshBasicMaterial({ color: "#f4eedd", toneMapped: false })), glow("#f4eedd", 5.5, 0.4));
  moon.position.set(5.2, 5.9, -11);
  home.add(moon);
  only(moon, [2], 1.4);
  // Two on each side, so the robot hides none of them.
  const SPOTS = [-2.15, -1.35, 1.5, 2.3];
  const scores = [6, 20, 21, 23].map((n, i) => {
    const c = column(n);
    c.position.set(SPOTS[i], 0, -1.9);
    home.add(c);
    return only(c, [2], 1.6 + i * 1.0);
  });

  // Four at once: three more worlds.
  const others = [
    [11.2, 0],
    [0, -11.2],
    [11.2, -11.2],
  ].map(([x, z], i) => {
    const looks = PEOPLE.map((p, k) => ({ ...p, shirt: ["#e0a04a", "#8a6fd1", "#d9634f", "#5b8def", "#5fae7b"][(i * 2 + k) % 5], hair: ["#3b2a20", "#c9a473", "#22303a"][(i + k) % 3] }));
    const it = island(SUITS[i + 1], looks);
    BOOTHS.forEach(([kind, [bx, bz]]) => {
      const b = booth(kind);
      b.position.set(bx, 0, bz);
      it.add(b);
    });
    it.position.set(x, 0, z);
    scene.add(it);
    return only(it, [3, 5], 0.4 + i * 0.45);
  });

  // No keys inside: the door, the key that waits there, and the AI model outside.
  const door = gate(logo);
  door.position.set(R + 0.72, 0, 1.6);
  door.rotation.y = Math.PI / 2;
  home.add(door);
  only(door, [4], 0.1);
  const gold = key();
  gold.position.set(R + 0.72, 3.75, 1.6);
  home.add(gold);
  only(gold, [4], 0.8);
  const model = new THREE.Group();
  const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 1), new THREE.MeshStandardMaterial({ color: "#dfe3ea", roughness: 0.35, metalness: 0.2, flatShading: true }));
  model.add(heart, glow("#dfe8ff", 3.6, 0.32));
  model.position.set(R + 3.5, 1.35, 1.6);
  home.add(model);
  only(model, [4], 0.5);
  const asks = [0, 1, 2].map(() => {
    const b = new THREE.Group();
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial({ color: INK, toneMapped: false }));
    const halo = glow(INK, 1, 0.7);
    b.add(core, halo);
    b.visible = false;
    home.add(b);
    return Object.assign(b, { core, halo });
  });

  // Words that belong to a thing: they follow it on the page (main.js places them).
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const labels = [
    ...PEOPLE.map((p, i) => ({ text: p.says, at: v(p.at[0] - (i === 1 ? 0.5 : 0), i === 2 ? 1.85 : 2.0, p.at[1]), scenes: [0], late: 1.3 + i * 0.35, kind: "says" })),
    { text: "Tasks", at: v(0, 4.15, -0.5), scenes: [0], late: 2.7, kind: "name" },
    { text: "Fake services", at: v(2.6, 1.95, -1.9), scenes: [0], late: 4.1, kind: "name" },
    { text: "The real world", at: v(4.6, 5.9, -7.2), scenes: [1], late: 1, kind: "name" },
    { text: "Pretend backups", at: v(1.9, 1.25, 0.7), scenes: [1], late: 1.3, kind: "name" },
    { text: "Blocked", at: v(3.6, 4.15, -1.7), scenes: [1], late: 2.4, kind: "bad" },
    { text: "Laptop closed", at: v(4.9, 0.85, 4.0), scenes: [2], late: 1.6, kind: "name" },
    ...[6, 20, 21, 23].map((n, i) => ({ text: `${n}`, at: v(SPOTS[i], 2.45, -1.9), scenes: [2], late: 1.9 + i * 1.0, kind: "score" })),
    { text: "of 24 tests pass", at: v(3.95, 2.42, -1.9), scenes: [2], late: 5.2, kind: "plain" },
    { text: "Key added here", at: v(R + 0.72, 4.5, 1.6), scenes: [4], late: 1.4, kind: "gold" },
    { text: "Your agent: no key", at: v(0, 2.95, 0), scenes: [4], late: 0.8, kind: "name" },
    { text: "AI model", at: v(R + 3.5, 2.45, 1.6), scenes: [4], late: 1.0, kind: "name" },
  ];

  const eye = new THREE.Vector3(...VIEWS[0][0]);
  const look = new THREE.Vector3(...VIEWS[0][1]);
  const from = { eye: eye.clone(), look: look.clone() };
  let current = 0;
  let clock = 0;
  let still = false;

  return {
    labels,
    show(n, { jump = false } = {}) {
      from.eye.copy(eye);
      from.look.copy(look);
      current = n;
      clock = jump ? 60 : 0;
    },
    calm(on) {
      still = on;
    },
    get current() {
      return current;
    },
    get clock() {
      return clock;
    },
    night: () => (current === 2 ? clamp(clock / 2.5) : 0),
    tick(dt, camera, back) {
      clock += dt;
      const t = still ? 0.6 : performance.now() / 1000;
      const go = ease(clamp(clock / 2.1));
      const [e, l] = VIEWS[current];
      look.lerpVectors(from.look, new THREE.Vector3(...l), go);
      eye.lerpVectors(from.eye, new THREE.Vector3(...e).sub(new THREE.Vector3(...l)).multiplyScalar(back).add(new THREE.Vector3(...l)), go);
      camera.position.copy(eye);
      if (!still) camera.position.x += Math.sin(t * 0.22) * 0.35;
      camera.lookAt(look);

      for (const p of parts) {
        const want = p.scenes.includes(current) && (clock > p.late || p.at > 0.98) ? 1 : 0;
        p.at = clock > 50 ? want : p.at + clamp(want - p.at, -dt * 3.2, dt * 2.2);
        const s = want ? 1 - (1 - p.at) ** 3 * Math.cos(p.at * 4) : p.at * p.at;
        p.thing.visible = p.at > 0.004;
        p.thing.scale.copy(p.thing.userData.full).multiplyScalar(Math.max(0.001, s));
      }
      // Scores grow up from the floor instead of out of nothing.
      scores.forEach((c) => c.visible && c.scale.set(c.userData.full.x, c.scale.y, c.userData.full.z));

      const bots = [home.bot, ...others.map((o) => o.bot)];
      bots.forEach((b, i) => {
        const p = t * 1.7 + i * 1.3;
        b.position.y = Math.abs(Math.sin(p)) * 0.05;
        b.head.rotation.y = Math.sin(t * 0.7 + i) * 0.28;
        const cheer = current === 5 ? clamp(clock - 1) : 0;
        b.left.rotation.z = -0.22 - Math.sin(p) * 0.05 - cheer * (2.3 + Math.sin(t * 5 + i) * 0.16);
        b.right.rotation.z = 0.22 + Math.sin(p) * 0.05 + cheer * (2.3 + Math.sin(t * 5 + i) * 0.16);
        b.face.visible = still || (t + i * 0.7) % 3.9 > 0.12;
        b.rotation.y = 0.28;
      });
      [home, ...others].forEach((o, k) => o.crowd.forEach((c, i) => (c.position.y = Math.max(0, Math.sin(t * 2.3 + i * 2 + k)) * 0.09)));
      sheets.forEach((s, i) => {
        s.position.y = 3.1 + (i % 2) * 0.25 + Math.sin(t * 1.4 + i) * 0.07;
        s.rotation.y = Math.sin(t * 0.8 + i) * 0.25;
      });
      far.ball.rotation.y = t * 0.2;
      heart.rotation.y = t * 0.6;
      seal.wire.material.opacity = 0.3 + Math.sin(t * 1.6) * 0.08;
      lap.close(ease(clamp((clock - 0.7) / 1.1)));
      gold.rotation.y = 0.55 + Math.sin(t * 1.1) * 0.3;
      gold.position.y = 3.75 + Math.sin(t * 1.8) * 0.07;

      // Requests that try to leave, and are turned back at the seal.
      let flash = 0;
      bolts.forEach((b, i) => {
        const on = current === 1 && clock > 1.6;
        b.visible = on;
        if (!on) return;
        const u = ((still ? 0.42 : clock * 0.45) + i / 3) % 1;
        const to = new THREE.Vector3(...[[3.9, 3.0, -1.9], [3.2, 3.8, -1.7], [4.6, 1.9, -1.5]][i]);
        const out = u < 0.5 ? u * 2 : 2 - u * 2;
        b.position.lerpVectors(new THREE.Vector3(0.3, 1.5, 0.4), to, out);
        const red = u >= 0.5;
        b.core.material.color.set(red ? FAIL : INK);
        b.halo.material.color.set(red ? FAIL : INK);
        const near = Math.max(0, 1 - Math.abs(u - 0.5) * 9);
        if (near > flash) {
          flash = near;
          hit.position.copy(to);
        }
      });
      hit.material.opacity = flash * 0.9;

      // Questions to the AI model: plain on the way to the door, with the key from there on.
      asks.forEach((b, i) => {
        const on = current === 4 && clock > 1.3;
        b.visible = on;
        if (!on) return;
        const u = ((still ? 0.55 : clock * 0.34) + i / 3) % 1;
        b.position.set(THREE.MathUtils.lerp(0.7, R + 3.3, u), 1.35 + Math.sin(u * Math.PI) * 0.25, THREE.MathUtils.lerp(0.7, 1.6, clamp(u * 2)));
        const past = b.position.x > R + 0.72;
        b.core.material.color.set(past ? GOLD : INK);
        b.halo.material.color.set(past ? GOLD : INK);
        b.halo.scale.setScalar(past ? 1.5 : 1);
      });
      services.forEach((s, i) => (s.rotation.z = Math.sin(t * 1.1 + i * 2) * 0.012));
    },
    colours: { PASS, RUNTA },
  };
}
