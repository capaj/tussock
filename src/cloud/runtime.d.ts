// Only there on Cloudflare.

declare module 'cloudflare:workers' {
  export class DurableObject<E> {
    protected readonly ctx: import('./platform.ts').State;
    protected readonly env: E;
    constructor(ctx: import('./platform.ts').State, env: E);
  }
}
/** Both ends of a new line: the first is for the browser. */
declare const WebSocketPair: { new (): { 0: import('./platform.ts').Socket; 1: import('./platform.ts').Socket } };
/** Changes pages on their way out. */
declare class HTMLRewriter {
  on(what: string, by: { element(e: { setAttribute(name: string, value: string): void; setInnerContent(text: string): void; append(html: string, o?: { html: boolean }): void }): void }): this;
  transform(r: Response): Response;
}
