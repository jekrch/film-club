import React from 'react';
import { motion } from 'framer-motion';
import { useArrival, useStill } from '../slideClock';
import { MOTION } from './format';
import { Sheen } from './shared';

/*
 * A follow spot finding something in a dark house: the house goes in dark, the
 * light swells onto the thing, and then the house comes up for the rest. All in
 * seconds from the slide's start.
 */
const ARRIVES_AT = 0.25;
const SPOT_AT = 0.55;
const SPOT_S = 1.3;
const HOUSE_UP_AT = 1.7;
const HOUSE_UP_S = 1.4;

/** The house in the dark, to lie over the slide's art (see `Slide`'s `backdrop`). */
export const HouseDark: React.FC = () => {
    const still = useStill();
    if (still) return null;
    return (
        <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-page"
            initial={{ opacity: 0.9 }}
            animate={{ opacity: 0 }}
            transition={{ duration: HOUSE_UP_S, delay: HOUSE_UP_AT, ease: 'easeInOut' }}
        />
    );
};

/**
 * The thing the spot finds: it arrives all but unlit, a soft warm light swells
 * from a point onto it and stays, and it brightens as the light reaches it. On
 * a settled slide, or for reduced motion, it's simply there in its light.
 */
export const Spotlit: React.FC<{ className?: string; children: React.ReactNode }> = ({
    className = '',
    children,
}) => {
    const still = useStill();
    useArrival(SPOT_AT + SPOT_S);
    return (
        <div className={`relative isolate w-fit ${className}`}>
            <motion.div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-[45%] -z-10"
                style={{
                    background:
                        'radial-gradient(closest-side, rgba(255,236,200,0.34), rgba(255,236,200,0.14) 55%, transparent)',
                }}
                initial={still ? false : { opacity: 0, transform: 'scale(0.3)' }}
                animate={{ opacity: 1, transform: 'scale(1)' }}
                transition={{ duration: SPOT_S, delay: SPOT_AT, ease: MOTION.land.ease }}
            />
            <motion.div
                className="relative"
                initial={still ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ ...MOTION.whisper, delay: ARRIVES_AT }}
            >
                {children}
                <motion.div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-sm bg-black"
                    initial={still ? false : { opacity: 0.75 }}
                    animate={{ opacity: 0 }}
                    transition={still ? { duration: 0 } : { duration: SPOT_S, delay: SPOT_AT }}
                />
                {/* Once lit, the light catches it, the way it catches the closing one-sheet. */}
                <Sheen at={SPOT_AT + SPOT_S - 0.2} className="rounded-sm" />
            </motion.div>
        </div>
    );
};
