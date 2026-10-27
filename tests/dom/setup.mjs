import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/', pretendToBeVisual: true
});
for (const key of ['window', 'document', 'navigator', 'Node', 'Element', 'HTMLElement', 'Document',
  'Event', 'MouseEvent', 'CustomEvent', 'MutationObserver', 'HTMLInputElement', 'HTMLButtonElement']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
}
globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
globalThis.fetch = async () => { throw new Error('DOM regression tests must not use the network'); };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Legacy storage accessed'); } });
await import('@angular/compiler');
