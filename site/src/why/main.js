// The "Why Runta" page: the world on its stage, the words beside it, and the voice that goes through both.
import * as THREE from "three";
import { makeWorld } from "./world.js";

const page = document.querySelector(".why-page");
const host = page.querySelector(".world-stage");
const words = [...page.querySelectorAll(".scene")];
const stops = [...page.querySelectorAll(".stops button")];
const play = page.querySelector(".play");
const sound = page.querySelector(".sound");
const start = page.querySelector(".start");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = matchMedia("(max-width: 860px)");
const last = words.length - 1;

// ---- The stage
const canvas = host.querySelector("canvas");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
} catch {
  page.classList.add("flat"); // No 3D here: the words and the voice still work.
}
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 140);
const logo = new THREE.TextureLoader().load("/img/runta.png");
logo.colorSpace = THREE.SRGBColorSpace;
const world = makeWorld(scene, logo);
world.calm(calm);

scene.add(new THREE.HemisphereLight("#cdd6ea", "#1a1512", 0.95));
const sun = new THREE.DirectionalLight("#fff4e2", 2.5);
sun.position.set(6, 12, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -9, right: 17, top: 17, bottom: -9, near: 1, far: 50 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
const back = new THREE.DirectionalLight("#7f9dff", 0.9);
back.position.set(-8, 6, -10);
scene.add(sun, back);

const stars = new THREE.Points(
  new THREE.BufferGeometry().setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      Array.from({ length: 420 }, (_, i) => {
        const noise = (n) => Math.abs(Math.sin(i * n) * 43758.5453) % 1;
        const a = noise(12.9898) * Math.PI * 2;
        const h = noise(78.233) * 0.85 + 0.02;
        return [Math.cos(a) * Math.sqrt(1 - h * h) * 60, h * 60 - 12, Math.sin(a) * Math.sqrt(1 - h * h) * 60];
      }).flat(),
      3,
    ),
  ),
  new THREE.PointsMaterial({ color: "#ffffff", size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.25 }),
);
scene.add(stars);

let width = 0;
let height = 0;
function resize() {
  width = host.clientWidth;
  height = host.clientHeight;
  if (!renderer || !width || !height) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  // The words sit beside the world on a wide screen and under it on a narrow one: the world makes room for them.
  if (small.matches) camera.clearViewOffset();
  else camera.setViewOffset(width, height, -width * 0.185, height * 0.025, width, height);
  camera.updateProjectionMatrix();
}
if (renderer) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  new ResizeObserver(resize).observe(host);
  resize();
}

// ---- The words that follow things on the stage
const tags = world.labels.map((l) => {
  const el = document.createElement("span");
  el.className = `tag ${l.kind}`;
  el.textContent = l.text;
  el.setAttribute("aria-hidden", "true");
  host.append(el);
  return el;
});
const spot = new THREE.Vector3();
function place() {
  world.labels.forEach((l, i) => {
    const on = l.scenes.includes(world.current) && world.clock > l.late;
    tags[i].classList.toggle("on", on);
    if (!on) return;
    spot.copy(l.at).project(camera);
    tags[i].style.translate = `calc(${((spot.x + 1) / 2) * width}px - 50%) calc(${((1 - spot.y) / 2) * height}px - 100%)`;
  });
}

const timer = new THREE.Timer();
let seen = true;
new IntersectionObserver(([e]) => (seen = e.isIntersecting)).observe(host);
function frame(now) {
  requestAnimationFrame(frame);
  timer.update(now);
  if (!renderer || !seen || document.hidden || !width) return;
  const dt = Math.min(timer.getDelta(), 0.05);
  // A narrow picture steps back until the whole world fits in it.
  world.tick(dt, camera, Math.max(1, (small.matches ? 1.08 : 1.62) / camera.aspect));
  const night = world.night();
  sun.intensity = 2.5 - night * 1.5;
  stars.material.opacity = 0.25 + night * 0.65;
  renderer.render(scene, camera);
  place();
}
requestAnimationFrame(frame);

// ---- The player: a scene is its words, its picture and its clip
let at = 0;
let playing = false;
let muted = false;
let wait;
const clips = words.map((w) => {
  const a = new Audio();
  a.preload = "none";
  a.src = w.dataset.clip ?? "";
  return a;
});
const bar = (n, x) => stops[n].style.setProperty("--p", x);

function quiet() {
  clearTimeout(wait);
  for (const c of clips) {
    c.pause();
    c.onended = c.ontimeupdate = null;
  }
}
function show(n, jump) {
  at = n;
  words.forEach((w, i) => w.classList.toggle("on", i === n));
  stops.forEach((s, i) => {
    s.setAttribute("aria-current", i === n ? "step" : "false");
    bar(i, i < n ? 1 : 0);
  });
  page.dataset.scene = words[n].id;
  world.show(n, { jump: jump || calm });
  clips[n + 1] && (clips[n + 1].preload = "auto");
}
function next() {
  if (at < last) return say(at + 1);
  bar(at, 1);
  stop();
}
function say(n, from = 0) {
  quiet();
  if (n !== at || from === 0) show(n);
  playing = true;
  page.classList.add("playing", "begun");
  play.setAttribute("aria-label", "Pause");
  const clip = clips[n];
  clip.currentTime = from;
  clip.muted = muted;
  clip.ontimeupdate = () => clip.duration && bar(n, clip.currentTime / clip.duration);
  clip.onended = () => (wait = setTimeout(next, 450));
  // Without its clip (blocked, offline), a scene stays for as long as its words take.
  clip.play().catch((e) => e.name !== "AbortError" && playing && (wait = setTimeout(next, Number(words[n].dataset.seconds ?? 6) * 1000)));
}
function stop() {
  quiet();
  playing = false;
  page.classList.remove("playing");
  play.setAttribute("aria-label", at === last ? "Play again" : "Play");
}
const go = (n) => {
  const to = Math.min(last, Math.max(0, n));
  page.classList.add("begun");
  if (playing) return say(to);
  quiet();
  show(to);
};

start.addEventListener("click", () => say(0));
play.addEventListener("click", () => {
  if (playing) return stop();
  const done = at === last && clips[at].ended;
  say(done ? 0 : at, done ? 0 : clips[at].currentTime);
});
stops.forEach((s, n) => s.addEventListener("click", () => go(n)));
sound.addEventListener("click", () => {
  muted = !muted;
  for (const c of clips) c.muted = muted;
  sound.setAttribute("aria-pressed", String(!muted));
  sound.setAttribute("aria-label", muted ? "Turn the sound on" : "Turn the sound off");
});
addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "ArrowRight") go(at + 1);
  else if (e.key === "ArrowLeft") go(at - 1);
  else if (e.key === " " && !e.target.closest("button, a")) {
    e.preventDefault();
    (page.classList.contains("begun") ? play : start).click();
  }
});
show(0, false);
page.classList.add("ready");
// For the checks: puts a scene on stage as it is when it has settled.
page.settle = (n) => {
  page.classList.add("begun");
  show(n, true);
};
