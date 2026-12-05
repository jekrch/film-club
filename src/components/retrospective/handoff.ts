/**
 * Carrying a face or a poster from one slide to the next.
 *
 * When the slide the reader is leaving and the one they're going to show the
 * same thing (the same film's poster, the same member's face), it flies from
 * where it was to where it will be instead of fading out and in again, so the
 * deck reads as one piece of film rather than a stack of cards. A member's
 * face on their title card flies up into their face in the progress bar as
 * they leave it, and back down if they return.
 *
 * Things that can be carried are marked `data-handoff` with a key (see
 * `posterHandoff` and `faceHandoff` in slides/shared). The deck snapshots the
 * marked things on the slide being left as the reader moves, then, once the
 * next slide is laid out, flies a copy of each one it finds there too.
 *
 * The copy flies in a layer of its own over the deck rather than inside
 * either slide, since each slide fades as a whole, and a thing inside one
 * can't be seen while its slide is at nothing. The thing it lands on stays
 * hidden under it until it has come in (its slide faded up, its line risen),
 * and only then does the copy go, so the swap can't be seen.
 *
 * Only something that will be in by about the time the copy lands is flown
 * to. A poster on a line that comes in later in the slide is left to come in
 * with its line: flown there early, its copy hung over an empty slide for
 * seconds, waiting.
 */

/** How long a flight takes, in ms. */
const FLIGHT_MS = 750;
/** Slow off the mark and slow into place, like the iris. */
const FLIGHT_EASE = 'cubic-bezier(0.6, 0, 0.2, 1)';
/** The most things carried at once, so a slide of posters doesn't become a flock. */
const MOST = 4;
/**
 * The latest, in ms from take-off, that what a copy flies to may finish
 * coming in. A line that comes in with its slide's headline is in a little
 * after the copy lands; a line later on in the slide is too late.
 */
const DUE_BY_MS = FLIGHT_MS + 700;
/**
 * How long a copy that has landed waits for what it landed on, in ms. Should
 * that still be on its way, the copy fades and leaves it to come in by itself,
 * rather than hanging there.
 */
const WAIT_MS = 400;

interface Box {
    x: number;
    y: number;
    width: number;
    height: number;
}

/** A thing on the slide being left, as it was when the reader moved. */
export interface Departure {
    element: HTMLElement;
    box: Box;
    /** On the slide (and so hidden as it leaves), or in the deck's own bar. */
    onSlide: boolean;
}

/** What the deck carries between one slide and the next, by key. */
export type Departures = Map<string, Departure>;

const marked = (root: ParentNode | null | undefined): HTMLElement[] =>
    root ? [...root.querySelectorAll<HTMLElement>('[data-handoff]')] : [];

const boxOf = (element: HTMLElement): Box => {
    const r = element.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
};

/** How much of an element can be seen, from its own opacity and every ancestor's up to `root`. */
const visibility = (element: HTMLElement, root: HTMLElement): number => {
    let seen = 1;
    for (let e: HTMLElement | null = element; e && e !== root; e = e.parentElement) {
        const style = getComputedStyle(e);
        if (style.visibility === 'hidden' && e !== element) return 0;
        seen *= Number(style.opacity);
    }
    return seen;
};

/**
 * How long until an element has finished coming in, in ms: the latest end
 * of anything still animating on it or on anything it's inside, up to
 * `root` (its line's rise and fade, its slide's). Null where the browser
 * can't say.
 */
const dueIn = (element: HTMLElement, root: HTMLElement): number | null => {
    let due = 0;
    for (let e: HTMLElement | null = element; e; e = e.parentElement) {
        if (typeof e.getAnimations !== 'function') return null;
        for (const animation of e.getAnimations()) {
            const end = Number(animation.effect?.getComputedTiming().endTime);
            // Something that never ends (a marquee) isn't arriving.
            if (!Number.isFinite(end)) continue;
            due = Math.max(due, end - Number(animation.currentTime ?? 0));
        }
        if (e === root) break;
    }
    return due;
};

const onScreen = (box: Box): boolean =>
    box.width > 0 &&
    box.height > 0 &&
    box.x + box.width > 0 &&
    box.y + box.height > 0 &&
    box.x < window.innerWidth &&
    box.y < window.innerHeight;

/**
 * Where an element will sit once everything around it has come to rest: its
 * place in the layout, read from offsets, which ignore the transforms it and
 * its slide are still arriving through (a line rising, a slide drifting in).
 * Scrolled containers on the way up are taken into account.
 */
const restingBox = (element: HTMLElement): Box => {
    let x = 0;
    let y = 0;
    let node: HTMLElement | null = element;
    while (node) {
        x += node.offsetLeft;
        y += node.offsetTop;
        const parent = node.offsetParent as HTMLElement | null;
        for (
            let a: HTMLElement | null = node.parentElement;
            a && a !== parent;
            a = a.parentElement
        ) {
            x -= a.scrollLeft;
            y -= a.scrollTop;
        }
        if (parent) {
            x += parent.clientLeft - parent.scrollLeft;
            y += parent.clientTop - parent.scrollTop;
        }
        node = parent;
    }
    return { x, y, width: element.offsetWidth, height: element.offsetHeight };
};

/**
 * The marked things on the slide being left, and those in the deck's bar, as
 * they are now: where on screen, and whether they can be seen. Only what's
 * fully in (not still arriving, not off screen) is carried.
 */
export const depart = (slide: HTMLElement | undefined, bar: HTMLElement | null): Departures => {
    const departures: Departures = new Map();
    const take = (element: HTMLElement, onSlide: boolean, root: HTMLElement) => {
        const key = element.dataset.handoff!;
        if (departures.has(key)) return;
        const box = boxOf(element);
        if (!onScreen(box) || visibility(element, root) < 0.9) return;
        departures.set(key, { element, box, onSlide });
    };
    if (slide) marked(slide).forEach((element) => take(element, true, slide));
    if (bar) marked(bar).forEach((element) => take(element, false, bar));
    return departures;
};

/** A transform that puts an element of `size` over `box`, scaled from its top left. */
const over = (box: Box, size: { width: number; height: number }): string =>
    `translate(${box.x}px, ${box.y}px) scale(${box.width / size.width}, ${box.height / size.height})`;

/**
 * Flies everything that left with the reader to its place on the new slide,
 * or in the bar. Something in the bar flies down to a slide only when that
 * slide has played before (`returning`): a slide meeting someone for the
 * first time, the welcome card, brings them in its own way.
 *
 * Returns a function that calls the whole thing off: copies gone, everything
 * shown again. The deck calls it when the reader moves on again mid-flight,
 * or closes the deck.
 */
export const land = (
    departures: Departures,
    slide: HTMLElement | undefined,
    bar: HTMLElement | null,
    layer: HTMLElement,
    deck: HTMLElement,
    returning: boolean
): (() => void) => {
    const hidden: HTMLElement[] = [];
    const copies: HTMLElement[] = [];
    let frame = 0;
    let off = false;

    const hide = (element: HTMLElement) => {
        element.style.visibility = 'hidden';
        hidden.push(element);
    };
    const show = (element: HTMLElement) => {
        element.style.visibility = '';
    };

    const arrivals = new Map<string, { element: HTMLElement; onSlide: boolean }>();
    marked(slide).forEach((element) => {
        const key = element.dataset.handoff!;
        if (!arrivals.has(key)) arrivals.set(key, { element, onSlide: true });
    });
    marked(bar).forEach((element) => {
        const key = element.dataset.handoff!;
        if (!arrivals.has(key)) arrivals.set(key, { element, onSlide: false });
    });

    const flights: { from: Departure; to: HTMLElement }[] = [];
    for (const [key, from] of departures) {
        if (flights.length >= MOST) break;
        const to = arrivals.get(key);
        if (!to || to.element === from.element) continue;
        // From the bar to the bar, nothing moves; from the bar down to a
        // slide, only to one that has played before.
        if (!from.onSlide && (!to.onSlide || !returning)) continue;
        flights.push({ from, to: to.element });
    }

    flights.forEach(({ from, to }) => {
        const toBox = restingBox(to);
        if (!onScreen(toBox)) return;
        // Not there till later in the slide: let it come in with its line.
        const due = dueIn(to, deck);
        if (due !== null && due > DUE_BY_MS) return;
        // The copy is made of the larger of the two, so it's never blown up
        // from something small; it's scaled down to fit the smaller.
        const source =
            from.box.width * from.box.height >= toBox.width * toBox.height ? from.element : to;
        const size = { width: source.offsetWidth, height: source.offsetHeight };
        if (!size.width || !size.height) return;

        const copy = source.cloneNode(true) as HTMLElement;
        copy.removeAttribute('data-handoff');
        copy.querySelectorAll('[data-handoff]').forEach((e) => e.removeAttribute('data-handoff'));
        Object.assign(copy.style, {
            position: 'fixed',
            left: '0',
            top: '0',
            margin: '0',
            width: `${size.width}px`,
            height: `${size.height}px`,
            boxSizing: 'border-box',
            transformOrigin: '0 0',
            opacity: '1',
            visibility: 'visible',
            pointerEvents: 'none',
            willChange: 'transform',
        });
        copy.setAttribute('aria-hidden', 'true');
        layer.appendChild(copy);
        copies.push(copy);

        if (from.onSlide) hide(from.element);
        hide(to);

        const flight = copy.animate(
            [{ transform: over(from.box, size) }, { transform: over(toBox, size) }],
            { duration: FLIGHT_MS, easing: FLIGHT_EASE, fill: 'forwards' }
        );

        // Once it has landed, wait a moment for what it landed on to come in:
        // its slide faded up and its line risen into place. Then, if that
        // came to rest somewhere a little different, glide over to it; then
        // swap. Should it not come in, the copy lets go of it.
        let started = 0;
        let last: Box | null = null;
        const watch = () => {
            if (off) return;
            const now = boxOf(to);
            const still =
                last !== null &&
                Math.abs(now.x - last.x) < 0.5 &&
                Math.abs(now.y - last.y) < 0.5 &&
                Math.abs(now.width - last.width) < 0.5;
            last = now;
            const ready = still && visibility(to, deck) > 0.98;
            if (!ready && performance.now() - started < WAIT_MS) {
                frame = requestAnimationFrame(watch);
                return;
            }
            if (!ready) {
                show(to);
                const go = copy.animate([{ opacity: 1 }, { opacity: 0 }], {
                    duration: 220,
                    easing: 'ease-in',
                    fill: 'forwards',
                });
                go.onfinish = () => copy.remove();
                return;
            }
            const settle = () => {
                show(to);
                // A breath of overlap, so the swap is never a blink.
                const fade = copy.animate([{ opacity: 1 }, { opacity: 0 }], {
                    duration: 120,
                    fill: 'forwards',
                });
                fade.onfinish = () => copy.remove();
            };
            const apart = Math.abs(now.x - toBox.x) + Math.abs(now.y - toBox.y);
            if (apart > 1 && onScreen(now)) {
                const glide = copy.animate(
                    [{ transform: over(toBox, size) }, { transform: over(now, size) }],
                    { duration: 200, easing: 'ease-out', fill: 'forwards' }
                );
                glide.onfinish = settle;
            } else {
                settle();
            }
        };
        flight.onfinish = () => {
            started = performance.now();
            if (!off) frame = requestAnimationFrame(watch);
        };
    });

    return () => {
        off = true;
        cancelAnimationFrame(frame);
        copies.forEach((copy) => copy.remove());
        hidden.forEach(show);
    };
};
