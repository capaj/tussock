// The tools in /tools look at the world without a game around it; everyone else gets the game.
const q = new URLSearchParams(location.search);
declare global { interface Window { /** Waits for whoever sent this page and loads it again; see index.html. False if it cannot help. */ startOver?(): boolean } }
await (!q.has('play') && (q.has('x') || q.has('icons')) ? import('./debug.ts') : import('./app.ts')).catch((e: unknown) => { if (window.startOver?.()) console.error(e); else throw e; });
export {};
