import { askNow, isApp } from './game/launch.ts';

// The tools in /tools look at the world without a game around it; everyone else gets the game.
const q = new URLSearchParams(location.search);
declare global { interface Window { /** Waits for whoever sent this page and loads it again; see index.html. False if it cannot help. */ startOver?(): boolean } }
const lost = (e: unknown) => { if (window.startOver?.()) console.error(e); else throw e; };
// an app of a headset begins in there, so that is asked for before anything else
if (isApp()) { const first = askNow(); await import('./headset/lobby.ts').then((l) => l.welcome(first)).catch(lost); }
await (!q.has('play') && (q.has('x') || q.has('icons')) ? import('./debug.ts') : import('./app.ts')).catch(lost);
