import React from 'react';
import CircularImage from '../../common/CircularImage';
import Slide, { Eyebrow, Masked, Reveal } from '../Slide';
import { faceHandoff } from './format';

interface TitleCardProps {
    eyebrow: string;
    title: string;
    subtitle?: string;
    accent: string;
    /** Stills for the reel across the top. */
    reel?: string[];
    /** A member's report opens on their face. */
    avatar?: { src: string; name: string };
}

/**
 * The deck's first slide. The deck shows the year's art strongest behind it.
 * The title comes first, rising in a word at a time. A member's face, above it,
 * follows with the subtitle; when they leave the title it flies up to their
 * face in the progress bar (see `handoff` in Story).
 */
const TitleCard: React.FC<TitleCardProps> = ({
    eyebrow,
    title,
    subtitle,
    accent,
    reel,
    avatar,
}) => (
    <Slide reel={reel} className="text-center">
        {avatar && (
            <Reveal step={1}>
                <div
                    className="mx-auto mb-6 w-fit rounded-full p-1"
                    style={{ boxShadow: `0 0 0 2px ${accent}` }}
                    data-handoff={faceHandoff(avatar.name)}
                >
                    <CircularImage
                        src={avatar.src}
                        alt={avatar.name}
                        size="w-24 h-24 sm:w-28 sm:h-28"
                    />
                </div>
            </Reveal>
        )}
        <Reveal>
            <Eyebrow color={accent}>{eyebrow}</Eyebrow>
        </Reveal>
        <h1 className="mt-4 font-serif text-6xl leading-none text-slate-50 sm:text-8xl">
            <Masked>{title}</Masked>
        </h1>
        {subtitle && (
            <Reveal step={avatar ? 1.5 : 1}>
                <p className="mt-6 font-serif text-xl italic text-slate-300 sm:text-2xl">
                    {subtitle}
                </p>
            </Reveal>
        )}
    </Slide>
);

export default TitleCard;
