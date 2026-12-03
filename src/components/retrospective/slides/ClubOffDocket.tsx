import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { fetchFilmSummary } from '../../../api/filmSummaries';
import { getTeamMemberByName } from '../../../types/team';
import { isImageSource } from '../../../utils/imageUrl';
import type { ClubRetrospective } from '../../../utils/retrospectiveUtils';
import Slide, { Eyebrow, Reveal } from '../Slide';
import { give } from '../../../hooks/useSqueeze';
import FeatureStill from '../FeatureStill';
import { FaceStack, MemberFace, Poster } from './shared';
import { prefersReducedMotion } from '../../../utils/motion';
import {
    ARRIVE_S,
    beat,
    FACE_RING,
    listNames,
    offDocketSteps,
    revealMotion,
    SETTLE,
} from './format';

interface ClubOffDocketProps {
    offDocket: NonNullable<ClubRetrospective['offDocket']>;
    sharedStills: string[];
    accent: string;
}

/**
 * What we watched on our own, between screenings: everyone's logs as entries,
 * never as club films. Each member's count stands on its own; then the films
 * more than one of us saw, the one the most of us saw featured with its stills
 * and the rest in a row beneath it. Each part comes in after the one before
 * (see offDocketSteps), so the slide is gone through rather than shown whole.
 */
const ClubOffDocket: React.FC<ClubOffDocketProps> = ({ offDocket, sharedStills, accent }) => {
    const { entries, byMember, sharedFilms } = offDocket;
    const [lead, ...others] = sharedFilms;
    // The bundle carries only a few stills per film; the full set is fetched.
    const [fetched, setFetched] = useState<{ id: string; urls: string[] } | null>(null);
    const leadID = lead?.imdbID;
    useEffect(() => {
        if (!leadID) return;
        let live = true;
        fetchFilmSummary(leadID)
            .then((summary) => {
                if (live && summary?.backdropImages?.length) {
                    setFetched({ id: leadID, urls: summary.backdropImages });
                }
            })
            .catch(() => {});
        return () => {
            live = false;
        };
    }, [leadID]);
    // The slide's backdrop is the first still, so the slider leaves it out.
    const stills = [
        ...new Set([
            ...sharedStills,
            ...(fetched && fetched.id === leadID ? fetched.urls.slice(1) : []),
        ]),
    ].filter((url) => isImageSource(url) && !url.includes('N/A'));
    const steps = offDocketSteps(byMember.length, !!lead, others.length);
    const still = prefersReducedMotion();
    return (
        <Slide>
            <Reveal>
                <Eyebrow color={accent}>Off the docket</Eyebrow>
                {/* The count and what it counts side by side, the words wrapping
                into two lines beside the figure rather than a line under it. */}
                <div className="mt-3 flex items-center gap-4 sm:gap-5">
                    <p className="font-serif text-[4.5rem] leading-none text-slate-50 sm:text-[6.5rem]">
                        {entries}
                    </p>
                    <p className="max-w-[9em] font-serif text-2xl leading-tight text-slate-200 sm:text-3xl">
                        films watched on our own
                    </p>
                </div>
            </Reveal>
            <dl
                className="flex flex-wrap gap-x-6 gap-y-2"
                style={{ marginTop: give('1.25rem', '0.5rem') }}
            >
                {byMember.map(({ name, count }, i) => {
                    const color = getTeamMemberByName(name) ? FACE_RING : undefined;
                    return (
                        <motion.div
                            key={name}
                            className="flex items-center gap-2"
                            {...revealMotion(steps.tally[i])}
                        >
                            <MemberFace name={name} color={color} size="h-7 w-7 sm:h-8 sm:w-8" />
                            <div className="flex items-baseline gap-2">
                                <dt className="text-xs font-medium text-slate-200">{name}</dt>
                                <dd className="font-serif text-2xl leading-none text-slate-100">
                                    {count}
                                </dd>
                            </div>
                        </motion.div>
                    );
                })}
            </dl>
            {lead && (
                <div style={{ marginTop: give('1.5rem', '0.75rem') }}>
                    {/* The rule draws itself across, opening the lead film's part. */}
                    <motion.div
                        aria-hidden="true"
                        className="h-px origin-left bg-slate-100/10"
                        initial={still ? false : { scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                            duration: ARRIVE_S,
                            delay: beat(steps.lead.at),
                            ease: SETTLE,
                        }}
                    />
                    <div
                        className="grid items-center gap-4 sm:grid-cols-[1fr_1.2fr]"
                        style={{ paddingTop: give('1.25rem', '0.75rem') }}
                    >
                        <div className="flex items-center gap-4">
                            <Reveal step={steps.lead.at} className="shrink-0">
                                <Poster
                                    src={lead.poster}
                                    title={lead.title}
                                    className="w-14 sm:w-20"
                                />
                            </Reveal>
                            <Reveal step={steps.lead.words} className="min-w-0">
                                <FaceStack
                                    faces={lead.members.map((name) => ({
                                        name,
                                        color: getTeamMemberByName(name) ? FACE_RING : undefined,
                                    }))}
                                    size="h-7 w-7"
                                    className="mb-2"
                                />
                                <p className="text-slate-300 sm:text-lg">
                                    {listNames(lead.members)}{' '}
                                    {lead.members.length === 2 ? 'both' : 'all'} found their way to{' '}
                                    <em className="font-serif text-slate-50">{lead.title}</em>
                                </p>
                            </Reveal>
                        </div>
                        <Reveal step={steps.lead.still} className="min-w-0">
                            <FeatureStill stills={stills} accent={accent} compactRail />
                        </Reveal>
                    </div>
                </div>
            )}
            {others.length > 0 && (
                <ul
                    className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4"
                    style={{ marginTop: give('1.25rem', '0.75rem') }}
                >
                    {others.map((film, i) => (
                        <motion.li
                            key={film.imdbID}
                            className="flex items-center gap-3"
                            {...revealMotion(steps.others[i])}
                        >
                            <Poster src={film.poster} title={film.title} className="w-10 sm:w-12" />
                            <p className="min-w-0 text-sm leading-snug">
                                <em className="block font-serif text-slate-100">{film.title}</em>
                                <span className="text-slate-400">{listNames(film.members)}</span>
                            </p>
                        </motion.li>
                    ))}
                </ul>
            )}
        </Slide>
    );
};

export default ClubOffDocket;
