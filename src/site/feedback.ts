import { LONGEST_FEEDBACK, type Feedback } from '../cloud/api.ts';
import { button, h, hide, svg } from '../ui/h.ts';
import { sendFeedback } from './desk.ts';
import { sheet } from './sheets.ts';

// Modal feedback sheet. Does NOT load the speech model or its worker until the user clicks Dictate.

type Mode = 'idle' | 'loading' | 'listening' | 'transcribing';

const MIC_REASONS: Record<string, string> = {
  NotAllowedError: 'The browser keeps the microphone to itself. Allow it beside the address of this page, then try again.',
  NotFoundError: 'No microphone was found on this device.',
  OverconstrainedError: 'No microphone was found on this device.',
  NotReadableError: 'Something else is using the microphone.',
  AbortError: 'Something else is using the microphone.',
};

const HINT = 'Voice dictation runs locally on your device. The speech model (~40 MB) is downloaded only if you press Dictate.';
const MIC_ICON = '<path fill="currentColor" d="M12 14a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5a3 3 0 0 0 3 3Zm5-3a1 1 0 1 1 2 0 7 7 0 0 1-6 6.93V20h3a1 1 0 1 1 0 2H8a1 1 0 1 1 0-2h3v-2.07A7 7 0 0 1 5 11a1 1 0 1 1 2 0 5 5 0 0 0 10 0Z"/>';
const STOP_ICON = '<rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/>';

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000)}`;

/** Keeps the lazily imported dictation module cached across modal openings in the same visit. */
let loadedModule: typeof import('./dictate.ts') | null = null;

/** Opens the feedback modal with optional lazily-downloaded local voice dictation. */
export function openFeedback() {
  const input = h('textarea', 'text feedback-input');
  input.id = 'feedback-text';
  input.rows = 5;
  input.maxLength = LONGEST_FEEDBACK;
  input.placeholder = 'Tell us what worked, what felt off, or what you wish was here…';

  const label = h('label', 'sr-only', 'Your feedback');
  label.htmlFor = input.id;

  const micLabel = h('span', '', 'Dictate');
  const micIcon = h('span', 'mic-ico', svg('0 0 24 24', MIC_ICON));
  const dictateBtn = button('', 'btn dark dictate', () => { void toggleDictation(); });
  dictateBtn.append(micIcon, micLabel);

  const meterFill = h('i');
  const meter = h('span', 'feedback-meter', meterFill);
  meter.hidden = true;
  meter.setAttribute('aria-hidden', 'true');

  const progressFill = h('i');
  const progress = h('div', 'feedback-progress', progressFill);
  progress.hidden = true;
  progress.setAttribute('role', 'progressbar');
  progress.setAttribute('aria-valuemin', '0');
  progress.setAttribute('aria-valuemax', '100');

  const count = h('span', 'feedback-count');
  count.hidden = true;

  const closeBtn = button('Close', 'btn', () => d.close());
  const sendBtn = h('button', 'btn main', 'Send feedback');
  sendBtn.type = 'submit';

  const note = h('p', 'note', HINT);
  note.setAttribute('role', 'status');
  note.setAttribute('aria-live', 'polite');

  let mode: Mode = 'idle';
  let attempt = 0;
  let dictated = false;
  let sending = false;

  const say = (text: string, tone: '' | 'bad' | 'good' = '') => {
    note.textContent = text;
    note.classList.toggle('bad', tone === 'bad');
    note.classList.toggle('good', tone === 'good');
  };

  const setMode = (next: Mode) => {
    mode = next;
    dictateBtn.classList.toggle('live', next === 'listening');
    dictateBtn.disabled = sending || next === 'transcribing';
    hide(meter, next !== 'listening');
    hide(progress, next !== 'loading');
    if (next === 'idle') {
      micIcon.replaceChildren(svg('0 0 24 24', MIC_ICON));
      micLabel.textContent = 'Dictate';
      meterFill.style.transform = 'scaleX(0)';
    } else if (next === 'loading') {
      micIcon.replaceChildren(svg('0 0 24 24', STOP_ICON));
      micLabel.textContent = 'Cancel';
    } else if (next === 'listening') {
      micIcon.replaceChildren(svg('0 0 24 24', STOP_ICON));
      micLabel.textContent = 'Stop dictating';
    } else {
      micIcon.replaceChildren(svg('0 0 24 24', MIC_ICON));
      micLabel.textContent = 'Transcribing…';
    }
    sendBtn.disabled = sending || next === 'listening' || next === 'transcribing';
  };

  const updateCount = () => {
    const n = input.value.length;
    if (!n) dictated = false;
    hide(count, n < LONGEST_FEEDBACK - 800);
    count.textContent = `${n} / ${LONGEST_FEEDBACK}`;
  };
  input.addEventListener('input', updateCount);
  input.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !sendBtn.disabled) form.requestSubmit();
  });

  const callbacks = {
    onProgress({ loaded, total, ratio }: { loaded: number; total: number; ratio: number }) {
      if (mode !== 'loading' || !d.isConnected) return;
      const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
      progressFill.style.transform = `scaleX(${ratio})`;
      progress.setAttribute('aria-valuenow', String(pct));
      if (pct >= 99) say('Starting local speech model…');
      else say(`Downloading local speech model… ${pct}% (${megabytes(loaded)} / ${megabytes(total)} MB)`);
    },
    onListening() {
      if (!d.isConnected) return;
      setMode('listening');
      say('Listening · 0:00 — press Stop when you finish.');
    },
    onLevel(level: number, elapsedSec: number) {
      if (mode !== 'listening' || !d.isConnected) return;
      meterFill.style.transform = `scaleX(${Math.max(0.06, level).toFixed(3)})`;
      say(`Listening · ${clock(elapsedSec)} — press Stop when you finish.`);
    },
    onTranscribing() {
      if (!d.isConnected) return;
      setMode('transcribing');
      say('Transcribing on your device…');
    },
    onDone(text: string) {
      if (!d.isConnected) return;
      setMode('idle');
      if (!text) {
        say('Did not catch any words — try speaking a little closer to the microphone.', 'bad');
        return;
      }
      const mod = loadedModule;
      input.value = mod ? mod.appendTranscript(input.value, text, LONGEST_FEEDBACK) : `${input.value} ${text}`.trim();
      dictated = true;
      updateCount();
      say('Added from voice. You can edit it, dictate more, or send.', 'good');
    },
    onError(message: string) {
      if (!d.isConnected) return;
      setMode('idle');
      say(message, 'bad');
    },
  };

  async function toggleDictation() {
    if (mode === 'loading') {
      attempt++;
      loadedModule?.dictator().cancel();
      setMode('idle');
      say('Dictation cancelled.');
      return;
    }
    if (mode === 'listening') {
      await loadedModule?.dictator().stop(callbacks);
      return;
    }
    if (mode !== 'idle') return;

    if (!navigator.mediaDevices?.getUserMedia) {
      say('This browser does not allow microphone recording on this page.', 'bad');
      return;
    }

    // Open AudioContext and ask for microphone permission immediately inside the click gesture before downloading anything.
    let ctx: AudioContext;
    try {
      ctx = new AudioContext();
    } catch {
      say('This browser cannot start audio recording.', 'bad');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (e) {
      void ctx.close().catch(() => {});
      const name = (e as DOMException | undefined)?.name ?? '';
      say(MIC_REASONS[name] ?? 'Could not open the microphone.', 'bad');
      return;
    }

    const run = ++attempt;
    setMode('loading');
    progressFill.style.transform = 'scaleX(0)';
    say(loadedModule ? 'Starting local speech model…' : 'Loading local speech engine…');

    try {
      loadedModule ??= await import('./dictate.ts');
    } catch {
      for (const t of stream.getTracks()) t.stop();
      void ctx.close().catch(() => {});
      if (run === attempt && d.isConnected) {
        setMode('idle');
        say('The dictation module did not arrive. Reload the page and try again.', 'bad');
      }
      return;
    }

    if (run !== attempt || !d.isConnected) {
      for (const t of stream.getTracks()) t.stop();
      void ctx.close().catch(() => {});
      return;
    }
    await loadedModule.dictator().start(stream, ctx, callbacks);
  }

  const form = h(
    'form',
    'feedback-form',
    h('p', 'feedback-sub', 'Type or dictate — works on Meta Quest too.'),
    label,
    input,
    progress,
    h('div', 'feedback-bar', dictateBtn, meter, count),
    note,
    h('div', 'acts', closeBtn, sendBtn),
  );

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (sending || mode === 'listening' || mode === 'transcribing') return;
    const message = input.value.trim();
    if (!message) {
      say('Write or dictate something first.', 'bad');
      input.focus();
      return;
    }
    sending = true;
    const prev = sendBtn.textContent;
    sendBtn.textContent = 'Sending…';
    setMode(mode);
    say('');
    const payload: Feedback = { message, dictated, page: location.pathname };
    void sendFeedback(payload).then((res) => {
      if (!d.isConnected) return;
      sending = false;
      sendBtn.textContent = prev;
      setMode(mode);
      if ('error' in res) {
        say(res.error, 'bad');
        return;
      }
      input.value = '';
      dictated = false;
      updateCount();
      say('Thank you — your feedback was sent.', 'good');
    });
  });

  const d = sheet('Send feedback', form);
  d.classList.add('feedback-sheet');
  const stopActive = () => {
    attempt++;
    if (mode === 'loading' || mode === 'listening') loadedModule?.dictator().cancel();
  };
  addEventListener('pagehide', stopActive);
  d.addEventListener('close', () => {
    stopActive();
    removeEventListener('pagehide', stopActive);
  });
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  if (matchMedia('(pointer: fine)').matches) input.focus();
}
