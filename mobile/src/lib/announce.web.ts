/** The element has to be there for a moment before the words come into it: only then are they read out. */
const SOON = 100;
/** So long a browser has to read them. Then they go, so that nobody who moves through the page comes across them a second time. */
const READ_OUT = 5000;

let region: HTMLElement | null = null;
let timers: ReturnType<typeof setTimeout>[] = [];

/** Reads words out once to whoever uses a screen reader, after what is being said just now. The focus stays where it is. */
export function announce(words: string) {
  if (!region) {
    region = document.createElement('div');
    region.setAttribute('aria-live', 'polite');
    Object.assign(region.style, { position: 'absolute', top: '0', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)' });
    document.body.append(region);
  }
  const here = region;
  timers.forEach(clearTimeout);
  timers = [setTimeout(() => { here.textContent = words; }, SOON), setTimeout(() => { here.textContent = ''; }, READ_OUT)];
}
