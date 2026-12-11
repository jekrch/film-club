import React from 'react';

/** Gold leaf, running warm into the deck's copper at the shadowed end. */
const GOLD_STOPS = [
    { offset: '0%', color: '#f6e3a1' },
    { offset: '45%', color: '#d9a534' },
    { offset: '100%', color: '#b76e41' },
];

/** The festival dressing's gold leaf, as an SVG gradient along the given line. */
const GoldGradient: React.FC<{
    id: string;
    x1: string;
    y1: string;
    x2: string;
    y2: string;
}> = ({ id, ...line }) => (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" {...line}>
        {GOLD_STOPS.map((stop) => (
            <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
        ))}
    </linearGradient>
);

export default GoldGradient;
