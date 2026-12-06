import React, { useRef } from 'react';
import { motion } from 'framer-motion';
import { useSqueeze } from '../../hooks/useSqueeze';
import { useArrival, useSettled, useStill } from './slideClock';
import { useFollow } from './useFollow';
import { useGlide } from './useGlide';
import { usePin } from './usePin';
import { ARRIVE_S, beat, MOTION, revealMotion } from './slides/format';

interface SlideProps {
    children: React.ReactNode;
    /**
     * The slide's reel of film. The deck draws the reel itself, one strip that
     * runs on from slide to slide (see Story); a slide with stills here makes
     * room for it at its top on a phone.
     */
    reel?: string[];
    /**
     * On a phone, run the reel behind the slide rather than above it, so
     * something tall can rise over it and use the height the reel would take.
     */
    reelBehind?: boolean;
    /**
     * Where the words sit: centred, or down at the bottom like a title over a
     * frame, for a slide that lets the film's stills fill the screen.
     */
    align?: 'center' | 'bottom';
    /** Something to lay over the art behind the slide, under its words. */
    backdrop?: React.ReactNode;
    /**
     * Something on the slide the reader can swap, such as which panel is open.
     * When it changes, the slide's words glide to where the new content puts
     * them rather than jump there (see {@link useGlide}).
     */
    glideKey?: unknown;
    className?: string;
}

/**
 * One viewport-high panel of the deck.
 *
 * It fills the space above the deck's bottom bar, which is where the
 * soundtrack's player lives, so nothing on a slide is ever drawn under it.
 * The art behind it belongs to the deck, which keeps one wall for every slide;
 * a slide may ask for the deck's reel of film, which runs across its top on
 * a phone and through the bottom bar on anything wider.
 *
 * A slide that is only a little too tall for the room is squeezed to fit: the
 * dimensions it has marked as able to give way (see `give` and
 * {@link useSqueeze}) give just as much as it takes, and if that isn't quite
 * enough the whole slide is shrunk a touch. One that is too tall for that
 * scrolls at full size, holding its headline at the top (see {@link usePin})
 * and following its lines down as they come in (see {@link useFollow}).
 */
const Slide: React.FC<SlideProps> = ({
    children,
    reel,
    reelBehind = false,
    align = 'center',
    backdrop,
    glideKey,
    className = '',
}) => {
    const fit = useSqueeze();
    const band = useRef<HTMLDivElement>(null);
    const hasReel = !!reel?.length;
    /** The reel takes room at the top: on a phone, unless it runs behind. */
    const reelAbove = hasReel && !reelBehind;
    usePin(fit.frameRef, fit.contentRef, band, reelAbove);
    useFollow(fit.frameRef, fit.contentRef, useSettled());
    // After the squeeze and the pin, so it measures the slide as they leave it.
    useGlide(fit.contentRef, glideKey);
    return (
        <div className="absolute inset-0 flex flex-col overflow-hidden pt-8 sm:pt-9">
            {backdrop}
            {/* Behind a held headline on a slide that scrolls (see usePin). */}
            <div
                ref={band}
                aria-hidden="true"
                className="retro-pin-band pointer-events-none absolute inset-x-0"
                style={{ display: 'none' }}
            />
            {/* On a phone the deck's reel runs right under the progress bar, and
            this is its room: the reel's height, h-14 of frames between two
            h-2.5 margins (see PhoneReel in Story). Wider, it runs through the
            deck's bottom bar instead. */}
            {reelAbove && <div className="h-[4.75rem] shrink-0 sm:hidden" aria-hidden="true" />}
            {/* Without a reel, a phone starts the slide level with the close
            button rather than below it, and the eyebrow keeps clear of it. */}
            <div
                ref={fit.frameRef}
                data-clear-close={reelAbove ? undefined : ''}
                className={`group/slide retro-scrollbar relative flex min-h-0 w-full flex-1 flex-col overflow-x-hidden overflow-y-auto px-6 pb-6 sm:px-12 sm:pt-1 sm:pb-6 lg:px-20 ${
                    reelAbove ? 'pt-6' : 'pt-2'
                } ${className}`}
            >
                {/* Auto margins in a scrolling column: centred when the slide fits,
                and nothing at all when it doesn't, so a tall slide starts at
                the top rather than being cut off above it. The padding is a
                little heavier below than above, which sets the centre a touch
                high, where it reads as centred. */}
                <div
                    ref={fit.contentRef}
                    className={`w-full max-w-3xl ${align === 'bottom' ? 'mx-auto mt-auto' : 'm-auto'}`}
                >
                    {children}
                </div>
            </div>
        </div>
    );
};

/**
 * A line of a slide that comes in at `step` (see {@link beat}): step 0 is the
 * headline, which arrives alone and holds a moment before the rest follows,
 * so the slide reads as being told rather than assembled. On a settled slide
 * it's simply there.
 */
export const Reveal: React.FC<{
    step?: number;
    children: React.ReactNode;
    className?: string;
}> = ({ step = 0, children, className }) => {
    const settled = useSettled();
    useArrival(beat(step) + ARRIVE_S);
    return (
        <motion.div className={className} {...revealMotion(step, settled)}>
            {children}
        </motion.div>
    );
};

/** Between one word starting to rise and the next. */
const MASK_EVERY_S = 0.045;
/** A masked line starts this long after its step's beat, behind the eyebrow above it. */
const MASK_AFTER_S = 0.2;
/**
 * Each word's window: generous on every side but the bottom edge's, so
 * ascenders, accents and italic overhangs are never shaved, and deep enough
 * below for descenders. A word starts far enough down to be wholly under it.
 */
const MASK_WINDOW = 'inset(-0.45em -0.3em -0.28em -0.3em)';
const MASK_FROM = 'translateY(2.1em)';

/** One word of a {@link Masked} line, rising into its window on its own beat. */
const MaskedWord: React.FC<{
    at: number;
    className?: string;
    children: React.ReactNode;
}> = ({ at, className = '', children }) => (
    <span className="inline-block" style={{ clipPath: MASK_WINDOW }}>
        <motion.span
            className={`inline-block ${className}`}
            initial={{ transform: MASK_FROM }}
            animate={{ transform: 'translateY(0em)', transitionEnd: { transform: 'none' } }}
            exit={{
                opacity: 0,
                transform: ['translateY(0em)', 'translateY(-0.12em)'],
                transition: { ...MOTION.leave, delay: 0.12 },
            }}
            transition={{ ...MOTION.land, delay: at }}
        >
            {children}
        </motion.span>
    </span>
);

/**
 * A line's pieces with each run of text joined up, so "December" and ", so
 * far" written as two expressions are split as the words a reader sees, and
 * a comma never becomes a box of its own that the line could break before.
 */
const joinText = (nodes: React.ReactNode[]): React.ReactNode[] =>
    nodes.reduce<React.ReactNode[]>((joined, node) => {
        const last = joined[joined.length - 1];
        const text = typeof node === 'string' || typeof node === 'number';
        if (text && (typeof last === 'string' || typeof last === 'number')) {
            joined[joined.length - 1] = `${last}${node}`;
        } else if (node !== null && node !== undefined && typeof node !== 'boolean') {
            joined.push(text ? String(node) : node);
        }
        return joined;
    }, []);

/**
 * Splits a line into its words, each to rise on its own, keeping the spaces
 * between them as text so the line wraps (and balances) as it always did.
 * An element with words inside, such as an <em> or a link, is split through,
 * its words given `wordClassName`; one without (a year that flips) rises whole.
 */
const splitWords = (
    node: React.ReactNode,
    next: () => number,
    wordClassName: string | undefined
): React.ReactNode => {
    if (typeof node === 'string' || typeof node === 'number') {
        return String(node)
            .split(/(\s+)/)
            .map((part, i) =>
                !part || /^\s+$/.test(part) ? (
                    part
                ) : (
                    <MaskedWord key={i} at={next()} className={wordClassName}>
                        {part}
                    </MaskedWord>
                )
            );
    }
    if (Array.isArray(node)) {
        return joinText(node).map((child, i) => (
            <React.Fragment key={i}>{splitWords(child, next, wordClassName)}</React.Fragment>
        ));
    }
    if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
        if (node.type === React.Fragment || node.props.children !== undefined) {
            return React.cloneElement(
                node,
                undefined,
                splitWords(node.props.children, next, wordClassName)
            );
        }
        return <MaskedWord at={next()}>{node}</MaskedWord>;
    }
    return node;
};

/** How many words {@link splitWords} will make of a line. */
const countWords = (node: React.ReactNode): number => {
    if (typeof node === 'string' || typeof node === 'number') {
        return String(node).split(/\s+/).filter(Boolean).length;
    }
    if (Array.isArray(node)) {
        return joinText(node).reduce((n: number, child) => n + countWords(child), 0);
    }
    if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
        return node.type === React.Fragment || node.props.children !== undefined
            ? countWords(node.props.children)
            : 1;
    }
    return 0;
};

/**
 * A headline that rises into place a word at a time, each word from behind
 * its own edge, the way a title is set in a title sequence: one line of type
 * appearing, not a block fading up. Place it inside the headline's element,
 * outside any {@link Reveal}, so nothing fades it as it rises; it comes in
 * just after the eyebrow above it, at `step`. On a settled slide, or for
 * reduced motion, it's simply there.
 */
export const Masked: React.FC<{
    step?: number;
    /** For each word, as a link's words need its hover underline (words are boxes of their own). */
    wordClassName?: string;
    children: React.ReactNode;
}> = ({ step = 0, wordClassName, children }) => {
    const still = useStill();
    const start = beat(step) + MASK_AFTER_S;
    const words = countWords(children);
    useArrival(start + Math.max(0, words - 1) * MASK_EVERY_S + MOTION.land.duration);
    if (still) return <>{children}</>;
    let n = 0;
    return <>{splitWords(children, () => start + n++ * MASK_EVERY_S, wordClassName)}</>;
};

/**
 * The line that names a slide: set like a heading in a printed programme. On a
 * phone it keeps clear of the close button; on a centred slide it keeps as
 * clear on the other side too, so it stays centred.
 */
export const Eyebrow: React.FC<{ children: React.ReactNode; color?: string }> = ({
    children,
    color,
}) => (
    <p
        data-eyebrow=""
        className="font-serif text-xl italic leading-snug text-slate-300 group-data-[clear-close]/slide:pr-12 group-[[data-clear-close].text-center]/slide:pl-12 sm:text-2xl sm:group-data-[clear-close]/slide:pr-0 sm:group-[[data-clear-close].text-center]/slide:pl-0"
        style={color ? { color } : undefined}
    >
        {children}
    </p>
);

export default Slide;
