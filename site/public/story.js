// A real run's page (src/stories.mjs): the tests counted up round by round, and the moments that change in one place as
// the page moves. Without this script everything is simply there, one after the other.
const story = document.querySelector(".story");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

// The tests: a square each, green when it passes. Plays through the rounds once, then a round can be picked.
const scores = story.dataset.rounds.split(",").map(Number);
const squares = [...story.querySelectorAll(".grid i")];
const count = story.querySelector(".count");
const picks = [...story.querySelectorAll(".when button")];
const show = (n) => {
  squares.forEach((s, i) => s.classList.toggle("ok", i < scores[n]));
  count.textContent = scores[n];
  picks.forEach((b, i) => b.setAttribute("aria-pressed", i === n));
};
let play = [];
picks.forEach((b, n) =>
  b.addEventListener("click", () => {
    play.forEach(clearTimeout);
    show(n);
  }),
);
if (!still) {
  show(0);
  play = scores.slice(1).map((_, i) => setTimeout(show, 1500 + i * Math.min(1100, 5400 / (scores.length - 1)), i + 1));
}

// The moments share one place. On a wide screen it holds still while the page moves through them; on a phone, tap.
const moments = story.querySelector(".moments");
const tabs = [...moments.querySelectorAll(".tabs button")];
const shows = [...moments.querySelectorAll(".moment")];
moments.classList.add("live");
let at = -1;
const turn = (n) => {
  if (n === at) return;
  at = n;
  tabs.forEach((t, i) => t.setAttribute("aria-pressed", i === n));
  shows.forEach((m, i) => m.classList.toggle("on", i === n));
};
turn(0);
const pinned = () => getComputedStyle(moments.querySelector(".stage")).position === "sticky";
const room = () => moments.offsetHeight - innerHeight;
const follow = () => {
  if (!pinned()) return;
  const gone = Math.min(1, Math.max(0, -moments.getBoundingClientRect().top / room()));
  const n = Math.min(tabs.length - 1, Math.floor(gone * tabs.length));
  turn(n);
  tabs.forEach((t, i) => t.style.setProperty("--p", Math.min(1, Math.max(0, gone * tabs.length - i))));
};
addEventListener("scroll", follow, { passive: true });
addEventListener("resize", follow);
follow();
tabs.forEach((t, n) =>
  t.addEventListener("click", () => {
    if (!pinned()) return turn(n);
    const top = moments.getBoundingClientRect().top + scrollY + ((n + 0.35) / tabs.length) * room();
    scrollTo({ top, behavior: still ? "auto" : "smooth" });
  }),
);
