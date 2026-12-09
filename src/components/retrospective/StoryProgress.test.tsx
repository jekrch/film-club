import { act, render } from '@testing-library/react';
import StoryProgress from './StoryProgress';

const current = (container: HTMLElement) =>
    container.querySelector('[aria-current="step"] span span') as HTMLElement;

describe('StoryProgress by hand', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const bar = (fillMs: number | null) => (
        <StoryProgress
            count={3}
            index={1}
            runMs={null}
            paused={false}
            fillMs={fillMs}
            accent="#c87"
            onSelect={() => {}}
        />
    );

    it('fills the current segment over the time its slide takes to come in', () => {
        const { container, rerender } = render(bar(null));
        expect(current(container).style.transform).toBe('scaleX(0)');
        rerender(bar(3200));
        act(() => jest.advanceTimersByTime(50));
        expect(current(container).style.transform).toBe('scaleX(1)');
        expect(current(container).style.transition).toContain('3200ms');
    });

    it('catches up quickly once the slide is landed early', () => {
        const { container, rerender } = render(bar(3200));
        act(() => jest.advanceTimersByTime(50));
        rerender(bar(0));
        expect(current(container).style.transition).toContain('250ms');
    });
});
