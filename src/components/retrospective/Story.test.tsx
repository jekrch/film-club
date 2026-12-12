import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Slide, { Reveal } from './Slide';
import Story, { type StorySlide } from './Story';
import { usePlaying } from './slideClock';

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

    it('stops on a slide that asks it to, and tells the slide it is playing', () => {
        const Playing = () => <p>{usePlaying() ? 'playing' : 'still'}</p>;
        const onIndexChange = deck([{ id: 'a', node: <Playing />, stop: true }, slideOf('b', 3)]);
        expect(screen.getByText('playing')).toBeTruthy();
        act(() => jest.advanceTimersByTime(60000));
        expect(onIndexChange).not.toHaveBeenCalled();
    });

    it('keeps a slide’s own longer hold', () => {
        const onIndexChange = deck([{ ...slideOf('a', 3), holdMs: 15000 }, slideOf('b', 3)]);
        act(() => jest.advanceTimersByTime(14900));
        expect(onIndexChange).not.toHaveBeenCalled();
        act(() => jest.advanceTimersByTime(200));
        expect(onIndexChange).toHaveBeenCalledWith(1);
    });
});

/** A deck by hand, with its index driven from outside as the page drives it. */
const byHand = (slides: StorySlide[]) => {
    const onIndexChange = jest.fn();
    const at = (index: number) => (
        <MemoryRouter>
            <Story
                slides={slides}
                art={[]}
                index={index}
                onIndexChange={onIndexChange}
                onClose={() => {}}
                accent="#c87"
            />
        </MemoryRouter>
    );
    const view = render(at(0));
    const tap = (text: string) => {
        const target = view.getByText(text);
        fireEvent.pointerDown(target);
        fireEvent.pointerUp(target);
    };
    return { view, onIndexChange, tap, goTo: (index: number) => view.rerender(at(index)) };
};

/** A slide whose one line, `text`, comes in at `step`. */
const lineAt = (id: string, text: string, step: number): StorySlide => ({
    id,
    node: (
        <Slide>
            <Reveal step={step}>
                <p>{text}</p>
            </Reveal>
        </Slide>
    ),
});

describe('Story by hand', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('lands a slide that is still coming in before moving on', () => {
        const { onIndexChange, tap } = byHand([lineAt('a', 'late line', 6), lineAt('b', 'b', 0)]);
        tap('late line');
        expect(onIndexChange).not.toHaveBeenCalled();
        tap('late line');
        expect(onIndexChange).toHaveBeenCalledWith(1);
    });

    it('moves straight on once a slide has come in', () => {
        const { onIndexChange, tap } = byHand([lineAt('a', 'early line', 0), lineAt('b', 'b', 0)]);
        act(() => jest.advanceTimersByTime(2000));
        tap('early line');
        expect(onIndexChange).toHaveBeenCalledWith(1);
    });

    it('shows a slide it comes back to as it was left, without playing it again', () => {
        const { view, goTo } = byHand([lineAt('a', 'first slide', 4), lineAt('b', 'second', 0)]);
        const opacityOf = () =>
            Number((view.getByText('first slide').parentElement as HTMLElement).style.opacity);
        // Motion mounts `opacity: 0` as 0.001, so "not yet in" is near zero, not zero.
        expect(opacityOf()).toBeLessThan(0.01);
        goTo(1);
        goTo(0);
        expect(opacityOf()).toBe(1);
    });
});

describe('Story keys', () => {
    const keyed = (node: React.ReactNode) => {
        const onIndexChange = jest.fn();
        const onClose = jest.fn();
        const view = render(
            <MemoryRouter>
                <Story
                    slides={[
                        { id: 'a', node },
                        { id: 'b', node: <p>b</p> },
                    ]}
                    art={[]}
                    index={0}
                    onIndexChange={onIndexChange}
                    onClose={onClose}
                    accent="#c87"
                />
            </MemoryRouter>
        );
        return { view, onIndexChange, onClose };
    };

    it('leaves the arrows in a set of tabs to the tabs, but still closes on Escape', () => {
        const { view, onIndexChange, onClose } = keyed(
            <div role="tablist">
                <button type="button" role="tab">
                    one
                </button>
            </div>
        );
        const tab = view.getByRole('tab');
        fireEvent.keyDown(tab, { key: 'ArrowRight' });
        expect(onIndexChange).not.toHaveBeenCalled();
        fireEvent.keyDown(tab, { key: 'Escape' });
        expect(onClose).toHaveBeenCalled();
    });

    it('lets space press a focused button rather than move on', () => {
        const { view, onIndexChange } = keyed(<button type="button">press me</button>);
        fireEvent.keyDown(view.getByText('press me'), { key: ' ' });
        expect(onIndexChange).not.toHaveBeenCalled();
        fireEvent.keyDown(view.getByText('press me'), { key: 'ArrowRight' });
        expect(onIndexChange).toHaveBeenCalledWith(1);
    });
});
