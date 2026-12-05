import React from 'react';
import { Link } from 'react-router-dom';
import type { TeamMember } from '../../../types/team';
import CircularImage from '../../common/CircularImage';
import Slide, { Eyebrow, Masked, Reveal } from '../Slide';
import { FACE_RING, retrospectivePath } from './format';

interface MemberSendoffProps {
    year: number;
    member: TeamMember;
    /** The year isn't over, so the one after it is still to come. */
    inProgress: boolean;
    /** Their next year with a report after this one, or null when there's none yet. */
    following: number | null;
    /** The other members with a report this year. */
    others: TeamMember[];
    accent: string;
    /** Stills for the reel across the top. */
    reel?: string[];
}

/**
 * The member's deck signing off, as the club's does: their face, as it opened,
 * and see you next year — only for the year still running; a past year's after
 * it has come and gone, so that one points on to their next — then a door back
 * to the club's year and one into each of the others'.
 */
const MemberSendoff: React.FC<MemberSendoffProps> = ({
    year,
    member,
    inProgress,
    following,
    others,
    accent,
    reel,
}) => (
    <Slide reel={reel} className="text-center">
        <Reveal>
            <div
                className="mx-auto mb-6 w-fit rounded-full p-1"
                style={{ boxShadow: `0 0 0 2px ${accent}` }}
            >
                <CircularImage
                    src={member.image}
                    alt={member.name}
                    size="w-20 h-20 sm:w-24 sm:h-24"
                />
            </div>
            <Eyebrow color={accent}>The Criterion Club</Eyebrow>
        </Reveal>
        <h2 className="mt-4 font-serif text-5xl text-slate-50 sm:text-7xl">
            <Masked>{inProgress ? `See you in ${year + 1}` : `That was ${year}`}</Masked>
        </h2>
        <Reveal step={0.5}>
            {!inProgress && following !== null && (
                <Link
                    to={retrospectivePath(following, member.name)}
                    className="mt-5 inline-block font-serif text-lg italic underline-offset-4 hover:underline sm:text-xl"
                    style={{ color: accent }}
                >
                    On to {following} →
                </Link>
            )}
        </Reveal>
        <Reveal step={1}>
            <Link
                to={retrospectivePath(year)}
                className="mt-8 inline-block text-sm font-medium text-slate-200 underline-offset-4 hover:underline sm:text-base"
            >
                The club's year →
            </Link>
        </Reveal>
        {others.length > 0 && (
            <Reveal step={2}>
                <p className="mt-8 text-sm text-slate-400 sm:text-base">Everyone else's year</p>
                <nav
                    aria-label="Other members' retrospectives"
                    className="mt-4 flex flex-wrap justify-center gap-5 sm:gap-8"
                >
                    {others.map((other) => (
                        <Link
                            key={other.name}
                            to={retrospectivePath(year, other.name)}
                            className="group flex flex-col items-center gap-2"
                        >
                            <div
                                className="rounded-full p-0.5"
                                style={{ boxShadow: `0 0 0 2px ${FACE_RING}` }}
                            >
                                <CircularImage alt={other.name} size="w-14 h-14 sm:w-16 sm:h-16" />
                            </div>
                            <span className="text-sm font-medium text-slate-100">{other.name}</span>
                        </Link>
                    ))}
                </nav>
            </Reveal>
        )}
    </Slide>
);

export default MemberSendoff;
