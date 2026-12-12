import '@testing-library/jest-dom';
import { TextEncoder, TextDecoder } from 'util';

// jsdom does not provide TextEncoder/TextDecoder, which react-router v7 needs.
if (typeof globalThis.TextEncoder === 'undefined') {
    globalThis.TextEncoder = TextEncoder as typeof globalThis.TextEncoder;
}
if (typeof globalThis.TextDecoder === 'undefined') {
    globalThis.TextDecoder = TextDecoder as typeof globalThis.TextDecoder;
}

// The DOM shims below are skipped by a suite that opts into
// `@jest-environment node` (the worker's request handlers, which need the
// Fetch API's Request and Response that jsdom doesn't provide).
if (typeof window !== 'undefined') {
    // jsdom does no layout, so it implements no scrolling either: calling
    // `scrollIntoView` on a node throws rather than doing nothing. A no-op keeps a
    // component that scrolls something into view (WatchedPage, on arriving at a
    // named row) renderable in a test that only means to assert what it drew, and
    // gives `jest.spyOn` something to replace where the scroll itself is the
    // subject.
    if (typeof Element.prototype.scrollIntoView !== 'function') {
        Element.prototype.scrollIntoView = function scrollIntoView() {};
    }

    // Highcharts asks `CSS.supports` about the browser while it loads, and jsdom has
    // no `CSS` at all, so a test that imports Highcharts for its values (rather than
    // only its types) fails before it starts. Answering "no" to every feature is
    // what an older browser would say; Highcharts falls back accordingly.
    if (typeof globalThis.CSS?.supports !== 'function') {
        globalThis.CSS = { ...globalThis.CSS, supports: () => false } as typeof globalThis.CSS;
    }

    // jsdom has no canvas: `getContext` logs "Not implemented" and returns null.
    // Returning null quietly is all a component needs to skip drawing, as the
    // popcorn on the retrospective's pod slide does.
    HTMLCanvasElement.prototype.getContext = function getContext() {
        return null;
    } as typeof HTMLCanvasElement.prototype.getContext;
}
