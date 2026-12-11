import classNames from 'classnames';
import { useId, useRef } from 'react';
import { MotionConfig, motion, type Transition } from 'framer-motion';

interface CategorySelectorProps<T extends string> {
    categories: T[];
    /** The segment label for each category. */
    labels: Record<T, string>;
    selectedCategory: T;
    onSelectCategory: (category: T) => void;
    /** Names the group for assistive tech ("Chart", "Shade by"). */
    ariaLabel?: string;
    /** `xs` for a secondary control inside a chart (the calendar's shading). */
    size?: 'sm' | 'xs';
    className?: string;
}

/** A short, nearly unsprung glide: quick to land, with no wobble at the end. */
const PILL_GLIDE: Transition = { type: 'spring', bounce: 0.12, duration: 0.42 };

const SEGMENT_SIZE = {
    sm: 'px-3 py-1.5 text-[11px] sm:px-3.5',
    xs: 'px-2.5 py-1 text-[10px]',
} as const;

/**
 * A segmented control: the options in one hairline tray, the selected one
 * lifted on a lighter fill that glides to each new selection. Lighter rather than darker, as the site's chips are,
 * because sections are transparent and a dark fill would vanish into the page.
 *
 * On a narrow screen the tray fills the width and scrolls sideways if its
 * labels don't fit, rather than wrapping into a ragged second row.
 */
const CategorySelector = <T extends string>({
    categories,
    labels,
    selectedCategory,
    onSelectCategory,
    ariaLabel,
    size = 'sm',
    className,
}: CategorySelectorProps<T>) => {
    const trayRef = useRef<HTMLDivElement>(null);
    const pillId = `segment-pill-${useId()}`;

    const select = (category: T, target: HTMLElement) => {
        onSelectCategory(category);
        // Bring a half-hidden segment fully into the scrolled tray, without
        // moving the page.
        const tray = trayRef.current;
        if (tray && tray.scrollWidth > tray.clientWidth) {
            // The tray is `relative`, so offsets are measured from it.
            const left = target.offsetLeft;
            const right = left + target.offsetWidth;
            if (left < tray.scrollLeft || right > tray.scrollLeft + tray.clientWidth) {
                tray.scrollTo({ left: left - 16, behavior: 'smooth' });
            }
        }
    };

    return (
        <MotionConfig reducedMotion="user">
            {/* `layoutScroll`: the tray scrolls sideways on a phone, and the pill's
                glide has to be measured against that scroll, not the page. */}
            <motion.div
                ref={trayRef}
                layoutScroll
                role="group"
                aria-label={ariaLabel}
                className={classNames(
                    'scrollbar-none relative max-w-full overflow-x-auto',
                    className
                )}
            >
                <div
                    className={classNames(
                        'inline-flex min-w-full gap-1 rounded-lg border border-slate-700/60 bg-slate-800/30 p-1 sm:min-w-0',
                        size === 'xs' && 'rounded-md p-0.5'
                    )}
                >
                    {categories.map((category) => {
                        const active = selectedCategory === category;
                        return (
                            <button
                                key={category}
                                type="button"
                                onClick={(e) => select(category, e.currentTarget)}
                                aria-pressed={active}
                                className={classNames(
                                    // font-medium on both states: a weight change on
                                    // selection re-measures the label and shoves the
                                    // rest of the row sideways.
                                    'relative flex-1 whitespace-nowrap rounded-md font-medium uppercase tracking-[0.12em] transition-colors duration-300 sm:flex-none',
                                    'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/50',
                                    SEGMENT_SIZE[size],
                                    size === 'xs' && 'rounded',
                                    active
                                        ? 'text-slate-100'
                                        : 'text-slate-400 hover:bg-slate-700/30 hover:text-slate-100'
                                )}
                            >
                                {/* One pill per tray, shared by `layoutId`, so a
                                    new selection glides it across rather than
                                    lighting a different segment. */}
                                {active && (
                                    <motion.span
                                        layoutId={pillId}
                                        className={classNames(
                                            'absolute inset-0 rounded-md bg-slate-700/70 shadow-sm shadow-black/30 ring-1 ring-inset ring-white/[0.04]',
                                            size === 'xs' && 'rounded'
                                        )}
                                        transition={PILL_GLIDE}
                                        aria-hidden="true"
                                    />
                                )}
                                <span className="relative">{labels[category]}</span>
                            </button>
                        );
                    })}
                </div>
            </motion.div>
        </MotionConfig>
    );
};

export default CategorySelector;
