import { lazy, useState, type ComponentType } from 'react';

/**
 * Route-level code splitting that never shows a loading state in practice.
 *
 * Every page but the three a visit usually starts on (home, films, a film) is
 * fetched as its own chunk, so a first visit downloads and parses only what
 * it shows. The rest are fetched once the first page has finished loading,
 * images included ({@link preloadWhenIdle}), and again on any sign that a link is about to be
 * followed ({@link preloadOnIntent}), so by the time someone navigates the
 * code is already here.
 *
 * Once it is, the page renders directly, not through `React.lazy`, so nothing
 * suspends: the navigation is as synchronous as before the split, and the
 * page-enter fade (`PageTransition`) plays on the page itself rather than on a
 * placeholder. `React.lazy` is the fallback for a page opened before its chunk
 * arrived, such as a shared link straight to the almanac.
 */

type PageModule = { default: ComponentType };

export type LazyPage = ComponentType & {
    /** Fetches the page's chunk. Safe to call any number of times. */
    preload: () => Promise<unknown>;
};

const RELOAD_KEY = 'lazy-page-reload-at';

/**
 * A chunk that fails to load is most likely one a deploy has replaced, asked
 * for by a page still running the old build. Reload once to pick up the new
 * one. A second failure within a minute is a real outage, and goes to the
 * error boundary instead of looping.
 */
const recoverFromStaleBuild = (error: unknown): Promise<PageModule> => {
    let last = 0;
    try {
        last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
        if (Date.now() - last > 60_000) {
            sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
            window.location.reload();
            // Hold the fallback on screen until the reload takes over.
            return new Promise(() => {});
        }
    } catch {
        // No sessionStorage: no way to guard a loop, so don't start one.
    }
    throw error;
};

export function lazyPage(load: () => Promise<PageModule>): LazyPage {
    let loaded: ComponentType | null = null;
    let pending: Promise<PageModule> | null = null;

    const preload = () =>
        (pending ??= load().then(
            (module) => {
                loaded = module.default;
                return module;
            },
            (error: unknown) => {
                // Forget the failure, so the next attempt fetches again.
                pending = null;
                throw error;
            }
        ));

    const Suspending = lazy(() => preload().catch(recoverFromStaleBuild));

    function Page() {
        // Chosen once per mount. Switching from the lazy wrapper to the loaded
        // component on a later render would remount the page and lose its state.
        const [Component] = useState<ComponentType>(() => loaded ?? Suspending);
        return <Component />;
    }

    return Object.assign(Page, { preload });
}

type Task = () => Promise<unknown>;

const whenIdle = (callback: () => void): (() => void) => {
    if (typeof window.requestIdleCallback === 'function') {
        const id = window.requestIdleCallback(callback, { timeout: 4000 });
        return () => window.cancelIdleCallback(id);
    }
    // Safari: no idle callback. A short delay still keeps it off the first paint.
    const id = window.setTimeout(callback, 300);
    return () => window.clearTimeout(id);
};

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const onScreen = (img: HTMLImageElement) => {
    const rect = img.getBoundingClientRect();
    return (
        rect.bottom > 0 &&
        rect.right > 0 &&
        rect.top < window.innerHeight &&
        rect.left < window.innerWidth
    );
};

/** Images still downloading that the visitor can see, or that load regardless. */
const imagesInFlight = () =>
    Array.from(document.images).filter(
        (img) => !img.complete && (img.loading !== 'lazy' || onScreen(img))
    );

const settled = (img: HTMLImageElement) =>
    new Promise<void>((resolve) => {
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
    });

/**
 * Resolves once the page's visible images have finished, or at `deadline`.
 *
 * Most posters and stills here start after the load event: their URLs come
 * from data a component reads or fetches once it has rendered. Preloading
 * a megabyte of page code in that window would take bandwidth from the very
 * images the visitor is waiting on, which on a phone delays them by seconds.
 * Re-checks after each wave, since one image arriving can render the next.
 */
const visibleImagesSettled = async (deadline: number) => {
    while (Date.now() < deadline) {
        const pending = imagesInFlight();
        if (pending.length === 0) {
            await sleep(500);
            if (imagesInFlight().length === 0) return;
            continue;
        }
        await Promise.race([
            Promise.all(pending.map(settled)),
            sleep(Math.max(0, deadline - Date.now())),
        ]);
    }
};

/** Longest the idle preloads wait on images before going ahead regardless. */
const IMAGE_WAIT_MS = 15_000;

/**
 * Runs `tasks` one after another, each in an idle moment. They start once the
 * window has loaded and the images on screen have finished, so none of it
 * competes with the page being opened. Failures are ignored: a page that
 * didn't preload still loads on demand. Returns a cancel function.
 */
export function preloadWhenIdle(tasks: Task[]): () => void {
    const queue = [...tasks];
    let cancelled = false;
    let cancelPending = () => {};

    const next = () => {
        const task = queue.shift();
        if (!task || cancelled) return;
        task()
            .catch(() => {})
            .finally(() => {
                if (!cancelled) cancelPending = whenIdle(next);
            });
    };
    const start = () => {
        visibleImagesSettled(Date.now() + IMAGE_WAIT_MS).then(() => {
            if (!cancelled) cancelPending = whenIdle(next);
        });
    };

    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });

    return () => {
        cancelled = true;
        cancelPending();
        window.removeEventListener('load', start);
    };
}

const INTENT_EVENTS = ['pointerover', 'focusin', 'touchstart'] as const;

/**
 * Preloads a page the moment a link to it is hovered, focused or touched,
 * ahead of the idle queue. Covers every in-app link at once: the hash router
 * renders them as `href="#/path"`. Returns a cancel function.
 */
export function preloadOnIntent(pageFor: (path: string) => LazyPage | undefined): () => void {
    const onIntent = (event: Event) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const href = target.closest('a[href^="#/"]')?.getAttribute('href');
        if (href)
            pageFor(href.slice(1))
                ?.preload()
                .catch(() => {});
    };
    for (const type of INTENT_EVENTS) {
        document.addEventListener(type, onIntent, { capture: true, passive: true });
    }
    return () => {
        for (const type of INTENT_EVENTS) {
            document.removeEventListener(type, onIntent, { capture: true });
        }
    };
}
