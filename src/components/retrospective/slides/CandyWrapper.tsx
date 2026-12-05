import React, { useId, useState } from 'react';
import { motion } from 'framer-motion';
import { PillarMark } from '../../layout/CorinthianPillar';
import { TURN_S } from './format';

/**
 * A pick still in its wrapper, as it came from the candy shop: a pillowy bar
 * sealed at both ends with crimped tabs, a cream label round its middle with
 * the club's mark on it. Drawn as plasticine rather than printed foil: soft
 * shading, a wet highlight down one side, a faint thumbprint grain over all
 * of it. Unwrapped, it wobbles, the top tab tears off and flies away, and the
 * rest of the wrapper drops off the poster.
 *
 * Everything is in the poster's own units, 100 wide and 150 tall, so the
 * wrapper fits a poster at any size. It stands a little proud of the poster
 * on every side, as a wrapper does, so nothing shows round it.
 */

/** A wrapper's colours: lit, as it is, shaded, and the ink printed on its label. */
interface Flavour {
    light: string;
    base: string;
    dark: string;
    ink: string;
}

/**
 * The shop's jars. Warm, a little dusty, as modelling clay comes. In an order
 * where no two neighbours are alike, the last coming round to the first.
 */
const FLAVOURS: Flavour[] = [
    // cherry
    { light: '#ef8a6f', base: '#c9473d', dark: '#7a2127', ink: '#6b1d22' },
    // mint
    { light: '#8ad6b4', base: '#46a283', dark: '#215f4c', ink: '#1b5243' },
    // tangerine
    { light: '#f8b56a', base: '#df7f2f', dark: '#8f441b', ink: '#7a3816' },
    // blueberry
    { light: '#8eabe6', base: '#4b70bd', dark: '#253d78', ink: '#21366a' },
    // bubblegum
    { light: '#f7aac5', base: '#da6f97', dark: '#8f375b', ink: '#7b2e4e' },
    // butterscotch
    { light: '#f8d983', base: '#e0ae3e', dark: '#95661c', ink: '#764f14' },
    // grape
    { light: '#b796e2', base: '#8158b6', dark: '#482b72', ink: '#3e2463' },
];

/** The wrapper's box, in poster units: how far it stands out past each side. */
const BOX = { x: -5, y: -12, w: 110, h: 174 } as const;

/** Where the poster is, as shares of the wrapper's box, for laying HTML over it. */
const pct = (v: number, of: number) => `${((v / of) * 100).toFixed(3)}%`;

/** The crimped tabs: their outer edge, where they meet the bar, and their teeth. */
const TAB = { top: -11, topSeam: 6, bottomSeam: 144, bottom: 161, teeth: 9, bite: 3.6 };

/** The bar's sides, which bulge a little past the tabs. */
const SIDE = { out: 3, bulge: 4.6 };

/** A tab's toothed edge at `y`, from `from` to `to`, its teeth biting `toward` the bar. */
const teeth = (y: number, from: number, to: number, toward: 1 | -1): string => {
    const n = TAB.teeth * 2;
    const points: string[] = [];
    for (let k = 1; k <= n; k++) {
        const x = from + ((to - from) * k) / n;
        points.push(`L ${x.toFixed(2)} ${(k % 2 ? y : y + TAB.bite * toward).toFixed(2)}`);
    }
    return points.join(' ');
};

/** The whole wrapper's outline: top tab, the bar's right side, bottom tab, left side. */
const OUTLINE = [
    `M 0 ${TAB.top + TAB.bite}`,
    teeth(TAB.top, 0, 100, 1),
    `L 100 ${TAB.topSeam - 1}`,
    `C 100 ${TAB.topSeam + 4} ${100 + SIDE.out} ${TAB.topSeam + 4} ${100 + SIDE.out} ${TAB.topSeam + 10}`,
    `C ${100 + SIDE.bulge} 60 ${100 + SIDE.bulge} 90 ${100 + SIDE.out} ${TAB.bottomSeam - 10}`,
    `C ${100 + SIDE.out} ${TAB.bottomSeam - 4} 100 ${TAB.bottomSeam - 4} 100 ${TAB.bottomSeam + 1}`,
    `L 100 ${TAB.bottom - TAB.bite}`,
    teeth(TAB.bottom, 100, 0, -1),
    `L 0 ${TAB.bottomSeam + 1}`,
    `C 0 ${TAB.bottomSeam - 4} ${-SIDE.out} ${TAB.bottomSeam - 4} ${-SIDE.out} ${TAB.bottomSeam - 10}`,
    `C ${-SIDE.bulge} 90 ${-SIDE.bulge} 60 ${-SIDE.out} ${TAB.topSeam + 10}`,
    `C ${-SIDE.out} ${TAB.topSeam + 4} 0 ${TAB.topSeam + 4} 0 ${TAB.topSeam - 1}`,
    'Z',
].join(' ');

/** The crimp's pleats: a fold at every tooth, lit and shaded in turn. */
const PLEATS = Array.from({ length: TAB.teeth * 2 - 1 }, (_, k) => ({
    x: (100 * (k + 1)) / (TAB.teeth * 2),
    lit: k % 2 === 1,
}));

/** The label: a hand-cut cream patch, not quite square at any corner. */
const LABEL =
    'M 20 54 C 40 51.6 62 52.6 81 54 Q 87 54.5 87.6 60 C 88.6 70 88.1 84 87.1 96 ' +
    'Q 86.6 101.6 80.6 102 C 60 104 40 103.4 19.6 102 Q 13.6 101.6 13.1 96 ' +
    'C 12.1 84 12.6 70 13.5 60 Q 14 54.6 20 54 Z';
const LABEL_BOX = { x: 13, y: 53, w: 75, h: 50 } as const;

/** Where the wrapper tears: a ragged line across the bar just under the top tab. */
const TEAR: [number, number][] = [
    0, 2.2, -1.4, 1.6, -2, 0.8, 2.4, -1.2, 1.4, -1.8, 2, -0.6, 1.8, -2.2, 1, 2.2, -1.4, 0.6, 1.8,
    -1, 0.4,
].map((dy, k, all) => [-6 + (112 * k) / (all.length - 1), 20 + dy]);
const TEAR_LINE = TEAR.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');

/** The tab torn off, and the rest of the wrapper, each cut out along the tear. */
const PIECES = {
    // Reaching a little under the sleeve, so no hairline shows where they meet.
    tab: `-10,-20 110,-20 ${[...TEAR]
        .reverse()
        .map(([x, y]) => `${x},${y + 1.5}`)
        .join(' ')}`,
    sleeve: `${TEAR_LINE} 110,170 -10,170`,
} as const;

type Piece = keyof typeof PIECES;

/**
 * One piece of the wrapper, drawn whole and cut out along the tear, with the
 * clay grain and its own shadow. Each piece is a picture of its own, drawn
 * once and then only moved.
 */
const WrapperPiece: React.FC<{ piece: Piece; flavour: Flavour; uid: string }> = ({
    piece,
    flavour: { light, base, dark },
    uid,
}) => {
    const id = (name: string) => `${uid}-${piece}-${name}`;
    const url = (name: string) => `url(#${id(name)})`;
    return (
        <svg
            viewBox={`${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`}
            className="absolute inset-0 h-full w-full overflow-visible"
            aria-hidden="true"
        >
            <defs>
                {/* Round, like a bar: lit down its left, shaded at its sides. */}
                <linearGradient id={id('round')} gradientUnits="userSpaceOnUse" x1="-4" x2="104">
                    <stop offset="0" stopColor={dark} />
                    <stop offset="0.1" stopColor={base} />
                    <stop offset="0.3" stopColor={light} />
                    <stop offset="0.55" stopColor={base} />
                    <stop offset="0.86" stopColor={base} />
                    <stop offset="1" stopColor={dark} />
                </linearGradient>
                {/* The lamp is above: the top catches it, the bottom falls away. */}
                <linearGradient id={id('fall')} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
                    <stop offset="0.22" stopColor="#fff" stopOpacity="0" />
                    <stop offset="0.75" stopColor="#000" stopOpacity="0" />
                    <stop offset="1" stopColor="#000" stopOpacity="0.3" />
                </linearGradient>
                <linearGradient id={id('card')} x1="0" x2="0.4" y1="0" y2="1">
                    <stop offset="0" stopColor="#fbf1da" />
                    <stop offset="1" stopColor="#e9d6ae" />
                </linearGradient>
                <clipPath id={id('cut')}>
                    <polygon points={PIECES[piece]} />
                </clipPath>
                <clipPath id={id('shape')}>
                    <path d={OUTLINE} />
                </clipPath>
                {/* Plasticine: a soft grain lit from the upper left, then a
                shadow on whatever it lies on. */}
                <filter
                    id={id('clay')}
                    x="-15%"
                    y="-10%"
                    width="130%"
                    height="125%"
                    colorInterpolationFilters="sRGB"
                >
                    <feTurbulence
                        type="fractalNoise"
                        baseFrequency="0.075"
                        numOctaves="2"
                        seed="11"
                        result="grain"
                    />
                    <feDiffuseLighting
                        in="grain"
                        surfaceScale="1.3"
                        lightingColor="#fff"
                        result="lit"
                    >
                        <feDistantLight azimuth="235" elevation="58" />
                    </feDiffuseLighting>
                    <feComposite
                        in="lit"
                        in2="SourceGraphic"
                        operator="arithmetic"
                        k1="0.3"
                        k3="0.75"
                        result="clay"
                    />
                    <feComposite in="clay" in2="SourceGraphic" operator="in" result="shaped" />
                    <feDropShadow
                        in="shaped"
                        dx="0"
                        dy="2.6"
                        stdDeviation="2.2"
                        floodColor="#000"
                        floodOpacity="0.5"
                    />
                </filter>
                <filter id={id('soft')} x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="2" />
                </filter>
                <filter id={id('softer')} x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="0.6" />
                </filter>
            </defs>

            <g clipPath={url('cut')}>
                <g filter={url('clay')}>
                    <path d={OUTLINE} fill={url('round')} />
                    <g clipPath={url('shape')}>
                        <rect x="-6" y="-12" width="112" height="174" fill={url('fall')} />

                        {/* The tabs, pressed flat and pleated. */}
                        {[
                            [TAB.top, TAB.topSeam + 1],
                            [TAB.bottomSeam - 1, TAB.bottom],
                        ].map(([y0, y1]) => (
                            <g key={y0}>
                                <rect
                                    x="-6"
                                    y={y0}
                                    width="112"
                                    height={y1 - y0}
                                    fill={dark}
                                    opacity="0.2"
                                />
                                {PLEATS.map(({ x, lit }) => (
                                    <line
                                        key={x}
                                        x1={x}
                                        x2={x}
                                        y1={y0}
                                        y2={y1}
                                        stroke={lit ? '#fff' : dark}
                                        strokeOpacity={lit ? 0.32 : 0.45}
                                        strokeWidth="1.3"
                                        strokeLinecap="round"
                                    />
                                ))}
                            </g>
                        ))}
                        {/* Where each tab is pressed shut. */}
                        <path
                            d={`M -6 ${TAB.topSeam} Q 50 ${TAB.topSeam + 4} 106 ${TAB.topSeam}`}
                            fill="none"
                            stroke={dark}
                            strokeOpacity="0.55"
                            strokeWidth="1.4"
                        />
                        <path
                            d={`M -6 ${TAB.topSeam + 1.6} Q 50 ${TAB.topSeam + 5.6} 106 ${TAB.topSeam + 1.6}`}
                            fill="none"
                            stroke="#fff"
                            strokeOpacity="0.25"
                            strokeWidth="1"
                        />
                        <path
                            d={`M -6 ${TAB.bottomSeam} Q 50 ${TAB.bottomSeam - 4} 106 ${TAB.bottomSeam}`}
                            fill="none"
                            stroke={dark}
                            strokeOpacity="0.55"
                            strokeWidth="1.4"
                        />

                        {/* Cream bands either side of the label. */}
                        {[42, 110].map((y) => (
                            <path
                                key={y}
                                d={`M -6 ${y} Q 50 ${y - 2.5} 106 ${y} L 106 ${y + 3.4} Q 50 ${y + 0.9} -6 ${y + 3.4} Z`}
                                fill="#f6e8c8"
                                opacity="0.9"
                            />
                        ))}

                        {/* The label, a little raised off the bar. */}
                        <path
                            d={LABEL}
                            fill="#000"
                            opacity="0.3"
                            transform="translate(1.2 2.2)"
                            filter={url('softer')}
                        />
                        <path d={LABEL} fill={url('card')} />
                        <path
                            d={LABEL}
                            fill="none"
                            stroke={dark}
                            strokeOpacity="0.45"
                            strokeWidth="1"
                            transform="translate(50 78) scale(0.9) translate(-50 -78)"
                        />

                        {/* The wet shine plasticine takes under a lamp. */}
                        <ellipse
                            cx="13"
                            cy="78"
                            rx="4.5"
                            ry="40"
                            fill="#fff"
                            opacity="0.4"
                            filter={url('soft')}
                        />
                        <ellipse
                            cx="96"
                            cy="84"
                            rx="2"
                            ry="34"
                            fill={light}
                            opacity="0.55"
                            filter={url('soft')}
                        />
                        <ellipse
                            cx="12"
                            cy="30"
                            rx="1.8"
                            ry="5.5"
                            fill="#fff"
                            opacity="0.85"
                            filter={url('softer')}
                        />
                        <ellipse
                            cx="14.5"
                            cy="120"
                            rx="1.3"
                            ry="3.2"
                            fill="#fff"
                            opacity="0.6"
                            filter={url('softer')}
                        />
                    </g>
                </g>
            </g>
        </svg>
    );
};

/** The torn edge: the paper's pale inside, showing along the tear once it opens. */
const TornEdge: React.FC<{ at: number; uid: string }> = ({ at, uid }) => (
    <motion.svg
        viewBox={`${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`}
        className="absolute inset-0 h-full w-full overflow-visible"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: at, duration: 0.05 }}
        aria-hidden="true"
    >
        <defs>
            <clipPath id={`${uid}-tear`}>
                <path d={OUTLINE} />
            </clipPath>
        </defs>
        <polyline
            points={TEAR_LINE}
            fill="none"
            stroke="#fbf3e2"
            strokeWidth="1.8"
            strokeLinejoin="round"
            clipPath={`url(#${uid}-tear)`}
        />
    </motion.svg>
);

/** Seconds into an unwrapping: the wobble, the tab tearing away, the rest dropping off. */
const WOBBLE_S = 0.24;
const TEAR_AT = 0.2;
const DROP_AT = 0.28;
const DROP_S = TURN_S - DROP_AT;

/**
 * A card dealt wrapped, unwrapped at `at` seconds: the wrapper until then,
 * the poster after, hopping up a little as the wrapper drops off it. Once
 * the wrapper is gone it's gone from the page, and the poster is drawn as it
 * always was. The poster is the same element throughout, so it's never
 * loaded twice.
 *
 * The poster is hidden under it until the tear, so the wobble can't show a
 * corner of it early. `flip` sends the tab off to the left instead, so a hand
 * doesn't throw every one the same way.
 */
export const Unwrapping: React.FC<{
    at: number;
    /** Which jar it came from: any count, going round the jars in order. */
    flavour: number;
    flip?: boolean;
    children: React.ReactNode;
}> = ({ at, flavour, flip = false, children }) => {
    const [over, setOver] = useState(false);
    const uid = useId().replace(/[^a-zA-Z0-9-]/g, '');
    const colours = FLAVOURS[flavour % FLAVOURS.length];
    const away = flip ? -1 : 1;
    const box = {
        left: pct(BOX.x, 100),
        top: pct(BOX.y, 150),
        width: pct(BOX.w, 100),
        height: pct(BOX.h, 150),
    };

    return (
        <div className="relative">
            <motion.div
                className="relative will-change-transform"
                initial={{ opacity: 0, y: '0%' }}
                animate={{ opacity: 1, y: ['0%', '0%', '-7%', '0%', '-1.5%', '0%'] }}
                transition={{
                    opacity: { delay: at + TEAR_AT, duration: 0 },
                    y: {
                        delay: at + DROP_AT,
                        duration: 0.55,
                        times: [0, 0.15, 0.45, 0.72, 0.86, 1],
                        ease: ['linear', 'easeOut', 'easeIn', 'easeOut', 'easeIn'],
                    },
                }}
            >
                {children}
            </motion.div>
            {!over && (
                <motion.div
                    className="pointer-events-none absolute will-change-transform"
                    style={{ ...box, transformOrigin: '50% 60%' }}
                    initial={{ rotate: 0, scaleX: 1, scaleY: 1 }}
                    animate={{
                        rotate: [0, -2, 1.6, -0.8, 0],
                        scaleX: [1, 1.04, 0.99, 1.01, 1],
                        scaleY: [1, 0.95, 1.025, 0.995, 1],
                    }}
                    transition={{ delay: at, duration: WOBBLE_S, ease: 'easeInOut' }}
                    aria-hidden="true"
                >
                    {/* The tab, torn off and tossed up and away. */}
                    <motion.div
                        className="absolute inset-0 will-change-transform"
                        style={{ transformOrigin: '50% 10%' }}
                        initial={{ x: '0%', y: '0%', rotate: 0, opacity: 1 }}
                        animate={{
                            x: ['0%', `${away * 14}%`, `${away * 34}%`],
                            y: ['0%', '-24%', '-4%'],
                            rotate: [0, away * 28, away * 70],
                            opacity: [1, 1, 0],
                        }}
                        transition={{
                            delay: at + TEAR_AT,
                            duration: 0.6,
                            times: [0, 0.4, 1],
                            ease: ['easeOut', 'easeIn'],
                        }}
                    >
                        <WrapperPiece piece="tab" flavour={colours} uid={uid} />
                        <TornEdge at={at + TEAR_AT} uid={uid} />
                    </motion.div>
                    {/* The rest, sliding down off the poster as it falls away. */}
                    <motion.div
                        className="absolute inset-0 will-change-transform"
                        initial={{ y: '0%', rotate: 0, opacity: 1 }}
                        animate={{
                            y: ['0%', '-3%', '45%', '100%'],
                            rotate: [0, 0, -away * 5, -away * 10],
                            opacity: [1, 1, 1, 0],
                        }}
                        // A tug up, then it falls, gathering speed, still
                        // solid until it's most of the way off the poster.
                        transition={{
                            delay: at + DROP_AT,
                            duration: DROP_S,
                            times: [0, 0.18, 0.7, 1],
                            ease: ['easeOut', 'easeIn', 'linear'],
                        }}
                        onAnimationComplete={() => setOver(true)}
                    >
                        <WrapperPiece piece="sleeve" flavour={colours} uid={uid} />
                        <TornEdge at={at + TEAR_AT} uid={uid} />
                        {/* The club's mark, printed on the label. */}
                        <div
                            className="absolute flex items-center justify-center"
                            style={{
                                left: pct(LABEL_BOX.x - BOX.x, BOX.w),
                                top: pct(LABEL_BOX.y - BOX.y, BOX.h),
                                width: pct(LABEL_BOX.w, BOX.w),
                                height: pct(LABEL_BOX.h, BOX.h),
                                color: colours.ink,
                            }}
                        >
                            <PillarMark className="h-[72%] w-auto opacity-85 [&_g]:text-[color:inherit]" />
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </div>
    );
};
