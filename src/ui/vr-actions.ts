import type { Settings, VrAction } from '../game/settings.ts';
import { button, h, svg } from './h.ts';

// The arrows and impact marks must tell the story in a still picture. The headset prints menus onto a texture.
const stone = `
  <path fill="#abb1ab" d="M0 10 25 0 50 10 25 20Z"/>
  <path fill="#737e80" d="M0 10 25 20V47L0 37Z"/>
  <path fill="#4a555b" d="M25 20 50 10V37L25 47Z"/>
  <path fill="#cfd2c4" d="m8 10 12-5 5 2-12 5zm16 4 11-5 6 2-11 5Z"/>
  <path fill="#545f64" d="m3 17 10 4v5L3 22zm11 14 8 3v7l-8-3Z"/>
  <path fill="#949d99" d="m3 27 7 3v6l-7-3Z"/>
  <path fill="#657276" d="m29 23 10-4v5l-10 4zm10 6 8-3v7l-8 3Z"/>`;
const spark = `<path fill="#ffe2a0" d="m0-14 3 10 11-2-9 7 6 10-11-6-9 6 5-11-8-6 10 2Z"/>`;
const buttons = `
  <ellipse cx="153" cy="111" rx="112" ry="7" fill="#12180e" opacity=".5"/>
  <g transform="translate(200 46) scale(1.28)">${stone}</g>
  <path d="M108 45 212 65" stroke="#bce9c7" stroke-width="2.5" stroke-dasharray="6 5"/>
  <circle cx="212" cy="65" r="9" stroke="#e4ffe5" stroke-width="2.5" fill="#344637"/>
  <circle cx="212" cy="65" r="3" fill="#bcf0c4"/>
  <g transform="translate(46 16) rotate(12 38 40)">
    <path d="M17 7C7 7 4 16 6 29l6 51c2 14 20 15 26 2l12-38 19-4 3-20C71 7 36 2 17 7Z" fill="#a9b5b3"/>
    <path d="M16 12C3 23 12 41 16 85c3 7 13 7 15-1l9-45L24 25Z" fill="#f3efe0"/>
    <path d="M30 33q15 18-3 55 6-2 8-8l13-38Z" fill="#747e7f"/>
    <ellipse cx="38" cy="20" rx="34" ry="17" fill="#f2efdd"/>
    <ellipse cx="38" cy="19" rx="30" ry="14" fill="#343a3b"/>
    <path d="M22 10v9c0 6 16 6 16 0v-9Z" fill="#151c20"/>
    <ellipse cx="30" cy="10" rx="10" ry="5.5" fill="#747e7e"/>
    <ellipse cx="30" cy="9" rx="8" ry="4" fill="#505959"/>
    <ellipse cx="54" cy="17" rx="5" ry="3.5" fill="#c3ccbc"/>
    <ellipse cx="46" cy="25" rx="5" ry="3.5" fill="#a1ac9e"/>
    <path d="M49 40q11 0 19-5l-3 14-13 9-6-4Z" fill="#a4dd99" stroke="#d6ffbc" stroke-width="2"/>
  </g>
  <path d="M157 85q-13-13-36-13m9-10-12 10 11 10" fill="none" stroke="#c1ec9f" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
const swings = `
  <ellipse cx="77" cy="113" rx="61" ry="6" fill="#12180e" opacity=".6"/>
  <ellipse cx="229" cy="113" rx="51" ry="6" fill="#12180e" opacity=".6"/>
  <g transform="translate(40 73) scale(.93)">${stone}<path d="m30 7-5 5 6 3-8 5-6 7 3 7-5 5m8-19-9 1-4-5m14 4 9 6 4-6" fill="none" stroke="#29343a" stroke-width="2"/></g>
  <path d="M126 8Q62 5 45 58C69 17 100 19 126 8M218 9q62-2 69 60-14-46-69-60" fill="#eeb074"/>
  <path fill="#ffd491" d="m38 42 5 19 16-9-13 16-7-2zm239 17 10 8 7-14-4 21-5 1Z"/>
  <g transform="translate(90 56) rotate(-52)">
    <path fill="#a36a39" d="M-5-7H5V68H-5Z"/><path fill="#e7ac63" d="M-5-6H0V68H-5Z"/>
    <path fill="#75442d" d="M-6 43H6V65H-6Z"/><path stroke="#b57947" stroke-width="3" d="M-6 46 6 50m-12 3 12 4m-12 3 12 4"/>
    <path fill="#dce8e7" d="M-36 11-23-4-9-9H9L23-4 36 11 16 4H-16Z"/>
    <path fill="#80979e" d="M-36 11-19 0H19L36 11 16 5H-16Z"/>
    <path fill="#6c7d80" d="M-8-9H8V8H-8Z"/><path fill="#d0dede" d="M-8-9H3V6H-8Z"/>
  </g>
  <g transform="translate(225 72)">
    <path fill="#77718d" d="M0 2 14 8 43 2 28-4Z"/><path fill="#4c455f" d="M0 2 14 8V41L0 34Z"/>
    <path fill="#635c77" d="M14 8 43 2V35L14 41Z"/><path fill="#292638" d="m17 16 23-5v12l-23 5Z"/>
    <path fill="#ff9d67" d="m19 19 7 2v3l-7-1zm13-1 6-4v5l-6 2Z"/>
    <path fill="#ddd1ae" d="m9 8-7-19L17 4zm28-6 8-14-1 17Z"/>
  </g>
  <g transform="translate(184 86) rotate(74)">
    <path fill="#8a5331" d="M-4-3H4V32H-4Z"/>
    <path fill="#e0f6ed" d="M-7 0V-56L0-71 7-56V0Z"/>
    <path fill="#7fa6b6" d="M0 0V-71L7-56V0Z"/>
    <path fill="#eeb85f" d="M-18 2V-5H18V2ZM-6 26H6V34H-6Z"/>
  </g>
  <g transform="translate(76 82)">${spark}</g><g transform="translate(241 71) scale(.85)">${spark}</g>
  <path fill="#f6c67a" d="m93 72 8-3-4 7zm-38-3 7 2-3 4zm4 11-8-2 5 6zm197-24 6-7 1 5zm-22 0-5-6 6 1Z"/>`;

export function actionChoices(settings: Settings, select: (mode: VrAction) => void): HTMLElement {
  const options = h('div', 'vr-actions');
  const mark = () => {
    for (const b of options.children) {
      const active = (b as HTMLElement).dataset.mode === settings.vrAction;
      b.classList.toggle('on', active);
      b.setAttribute('aria-pressed', String(active));
    }
  };
  const add = (mode: VrAction, name: string, picture: string, how: string, effort: string) => {
    const b = button('', 'vr-action ' + mode, () => { select(mode); mark(); });
    b.dataset.mode = mode;
    b.append(svg('0 0 300 128', picture), h('strong', '', name), h('span', '', how), h('b', '', effort));
    options.append(b);
  };
  add('buttons', 'Button mashing', buttons, 'Aim with your main hand. Hold the trigger to mine or tap it to attack.', 'Easier on your arms and shoulders');
  add('swings', 'Full hand swings', swings, 'Swing your pickaxe into a block or your sword into an enemy. Each hit needs contact.', 'More effort. Leave room to swing.');
  mark();
  return options;
}
