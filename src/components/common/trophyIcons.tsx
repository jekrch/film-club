import { useId, type JSX } from 'react';
import GoldGradient from './GoldGradient';
import { laurelBranch, round } from './laurel';
import { TrophyIcon } from '@heroicons/react/24/outline';

type IconProps = { className?: string };

/** The emblem's wreath: two open, airy branches whose stems cross at the foot. */
const WREATH = laurelBranch({
    cx: 100,
    cy: 100,
    r: 70,
    from: 84, // just past the bottom, so the two stems cross
    to: 242,
    leaves: 10,
    outer: 18,
    inner: 13,
    outerSpread: 0.7,
    innerSpread: 0.5,
    taper: 0.4,
    ramp: 0.75,
    width: 0.32,
    outerAt: 0.3,
    innerAt: 0.75,
    tipLength: 10,
    tipWidth: 2.2,
});

/** A five-pointed star at the wreath's heart. */
const STAR = (() => {
    const points: string[] = [];
    for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const reach = i % 2 ? 5.5 : 13;
        points.push(
            `${round(100 + reach * Math.cos(angle))} ${round(100 + reach * Math.sin(angle))}`
        );
    }
    return `M${points.join('L')}Z`;
})();

const WreathBranch = () => (
    <>
        <path d={WREATH.stem} />
        {WREATH.leaves.map((d) => (
            <path key={d} d={d} />
        ))}
    </>
);

// A laurel wreath round a star, engraved in gilt hairlines: the retrospective's
// festival laurel, opened out into a whole wreath. Seated once behind a trophy
// section's header, never per tile. The lines stay a hairline at any size
// (non-scaling strokes), and the mask fades the wreath out away from its corner.
// Pass position/size utilities via `className`; the host must be `relative
// overflow-hidden`.
export const TrophyEmblem = ({ className = '' }: IconProps) => {
    const gradient = useId();
    return (
        <svg
            viewBox="0 0 200 200"
            aria-hidden="true"
            className={`pointer-events-none absolute select-none rotate-[10deg] [&_path]:[vector-effect:non-scaling-stroke] opacity-[0.32] [mask-image:radial-gradient(circle_at_60%_40%,black_50%,transparent_95%)] ${className}`}
        >
            <defs>
                <GoldGradient id={gradient} x1="100" y1="25" x2="100" y2="180" />
            </defs>
            <g
                fill="none"
                stroke={`url(#${gradient})`}
                strokeWidth={1}
                strokeLinecap="round"
                strokeLinejoin="round"
            >
                <WreathBranch />
                <g transform="translate(200 0) scale(-1 1)">
                    <WreathBranch />
                </g>
                <path d={STAR} />
            </g>
        </svg>
    );
};

const svgBase = {
    viewBox: '0 0 24 24',
    fill: 'none' as const,
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
};

// "Bad Boy" — sunglasses, naturally
export const SunglassesIcon = ({ className }: IconProps) => (
    <svg className={className} {...svgBase}>
        <circle cx="6.5" cy="13.5" r="3.75" />
        <circle cx="17.5" cy="13.5" r="3.75" />
        <path d="M10.25 12.5c.9-.9 2.6-.9 3.5 0" />
        <path d="M2.75 10.5 4.5 8.5M21.25 10.5 19.5 8.5" />
    </svg>
);

// "Togetherness" — two souls, overlapping
export const TogethernessIcon = ({ className }: IconProps) => (
    <svg className={className} {...svgBase}>
        <circle cx="9" cy="12" r="5.5" />
        <circle cx="15" cy="12" r="5.5" />
    </svg>
);

// "Reframer" — viewfinder corners
export const ReframeIcon = ({ className }: IconProps) => (
    <svg className={className} {...svgBase}>
        <path d="M4 8.5V6a2 2 0 0 1 2-2h2.5" />
        <path d="M15.5 4H18a2 2 0 0 1 2 2v2.5" />
        <path d="M20 15.5V18a2 2 0 0 1-2 2h-2.5" />
        <path d="M8.5 20H6a2 2 0 0 1-2-2v-2.5" />
    </svg>
);

// "Helmet" — a hard hat
export const HelmetIcon = ({ className }: IconProps) => (
    <svg className={className} {...svgBase}>
        <path d="M3.5 16.5h17" />
        <path d="M5.5 16.5a6.5 6.5 0 0 1 13 0" />
        <path d="M10 10.2V7.5A1.5 1.5 0 0 1 11.5 6h1A1.5 1.5 0 0 1 14 7.5v2.7" />
    </svg>
);

// "In sickness and in health" — a heart with a pulse running through it
export const HeartPulseIcon = ({ className }: IconProps) => (
    <svg className={className} {...svgBase}>
        <path d="M12 20.5C12 20.5 4 16 4 10.5A4 4 0 0 1 12 8a4 4 0 0 1 8 2.5C20 16 12 20.5 12 20.5Z" />
        <path d="M6.5 11.5h2.5l1-2 1.5 4 1-2h3" />
    </svg>
);

// "Special Connection" — sparkles
export const SparklesIcon = ({ className }: IconProps) => (
    <svg className={className} {...svgBase}>
        <path d="M12 3.5 13.4 8.1 18 9.5 13.4 10.9 12 15.5 10.6 10.9 6 9.5 10.6 8.1 12 3.5Z" />
        <path d="M18.5 14.5 19.2 16.8 21.5 17.5 19.2 18.2 18.5 20.5 17.8 18.2 15.5 17.5 17.8 16.8 18.5 14.5Z" />
    </svg>
);

// "Alarm Clock" — twin bells and a face reading late
export const AlarmClockIcon = ({ className }: IconProps) => (
    <svg className={className} {...svgBase}>
        <circle cx="12" cy="13" r="7" />
        <path d="M12 9.5V13l2.25 1.75" />
        <path d="M3.75 7.25a3 3 0 0 1 3.5-3.5M20.25 7.25a3 3 0 0 0-3.5-3.5" />
        <path d="M7.25 18.5 5.5 20.5M16.75 18.5l1.75 2" />
    </svg>
);

// "Quick Change" — the magician's assistant, ta-da, in a brand-new dress
export const QuickChangeIcon = ({ className }: IconProps) => (
    <svg className={className} {...svgBase}>
        <circle cx="12" cy="4.25" r="1.75" />
        <path d="M10.25 7.75h3.5l-.75 4.25 4.5 7.75q-5.5 1.75-11 0l4.5-7.75Z" />
        <path d="M10.25 7.75 7 4.75M13.75 7.75 17 4.75" />
        <path d="M19.25 9 19.8 10.7 21.5 11.25 19.8 11.8 19.25 13.5 18.7 11.8 17 11.25 18.7 10.7Z" />
        <path d="M4.75 13.5v2.5M3.5 14.75h2.5" />
    </svg>
);

export type IconComponent = (props: IconProps) => JSX.Element;

// Keyword → emblem. Earliest-appearing keyword wins so combined awards
// ("both togetherness and bad boy") pick the one mentioned first.
const ICON_MAP: { keywords: string[]; Icon: IconComponent }[] = [
    { keywords: ['bad boy'], Icon: SunglassesIcon },
    { keywords: ['reframer', 'reframe'], Icon: ReframeIcon },
    { keywords: ['helmet'], Icon: HelmetIcon },
    { keywords: ['sickness', 'health'], Icon: HeartPulseIcon },
    { keywords: ['special connection', 'connection'], Icon: SparklesIcon },
    { keywords: ['togetherness'], Icon: TogethernessIcon },
    { keywords: ['alarm clock', 'alarm'], Icon: AlarmClockIcon },
    { keywords: ['quick change', 'quick-change'], Icon: QuickChangeIcon },
];

export const resolveTrophyIcon = (text: string): IconComponent => {
    const lower = text.toLowerCase();
    let bestIndex = Infinity;
    let bestIcon: IconComponent = TrophyIcon as IconComponent;

    ICON_MAP.forEach(({ keywords, Icon }) => {
        keywords.forEach((kw) => {
            const i = lower.indexOf(kw);
            if (i !== -1 && i < bestIndex) {
                bestIndex = i;
                bestIcon = Icon;
            }
        });
    });

    return bestIcon;
};
