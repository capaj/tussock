import { arrived } from './files.ts';
import mouth from './mouth.ts?worker&url';

const REASONS: Record<string, string> = {
  NotAllowedError: 'The browser keeps the microphone to itself. Allow it beside the address of this page, then try again',
  NotFoundError: 'There is no microphone', OverconstrainedError: 'There is no microphone',
  NotReadableError: 'Something else is using the microphone', AbortError: 'Something else is using the microphone',
  Missing: 'A part of voice chat did not arrive. Turn it off and on again',
};
const ask = (id: string) => navigator.mediaDevices.getUserMedia({ audio: { ...(id ? { deviceId: { exact: id } } : {}), channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });

/** All microphones there are. Browsers only tell their names once the player has let the game listen. */
export async function microphones(): Promise<{ id: string; name: string }[]> {
  const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
  // Windows lists the ones it suggests twice
  return all.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'communications' && d.deviceId !== 'default').map((d) => ({ id: d.deviceId, name: d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/, '') || 'Microphone' }));
}

/** The player's microphone, open for as long as this is. Has to be made in a click or a key press. */
export class Microphone {
  /** One of its own, at whatever pace the system has: Firefox does not connect a microphone to any other. */
  private readonly ctx = new AudioContext({ latencyHint: 'interactive' });
  private stream: MediaStream | null = null;
  private closed = false;

  /** Asks for it, and from then on passes on what it hears. `allowed`: the browser has handed it out. `gone`: somebody has pulled it out. Fails with a sentence for the player. */
  async open(id: string, to: MessagePort, allowed: () => void, gone: () => void) {
    const { ctx } = this;
    try {
      const missing = arrived(mouth).then(() => ctx.audioWorklet.addModule(mouth)).then(() => false, () => true);
      this.stream = await ask(id).catch((e: DOMException) => { if (id && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) return ask(''); throw e; }); // the one they chose is at home
      allowed();
      if (await missing && !this.closed) throw Object.assign(new Error('mouth.ts'), { name: 'Missing' });
      if (this.closed) { this.release(); return; }
      const node = new AudioWorkletNode(ctx, 'mouth', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] });
      node.port.postMessage(to, [to]);
      ctx.createMediaStreamSource(this.stream).connect(node).connect(ctx.destination); // where nothing arrives, but only what leads there is kept going
      for (const t of this.stream.getTracks()) t.addEventListener('ended', () => { if (!this.closed) gone(); });
      this.wake();
    } catch (e) {
      this.close();
      console.warn('No microphone:', e);
      throw new Error(REASONS[(e as DOMException).name] ?? 'The microphone does not work');
    }
  }
  /** Phones put it to sleep when somebody calls. */
  wake() { if (!this.closed && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {}); }
  private release() { for (const t of this.stream?.getTracks() ?? []) t.stop(); this.stream = null; }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.release();
    void this.ctx.close().catch(() => {});
  }
}
