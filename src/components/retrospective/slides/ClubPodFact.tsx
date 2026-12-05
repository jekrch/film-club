import React from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import type { PopcornPodFact } from '../../../config/retrospective';
import { give } from '../../../hooks/useSqueeze';
import Slide, { Eyebrow } from '../Slide';
import { useArrival, useStill } from '../slideClock';
import { leaveMotion, MOTION, riseInto } from './format';
import { Headshot } from './shared';

interface ClubPodFactProps {
    fact: PopcornPodFact;
    accent: string;
}

/** When each part arrives, in seconds: the face, then what they did, then where. */
const AT = { label: 0.3, face: 0.8, line: 1.5, credits: 3.2, nextCredit: 0.6 } as const;

const Arrive: React.FC<{ at: number; className?: string; children: React.ReactNode }> = ({
    at,
    className,
    children,
}) => {
    const still = useStill();
    useArrival(at + MOTION.settle.duration);
    return (
        <motion.div
            className={className}
            {...riseInto(14, still)}
            {...leaveMotion(at > 1 ? 2 : 0)}
            transition={{ ...MOTION.settle, delay: at }}
        >
            {children}
        </motion.div>
    );
};

/** A still from one of their credits, captioned with the title and who they played. */
const Credit: React.FC<{ credit: PopcornPodFact['credits'][number] }> = ({ credit }) => {
    const still = (
        <img
            src={credit.still}
            alt={`${credit.title} (${credit.year})`}
            className="aspect-video w-full rounded-sm object-cover shadow-lg ring-1 ring-slate-100/10"
        />
    );
    return (
        <figure className="w-full">
            {credit.to ? (
                <Link
                    to={credit.to}
                    className="block transition-transform will-change-transform hover:scale-[1.02]"
                >
                    {still}
                </Link>
            ) : (
                still
            )}
            <figcaption className="mt-2">
                <span className="block font-serif text-lg leading-tight text-slate-50 sm:text-xl">
                    <em>{credit.title}</em> ({credit.year})
                </span>
                <span className="block text-sm text-amber-300/90">{credit.role}</span>
            </figcaption>
        </figure>
    );
};

/**
 * A bonus after the popcorn pods: someone who turns up in both worlds, their
 * face, the fact, and a still from each of the places they turned up.
 */
const ClubPodFact: React.FC<ClubPodFactProps> = ({ fact, accent }) => (
    <Slide className="text-center">
        <Arrive at={AT.label}>
            <Eyebrow color={accent}>Bonus fun fact</Eyebrow>
        </Arrive>
        <Arrive at={AT.face} className="mt-4 flex flex-col items-center">
            <Headshot
                src={fact.person.image}
                name={fact.person.name}
                accent={accent}
                size="h-24 w-24 sm:h-28 sm:w-28"
            />
            <p className="mt-2 font-serif text-2xl text-slate-50 sm:text-3xl">{fact.person.name}</p>
        </Arrive>
        <Arrive at={AT.line}>
            <p className="mx-auto mt-3 max-w-2xl text-balance font-serif text-xl leading-snug text-slate-200 sm:text-2xl">
                {fact.line}
            </p>
        </Arrive>
        <div
            className="mx-auto grid max-w-2xl grid-cols-2 gap-4 sm:gap-8"
            style={{ marginTop: give('2rem', '0.75rem') }}
        >
            {fact.credits.map((credit, i) => (
                <Arrive key={credit.title} at={AT.credits + i * AT.nextCredit}>
                    <Credit credit={credit} />
                </Arrive>
            ))}
        </div>
    </Slide>
);

export default ClubPodFact;
