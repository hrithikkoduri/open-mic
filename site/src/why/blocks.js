// Everything in the "Why Runta" world, made of small cubes like the robot in the film.
import * as THREE from "three";

export const INK = "#f2f0ea";
export const RUNTA = "#e7a24b";
export const PASS = "#3fb950";
export const FAIL = "#ff5546";
export const GOLD = "#ffd43b";

const CUBE = new THREE.BoxGeometry(0.94, 0.94, 0.94);

/** A thing made of cubes: a list of boxes of cubes, [x, y, z, width, height, depth, colour, glows], hollow inside. */
export function cubes(size, boxes) {
  const plain = [];
  const glowing = [];
  for (const [x, y, z, w, h, d, colour, glows] of boxes)
    for (let i = 0; i < w; i++)
      for (let j = 0; j < h; j++)
        for (let k = 0; k < d; k++) {
          if (i > 0 && i < w - 1 && j > 0 && j < h - 1 && k > 0 && k < d - 1) continue;
          (glows ? glowing : plain).push([x + i - (w - 1) / 2, y + j + 0.5, z + k - (d - 1) / 2, colour]);
        }
  const group = new THREE.Group();
  const m = new THREE.Matrix4();
  for (const [list, material] of [
    [plain, new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.05 })],
    [glowing, new THREE.MeshBasicMaterial({ toneMapped: false })],
  ]) {
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(CUBE, material, list.length);
    list.forEach(([x, y, z, colour], i) => {
      mesh.setMatrixAt(i, m.makeTranslation(x, y, z));
      // No two cubes quite the same, so the grid shows, as in the film.
      const c = new THREE.Color(colour);
      if (material.isMeshStandardMaterial) c.offsetHSL(0, 0, (((i * 37) % 11) - 5) * 0.004);
      mesh.setColorAt(i, c);
    });
    mesh.castShadow = material.isMeshStandardMaterial === true;
    mesh.receiveShadow = mesh.castShadow;
    group.add(mesh);
  }
  group.scale.setScalar(size);
  return group;
}

const GLOW = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,.9)");
  r.addColorStop(0.25, "rgba(255,255,255,.32)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
export function glow(colour, size, strength = 0.6) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: colour, transparent: true, opacity: strength, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  s.scale.setScalar(size);
  return s;
}

/** The robot from the film. */
export function robot({ shell = "#cfcdc6", suit = "#3c4358" } = {}) {
  const all = new THREE.Group();
  const s = 0.115;
  const legs = cubes(s, [
    [-2, 0, 0, 3, 3, 3, suit],
    [2, 0, 0, 3, 3, 3, suit],
  ]);
  const body = cubes(s, [
    [0, 3, 0, 9, 7, 5, suit],
    [0, 4, 2.6, 7, 4, 1, "#17181c"],
    [-2, 5, 3.1, 1, 1, 1, PASS, true],
    [0, 5, 3.1, 1, 1, 1, PASS, true],
    [2, 5, 3.1, 1, 1, 1, PASS, true],
  ]);
  const head = new THREE.Group();
  head.add(
    cubes(s, [
      [0, 0, 0, 13, 10, 8, shell],
      [0, 1, 3.8, 11, 8, 1, "#0c0c0e"],
      [-7, 3, 0, 1, 4, 3, "#9c9a93"],
      [7, 3, 0, 1, 4, 3, "#9c9a93"],
      [0, 10, 0, 1, 1, 1, "#9c9a93"],
      [0, 11, 0, 2, 2, 2, "#ff6a5c", true],
    ]),
  );
  const face = cubes(s, [
    [-3, 6, 4.4, 1, 1, 1, "#ffffff", true],
    [-2, 5, 4.4, 1, 1, 1, "#ffffff", true],
    [-4, 5, 4.4, 1, 1, 1, "#ffffff", true],
    [3, 6, 4.4, 1, 1, 1, "#ffffff", true],
    [2, 5, 4.4, 1, 1, 1, "#ffffff", true],
    [4, 5, 4.4, 1, 1, 1, "#ffffff", true],
    [0, 2, 4.4, 3, 1, 1, "#ffffff", true],
    [-2, 3, 4.4, 1, 1, 1, "#ffffff", true],
    [2, 3, 4.4, 1, 1, 1, "#ffffff", true],
  ]);
  const light = glow("#ffffff", 1.9, 0.35);
  light.position.set(0, 0.55, 0.62);
  head.add(face, light);
  head.position.y = 10.4 * s;
  const arm = (side) => {
    const g = new THREE.Group();
    g.add(
      cubes(s, [
        [0, -3, 0, 2, 3, 3, suit],
        [0, -7, 0, 2, 4, 2, "#9c9a93"],
      ]),
    );
    g.position.set(side * 5.8 * s, 9.6 * s, 0);
    g.rotation.z = side * 0.22;
    all.add(g);
    return g;
  };
  all.add(legs, body, head);
  return Object.assign(all, { head, face, left: arm(-1), right: arm(1) });
}

export function person({ skin, hair, shirt, trousers = "#2b2d36", size = 0.105 }) {
  const g = new THREE.Group();
  g.add(
    cubes(size, [
      [-1, 0, 0, 2, 4, 2, trousers],
      [1, 0, 0, 2, 4, 2, trousers],
      [0, 4, 0, 5, 5, 3, shirt],
      [-3, 5, 0, 1, 4, 2, shirt],
      [3, 5, 0, 1, 4, 2, shirt],
      [0, 9, 0, 4, 4, 4, skin],
      [0, 12, -0.4, 5, 2, 5, hair],
      [0, 10, -2, 4, 3, 1, hair],
      [-1, 10.4, 1.7, 1, 1, 1, "#1b1b1b"],
      [1, 10.4, 1.7, 1, 1, 1, "#1b1b1b"],
    ]),
  );
  return g;
}

/** A pretend service: a small booth with something on its roof. */
export function booth(kind) {
  const roof = { shop: "#d9634f", mail: "#5b8def", data: "#8a6fd1" }[kind];
  const top = {
    shop: [
      [0, 8, 0, 3, 2, 2, "#f2f0ea"],
      [0, 8.4, 1.1, 1, 1, 1, PASS, true],
    ],
    mail: [
      [0, 8, 0, 5, 3, 1, "#f2f0ea"],
      [0, 9, 0.7, 1, 1, 1, "#ff6a5c", true],
    ],
    data: [
      [0, 8, 0, 4, 1, 4, "#f2f0ea"],
      [0, 9, 0, 3, 1, 3, "#c9c5ba"],
      [0, 10, 0, 4, 1, 4, "#f2f0ea"],
    ],
  }[kind];
  return cubes(0.11, [[0, 0, 0, 7, 5, 5, "#34363d"], [0, 1, 2.2, 5, 2, 1, "#ffe2a8", true], [0, 5, 0, 9, 1, 7, roof], [0, 6, 0, 7, 1, 5, roof], ...top]);
}

export function sheet() {
  return cubes(0.075, [
    [0, 0, 0, 7, 9, 1, "#f2f0ea"],
    [0.5, 6, 0.7, 4, 1, 1, "#8f8b82"],
    [0.5, 4, 0.7, 4, 1, 1, "#8f8b82"],
    [0.5, 2, 0.7, 4, 1, 1, "#8f8b82"],
    [-2.4, 6, 0.7, 1, 1, 1, PASS, true],
    [-2.4, 4, 0.7, 1, 1, 1, PASS, true],
    [-2.4, 2, 0.7, 1, 1, 1, "#e0a04a", true],
  ]);
}

export const backup = () =>
  cubes(0.11, [
    [0, 0, 0, 5, 2, 5, "#e9e6dd"],
    [0, 2.2, 0, 5, 2, 5, "#e9e6dd"],
    [0, 4.4, 0, 5, 2, 5, "#e9e6dd"],
    [1, 0.5, 2.3, 1, 1, 1, "#5b8def", true],
    [1, 2.7, 2.3, 1, 1, 1, "#5b8def", true],
    [1, 4.9, 2.3, 1, 1, 1, "#5b8def", true],
  ]);

export const key = () =>
  cubes(0.105, [
    [-4, 0, 0, 4, 1, 1, GOLD, true],
    [-4, 5, 0, 4, 1, 1, GOLD, true],
    [-6.5, 1, 0, 1, 4, 1, GOLD, true],
    [-1.5, 1, 0, 1, 4, 1, GOLD, true],
    [3, 2.5, 0, 8, 1, 1, GOLD, true],
    [6.5, 0.5, 0, 1, 2, 1, GOLD, true],
    [4.5, 1.5, 0, 1, 1, 1, GOLD, true],
  ]);

/** The door in the wall, where Runta stands. */
export function gate(logo) {
  const g = new THREE.Group();
  g.add(
    cubes(0.13, [
      [-5, 0, 0, 2, 13, 3, "#6d4a1f"],
      [5, 0, 0, 2, 13, 3, "#6d4a1f"],
      [0, 13, 0, 12, 2, 3, "#8a5f29"],
      [-5, 13, 1.2, 1, 1, 1, RUNTA, true],
      [5, 13, 1.2, 1, 1, 1, RUNTA, true],
    ]),
  );
  const sign = new THREE.Mesh(new THREE.CircleGeometry(0.62, 40), new THREE.MeshBasicMaterial({ color: "#2a2116" }));
  sign.position.set(0, 2.5, 0.22);
  const edge = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 10, 48), new THREE.MeshBasicMaterial({ color: RUNTA, toneMapped: false }));
  edge.position.copy(sign.position);
  const fox = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.78), new THREE.MeshBasicMaterial({ map: logo, transparent: true, toneMapped: false }));
  fox.position.set(0, 2.5, 0.25);
  const shine = glow(RUNTA, 3.2, 0.3);
  shine.position.set(0, 2.5, 0.1);
  g.add(sign, edge, fox, shine);
  return g;
}

/** A laptop whose lid can close: `lid` from 1 (open) to 0. */
export function laptop() {
  const g = new THREE.Group();
  g.add(cubes(0.12, [[0, 0, 0, 15, 1, 10, "#a9a79f"], [0, 0.5, 0.6, 12, 1, 5, "#3a3b40"]]));
  const lid = new THREE.Group();
  const screen = cubes(0.12, [[0, 0, 0, 15, 10, 1, "#a9a79f"], [0, 1, 0.6, 13, 8, 1, "#dfe8ff", true]]);
  const shine = glow("#bcd0ff", 4, 0.35);
  shine.position.set(0, 0.6, 0.3);
  lid.add(screen, shine);
  lid.position.set(0, 0.14, -0.58);
  g.add(lid);
  return Object.assign(g, {
    close(t) {
      lid.rotation.x = -0.24 + t * 1.8;
      shine.material.opacity = 0.35 * (1 - t);
    },
  });
}

/** The floor of a world: the film's stage, two rings of light. */
export function floor(radius) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.96, 0.5, 96), new THREE.MeshStandardMaterial({ color: "#1b1b1d", roughness: 0.9 }));
  disc.position.y = -0.25;
  disc.receiveShadow = true;
  g.add(disc);
  for (const [r, w, o] of [
    [radius, 0.035, 1],
    [radius * 0.52, 0.018, 0.55],
  ]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, w, 10, 128), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: o, toneMapped: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.01;
    g.add(ring);
  }
  return g;
}

/** The seal: a dome of thin orange lines over a world. */
export function dome(radius) {
  const g = new THREE.Group();
  const shape = new THREE.IcosahedronGeometry(radius, 3);
  const at = new THREE.EdgesGeometry(shape, 1).attributes.position;
  const kept = [];
  for (let i = 0; i < at.count; i += 2) if (at.getY(i) > -0.02 && at.getY(i + 1) > -0.02) kept.push(at.getX(i), at.getY(i), at.getZ(i), at.getX(i + 1), at.getY(i + 1), at.getZ(i + 1));
  const lines = new THREE.BufferGeometry();
  lines.setAttribute("position", new THREE.Float32BufferAttribute(kept, 3));
  const wire = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: RUNTA, transparent: true, opacity: 0.42, toneMapped: false }));
  const skin = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.995, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: RUNTA, transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false }));
  g.add(wire, skin);
  return Object.assign(g, { wire, skin });
}

/** The real world, far off: a globe of lines. */
export function globe() {
  const g = new THREE.Group();
  const ball = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.SphereGeometry(1.25, 18, 12), 1), new THREE.LineBasicMaterial({ color: "#8fa6c9", transparent: true, opacity: 0.6 }));
  g.add(ball, new THREE.Mesh(new THREE.SphereGeometry(1.2, 32, 20), new THREE.MeshBasicMaterial({ color: "#0e141f" })), glow("#6f8fc4", 4.6, 0.25));
  return Object.assign(g, { ball });
}

/** One round's score: a column of twelve cubes, green for the share that passed. */
export function column(passed, of = 24) {
  const green = Math.round((passed / of) * 12);
  return cubes(0.17, [[0, 0, 0, 2, green, 2, "#2f9e46"], ...(green < 12 ? [[0, green, 0, 2, 12 - green, 2, "#b4443d"]] : [])]);
}
