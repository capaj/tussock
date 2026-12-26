// Runs before anything of the game: from the moment `film.clock.on` is set, time only passes when the camera asks for the next picture.
// Until then everything is as usual, so that the world can load. Chance comes from a seed, so a take can be repeated.
(() => {
  const real = { now: performance.now.bind(performance), raf: window.requestAnimationFrame.bind(window), caf: window.cancelAnimationFrame.bind(window) };
  const clock = { t: 0, on: false, queue: [], id: 1 };
  let s = 0x7a55;
  Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  performance.now = () => (clock.on ? clock.t : real.now());
  window.requestAnimationFrame = (f) => {
    if (clock.on) { clock.queue.push(f); return 1e9 + clock.id++; }
    return real.raf((at) => { if (clock.on) clock.queue.push(f); else f(at); });
  };
  window.film = { real, clock, reseed: (n) => { s = n | 0; } };
})();
