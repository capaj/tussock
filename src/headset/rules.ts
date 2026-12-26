// Which part of the style sheet a picture of the page needs. All of it would make every picture three times as slow.

/** What has to occur on a page before a selector can find anything there: tags, .classes and #ids, all of them, and lists of which one has to hold. */
export type Needs = readonly (string | readonly Needs[])[];
/** What a rule says, and for whom. */
export interface Rule { readonly says: string; readonly who: readonly { readonly text: string; readonly needs: Needs }[] }
/** As much of a rule of the browser as is read here. */
interface Source { readonly cssText?: string; readonly selectorText?: string; readonly style?: { readonly cssText: string }; readonly conditionText?: string; readonly cssRules?: Iterable<Source> }

/** Goes through a text and tells where something is that is neither in brackets nor in quotes. */
function* open(text: string, from = 0): Generator<number> {
  let deep = 0, quote = '';
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (c === '\\') i++;
    else if (quote) { if (c === quote) quote = ''; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === '(' || c === '[') deep++;
    else if (c === ')' || c === ']') { if (!--deep) yield i; } else if (!deep) yield i;
  }
}
/** Cuts a text at every such sign. */
function cut(text: string, sign: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const i of open(text)) if (text[i] === sign) { out.push(text.slice(from, i)); from = i + 1; }
  return [...out, text.slice(from)].map((s) => s.trim()).filter(Boolean);
}

/** Never true in a picture: nobody points at it. */
const MOMENTS = /^(hover|active|focus|focus-visible|focus-within)$/;
/** Reads a selector. null: in a picture it never finds anything. */
export function needs(selector: string): Needs | null {
  const out: (string | Needs[])[] = [];
  for (let i = 0; i < selector.length;) {
    const [all, kind = '', name = ''] = /^(::?|[.#])?([\w-]+|\*)/.exec(selector.slice(i)) ?? [];
    if (!all) { i = selector[i] === '[' ? selector.indexOf(']', i) + 1 : i + 1; continue; }
    i += all.length;
    let inside = '';
    if (selector[i] === '(') { const end: number = open(selector, i).next().value ?? selector.length; inside = selector.slice(i + 1, end); i = end + 1; }
    if (kind === ':') {
      if (MOMENTS.test(name)) return null;
      if (name !== 'is' && name !== 'where') continue;
      const some = cut(inside, ',').map(needs).filter((n) => n !== null);
      if (!some.length) return null;
      out.push(some);
    } else if (kind !== '::' && name !== '*') out.push(kind + name);
  }
  return out;
}
/** Does all of it occur? */
export const met = (n: Needs, there: ReadonlySet<string>): boolean => n.every((one) => (typeof one === 'string' ? there.has(one) : one.some((l) => met(l, there))));

/** What nobody sees in a picture. */
const IDLE = /^(animation|transition|cursor|pointer-events|touch-action|user-select|-webkit-user-select|will-change|scrollbar-|overscroll-)/;
/** Reads a style sheet. `holds`: whether what a rule asks of the screen is true. */
export function read(sheet: Iterable<Source>, holds: (media: string) => boolean): Rule[] {
  const out: Rule[] = [];
  for (const { selectorText: who, style, conditionText: media, cssRules: more } of sheet) {
    if (who && style) {
      const says = cut(style.cssText, ';').filter((s) => !IDLE.test(s)).join(';'), all = cut(who, ',').flatMap((text) => { const n = needs(text); return n ? [{ text: text.replace(/(^|[\s(>+~])html\b/g, '$1svg:where(:root)'), needs: n }] : []; });
      if (says && all.length) out.push({ says, who: all });
    } else if (media && more && holds(media)) out.push(...read(more, holds));
  }
  return out;
}

/** The words of some markup that rules can ask for. */
export function words(markup: string): Set<string> {
  const out = new Set<string>();
  for (const [, tag, classes] of markup.matchAll(/<([a-zA-Z][\w-]*)|\sclass="([^"]*)"/g)) if (tag) out.add(tag); else for (const c of classes!.split(' ')) if (c) out.add(`.${c}`);
  return out;
}
/** Those rules that find something on such a page. The page itself is the picture, an `svg` that is `.worn`, and in it lies `#ui`. */
export function wanted(rules: readonly Rule[], there: ReadonlySet<string>): string {
  const all = new Set([...there, 'html', '.worn', '#ui', 'div']);
  let out = '';
  for (const { says, who } of rules) { const l = who.filter((w) => met(w.needs, all)); if (l.length) out += `${l.map((w) => w.text).join()}{${says}}`; }
  return out;
}
