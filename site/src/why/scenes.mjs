// "Why Runta": what each scene shows on screen, and what the voice says (scripts/voice.mjs records it). What Runta does
// here is what Open Mic uses it for: docs/keys-and-safety.md and docs/how-a-run-goes.md say how.
export const SCENES = [
  {
    id: "world",
    name: "A world",
    title: "Your agent needs a world to practice in",
    text: "Customers who push back. Tasks that get messy. Services that are all fake.",
    say: "Before your agent meets real customers, it needs practice. So Open Mic builds it a little world. Pushy customers, messy tasks, fake services. But that world has to live somewhere.",
  },
  {
    id: "sealed",
    name: "Sealed",
    title: "On Runta, nothing gets out",
    text: "It only reaches what you allow. When it deletes the backups, nobody loses a thing.",
    say: "That's Runta. The world is sealed, so your agent only reaches what you allow. When it deletes the backups, nobody loses a thing.",
  },
  {
    id: "always",
    name: "Always on",
    title: "It keeps going while you sleep",
    text: "Test, fix, test again. Runs for hours, even with your laptop closed.",
    say: "Testing and fixing takes hours. So close your laptop. Go to bed. The world keeps running, and your agent keeps getting better.",
  },
  {
    id: "many",
    name: "Four at once",
    title: "Four worlds are faster than one",
    text: "Four copies of your agent, each with its own customer, side by side.",
    say: "And one customer at a time is slow. So you get four copies of your agent, each in its own world, all at the same time.",
  },
  {
    id: "keys",
    name: "No keys inside",
    title: "Your keys never go in",
    text: "Runta adds your AI key at the door. Your agent can't leak what it never had.",
    say: "Your keys never go in, either. Runta adds your AI key at the door, on the way out. Your agent can't leak what it never had.",
  },
  {
    id: "why",
    name: "Why Runta",
    title: "The best place to fail",
    text: "Sealed. Always on. Four at once. No keys inside.",
    say: "Sealed. Always on. Four at once. No keys inside. If your agent is going to fail, let it fail here.",
  },
];
