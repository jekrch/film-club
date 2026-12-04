import { act, fireEvent, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Slide, { Reveal } from './Slide';
import Story, { type StorySlide } from './Story';

/** A slide of `words` words, its last line coming in at `step`. */
const slideOf = (id: string, words: number, step = 0): StorySlide => ({
    id,
    node: (
        <Slide>
            <Reveal step={step}>
                <p>{Array.from({ length: words }, () => 'word').join(' ')}</p>
            </Reveal>
        </Slide>
    ),
});

const deck = (slides: StorySlide[]) => {
    const onIndexChange = jest.fn();
    const view = render(
        <MemoryRouter>
            <Story
                slides={slides}
                art={[]}
                index={0}
                onIndexChange={onIndexChange}
                onClose={() => {}}
                accent="#c87"
            />
        </MemoryRouter>
    );
    // Set it playing itself.
    fireEvent.click(view.getByRole('button', { name: 'Play the slides automatically' }));
    return onIndexChange;
};

describe('Story on autoplay', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('moves on from a slide with little on it after the least hold', () => {
        const onIndexChange = deck([slideOf('a', 3), slideOf('b', 3)]);
        act(() => jest.advanceTimersByTime(5900));
        expect(onIndexChange).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(200));
        expect(onIndexChange).toHaveBeenCalledWith(1);
    });

    it('holds a slide with more to read for as long as it takes', () => {
        // 1.4 s for the headline, 60 words at 4 a second, then 2 s: 18.4 s.
        const onIndexChange = deck([slideOf('a', 60), slideOf('b', 3)]);
        act(() => jest.advanceTimersByTime(18300));
        expect(onIndexChange).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(200));
        expect(onIndexChange).toHaveBeenCalledWith(1);
    });

    it('waits for a line that comes in late', () => {
        // Step 12 is in at 1.8 + 11 × 0.7 + 1.1 = 10.6 s; held 2 s more.
        const onIndexChange = deck([slideOf('a', 3, 12), slideOf('b', 3)]);
        act(() => jest.advanceTimersByTime(12500));
        expect(onIndexChange).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(200));
        expect(onIndexChange).toHaveBeenCalledWith(1);
    });

    it('keeps a slide’s own longer hold', () => {
        const onIndexChange = deck([{ ...slideOf('a', 3), holdMs: 15000 }, slideOf('b', 3)]);
        act(() => jest.advanceTimersByTime(14900));
        expect(onIndexChange).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(200));
        expect(onIndexChange).toHaveBeenCalledWith(1);
    });
});
