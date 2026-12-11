import React from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'framer-motion';
import AnimatedHeight from '../common/AnimatedHeight';

/** The site's ease-out, shared with `AnimatedHeight` and the closet re-sort. */
const EASE = [0.22, 1, 0.36, 1] as const;

interface ChartSwapProps {
    /** Which chart is showing. A change plays the swap. */
    swapKey: string;
    children: React.ReactNode;
}

/**
 * The chart under a segmented control, swapped rather than cut: the old chart
 * fades and lifts away while the new one rises in out of a soft blur, and the
 * box eases between their heights (`AnimatedHeight`), so nothing below jumps.
 *
 * The two overlap: `popLayout` lifts the outgoing chart out of the flow, so the
 * new one is measured and starts drawing at once rather than after the exit.
 * The new chart mounts fresh, so Highcharts still plays its own intro (the
 * donut sweeping round, the bars growing out) as it arrives.
 *
 * With reduced motion asked for, the lift and the blur drop and only the
 * cross-fade is left.
 */
const ChartSwap: React.FC<ChartSwapProps> = ({ swapKey, children }) => {
    const reduce = useReducedMotion();
    const blur = (px: number) => (reduce ? 'blur(0px)' : `blur(${px}px)`);

    return (
        <AnimatedHeight>
            <MotionConfig reducedMotion="user">
                {/* The outgoing chart is positioned against this while it fades. */}
                <div className="relative">
                    <AnimatePresence initial={false} mode="popLayout">
                        <motion.div
                            key={swapKey}
                            initial={{ opacity: 0, y: 12, filter: blur(6) }}
                            animate={{
                                opacity: 1,
                                y: 0,
                                filter: blur(0),
                                transition: { duration: 0.45, ease: EASE, delay: 0.06 },
                            }}
                            exit={{
                                opacity: 0,
                                y: -6,
                                filter: blur(4),
                                transition: { duration: 0.2, ease: 'easeOut' },
                            }}
                        >
                            {children}
                        </motion.div>
                    </AnimatePresence>
                </div>
            </MotionConfig>
        </AnimatedHeight>
    );
};

export default ChartSwap;
