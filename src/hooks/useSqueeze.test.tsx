import React from 'react';
import { act, render } from '@testing-library/react';
import { MIN_SHRINK, useSqueeze } from './useSqueeze';

/**
 * jsdom neither lays out nor observes resizes, so the test stands in a frame
 * of a known height, content whose height follows `--squeeze` by a known
 * rule, and a ResizeObserver it can fire by hand.
 */
let observers: { callback: () => void }[] = [];

class FakeResizeObserver {
    constructor(callback: () => void) {
        observers.push({ callback });
    }
    observe() {}
    disconnect() {}
}

const Box: React.FC = () => {
    const fit = useSqueeze();
    return (
        <div ref={fit.frameRef} data-testid="frame">
            <div ref={fit.contentRef} data-testid="content" />
        </div>
    );
};

/**
 * A frame `room` tall whose content is `natural` tall, loses `give` at full
 * squeeze, and is drawn at whatever scale the hook shrinks it to.
 */
function mount(room: number, natural: number, give: number) {
    const view = render(<Box />);
    const frame = view.getByTestId('frame');
    const content = view.getByTestId('content');
    const height = () =>
        natural - give * parseFloat(frame.style.getPropertyValue('--squeeze') || '0');
    const scale = () => parseFloat(/scale\(([\d.]+)\)/.exec(content.style.transform)?.[1] ?? '1');
    Object.defineProperty(content, 'offsetHeight', { configurable: true, get: height });
    Object.defineProperty(frame, 'clientHeight', { configurable: true, get: () => room });
    Object.defineProperty(frame, 'scrollHeight', {
        configurable: true,
        get: () => Math.max(room, Math.ceil(height() * scale())),
    });
    act(() => observers.forEach((o) => o.callback()));
    return frame;
}

const squeezeOf = (frame: HTMLElement) => frame.style.getPropertyValue('--squeeze');
const shrinkOf = (frame: HTMLElement) => frame.dataset.shrink;

beforeEach(() => {
    observers = [];
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeResizeObserver;
});

afterEach(() => {
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
});

describe('useSqueeze', () => {
    it('leaves a slide that fits alone', () => {
        expect(squeezeOf(mount(600, 500, 300))).toBe('');
    });

    it('squeezes a slide that nearly fits just enough', () => {
        expect(squeezeOf(mount(600, 750, 300))).toBe('0.5');
    });

    it('finds the least squeeze to within a percent', () => {
        const squeeze = parseFloat(squeezeOf(mount(600, 700, 300)));
        expect(squeeze).toBeGreaterThanOrEqual(1 / 3);
        expect(squeeze).toBeLessThan(1 / 3 + 1 / 64);
    });

    it('shrinks a slide still a little too tall with everything given, just enough', () => {
        const frame = mount(600, 1000, 340);
        expect(squeezeOf(frame)).toBe('1');
        const shrink = parseFloat(shrinkOf(frame)!);
        expect(shrink).toBeLessThanOrEqual(600 / 660);
        expect(shrink).toBeGreaterThan(600 / 660 - 0.01);
    });

    it('leaves a slide that cannot fit even shrunk to scroll at full size', () => {
        // Even fully squeezed it's 50px more than the floor's shrink can save.
        const frame = mount(600, 600 / MIN_SHRINK + 300 + 50, 300);
        expect(squeezeOf(frame)).toBe('');
        expect(shrinkOf(frame)).toBeUndefined();
    });

    it('settles: measuring again gives the same answer', () => {
        const frame = mount(600, 750, 300);
        act(() => observers.forEach((o) => o.callback()));
        expect(squeezeOf(frame)).toBe('0.5');
    });
});
