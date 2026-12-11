import React, { useId } from 'react';
import { motion } from 'framer-motion';
import { resolveTrophyIcon } from '../../common/trophyIcons';
import { useStill } from '../slideClock';
import { beat, MOTION, SETTLE } from './format';
import GoldGradient from '../../common/GoldGradient';
import { laurelBranch, leafPath } from '../../common/laurel';

/**
 * Film-festival dressing for the trophy slides: the laurel branches that frame
 * an "official selection", and a gilded palm frond of the kind a festival hands
 * its top prize in. The gold and the laurel geometry are shared with the site's
 * trophy sections (`common/laurel`, `common/GoldGradient`).
 */

/** The selection laurel: a tall, close branch, thirteen leaves up its outer side. */
const { stem: LAUREL_STEM, leaves: LAUREL_LEAVES } = laurelBranch({
    cx: 62,
    cy: 50,
    r: 44,
    from: 102, // the stem's foot, low on the left
    to: 250, // its tip, high on the left
    leaves: 13,
    outer: 12,
    inner: 9.5,
    outerSpread: 0.62,
    innerSpread: 0.42,
    taper: 0.45,
    ramp: 0.7,
    width: 0.25,
    outerAt: 0.3,
    innerAt: 0.8,
    tipLength: 7,
    tipWidth: 1.3,
});

/**
 * One laurel branch, the left of a pair; `flip` for the right. Size it by
 * height (it is half as wide as it is tall).
 */
export const Laurel: React.FC<{ flip?: boolean; className?: string }> = ({
    flip = false,
    className = '',
}) => {
    const gradient = useId();
    return (
        <svg
            viewBox="11 4 45 93"
            aria-hidden="true"
            className={`shrink-0 ${flip ? '-scale-x-100' : ''} ${className}`}
        >
            <defs>
                <GoldGradient id={gradient} x1="30" y1="2" x2="30" y2="98" />
            </defs>
            <path
                d={LAUREL_STEM}
                fill="none"
                stroke={`url(#${gradient})`}
                strokeWidth="0.9"
                strokeLinecap="round"
            />
            <g fill={`url(#${gradient})`}>
                {LAUREL_LEAVES.map((d) => (
                    <path key={d} d={d} />
                ))}
            </g>
        </svg>
    );
};

/*
 * The palm frond: a rib curving from its stalk up to a tip, with slender
 * leaflets off both sides, longest at the middle and drawn back towards the
 * tip, the way a palm leaf lies.
 */
const RIB: [number, number][] = [
    [26, 192],
    [42, 70],
    [168, 18],
];

const ribAt = (t: number): { point: [number, number]; tangent: [number, number] } => {
    const [p0, p1, p2] = RIB;
    const u = 1 - t;
    const point: [number, number] = [
        u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
        u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ];
    const dx = 2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
    const dy = 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
    const len = Math.hypot(dx, dy) || 1;
    return { point, tangent: [dx / len, dy / len] };
};

const FROND_RIB = `M${RIB[0].join(' ')}Q${RIB[1].join(' ')} ${RIB[2].join(' ')}`;

const FROND_LEAFLETS: string[] = (() => {
    const leaflets: string[] = [];
    const count = 24;
    for (let i = 0; i < count; i++) {
        // The stalk is bare for its first stretch.
        const t = 0.2 + (0.78 * i) / (count - 1);
        const { point, tangent } = ribAt(t);
        const normal: [number, number] = [-tangent[1], tangent[0]];
        const reach = 54 * Math.pow(Math.sin(Math.PI * Math.min(1, (t - 0.12) / 0.92)), 0.7) + 6;
        ([1, -1] as const).forEach((side) => {
            // Swept back towards the tip at about forty degrees.
            const dx = tangent[0] * 0.78 + normal[0] * 0.62 * side;
            const dy = tangent[1] * 0.78 + normal[1] * 0.62 * side;
            const len = Math.hypot(dx, dy);
            const tip: [number, number] = [
                point[0] + (dx / len) * reach,
                point[1] + (dy / len) * reach,
            ];
            leaflets.push(leafPath(point, tip, 1.9));
        });
    }
    return leaflets;
})();

/** Leaflets come off the rib two at a time, one each side. */
const FROND_PAIRS: string[][] = Array.from({ length: FROND_LEAFLETS.length / 2 }, (_, i) =>
    FROND_LEAFLETS.slice(i * 2, i * 2 + 2)
);

/** When the frond starts to grow, and how long its rib takes to draw, in seconds. */
const GROW_AT = beat(0);
const GROW_S = 1.8;

/**
 * A gilded palm frond, large and faint, for lying behind a slide. The host
 * positions it with `className`; it fades off at its stalk so it never ends
 * in a hard edge. It grows in: the rib draws itself up from the stalk, and the
 * leaflets open off it in turn as it passes. On a settled slide, or for reduced
 * motion, it's simply there.
 */
export const PalmFrond: React.FC<{ className?: string }> = ({ className = '' }) => {
    const gradient = useId();
    const still = useStill();
    return (
        <svg
            viewBox="0 0 200 200"
            aria-hidden="true"
            className={`pointer-events-none select-none overflow-visible [mask-image:linear-gradient(to_top_right,transparent_8%,black_45%)] ${className}`}
        >
            <defs>
                <GoldGradient id={gradient} x1="170" y1="10" x2="20" y2="190" />
            </defs>
            <motion.path
                d={FROND_RIB}
                fill="none"
                stroke={`url(#${gradient})`}
                strokeWidth="1.6"
                strokeLinecap="round"
                initial={still ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: GROW_S, delay: GROW_AT, ease: SETTLE }}
            />
            <g fill={`url(#${gradient})`}>
                {FROND_PAIRS.map((pair, i) => (
                    <motion.g
                        key={pair[0]}
                        initial={still ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{
                            ...MOTION.whisper,
                            delay: GROW_AT + 0.25 + (i / FROND_PAIRS.length) * GROW_S,
                        }}
                    >
                        {pair.map((d) => (
                            <path key={d} d={d} />
                        ))}
                    </motion.g>
                ))}
            </g>
        </svg>
    );
};

/** The gold the festival dressing is gilded in, for the marks that sit beside it. */
export const GILT = '#e3c172';

/**
 * An award's emblem, engraved rather than struck: a hairline gilt ring with the
 * emblem drawn in the same gold, nothing filled, so it sits with the laurels.
 * It comes in with whatever line it sits on.
 */
export const Emblem: React.FC<{ award: string }> = ({ award }) => {
    const Icon = resolveTrophyIcon(award);
    return (
        <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full sm:h-10 sm:w-10"
            style={{ color: GILT, boxShadow: `inset 0 0 0 1px ${GILT}80` }}
        >
            <Icon className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
        </span>
    );
};

/**
 * A count of trophies in its laurel wreath, like a festival's official
 * selection, with "trophies won" beside it as the deck sets every headline
 * figure.
 */
export const WreathedCount: React.FC<{ count: number }> = ({ count }) => (
    <div className="mt-3 flex items-center gap-3 sm:gap-5">
        <div className="flex shrink-0 items-center">
            <Laurel className="h-24 w-auto sm:h-36" />
            <p className="-mx-0.5 font-figures lining-nums text-[4.5rem] leading-none text-slate-50 sm:-mx-1 sm:text-[6.5rem]">
                {count}
            </p>
            <Laurel flip className="h-24 w-auto sm:h-36" />
        </div>
        <p className="max-w-[9em] font-serif text-2xl leading-tight text-slate-200 sm:text-3xl">
            {count === 1 ? 'trophy won' : 'trophies won'}
        </p>
    </div>
);
