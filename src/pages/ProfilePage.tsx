import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    ArrowUpRightIcon,
    ChevronLeftIcon,
    ChevronUpIcon,
    ChevronDownIcon,
} from '@heroicons/react/24/outline';

import Markdown from '../components/common/Markdown';
import CircularImage from '../components/common/CircularImage';
import LoadingSpinner from '../components/common/LoadingSpinner';
import ErrorDisplay from '../components/common/ErrorDisplay';
import FilmList from '../components/films/FilmList';
import InterviewItem from '../components/profile/InterviewItem';
import ProfileStatsSection from '../components/profile/ProfileStatsSection';
import ControversialFilmItem from '../components/profile/ControversialFilmItem';
import PageLayout from '../components/layout/PageLayout';
import ProfileBlurbItem from '../components/profile/ProfileBlurbItem';
import AccentCard from '../components/common/AccentCard';
import SectionHeader, { sectionMetaClass } from '../components/common/SectionHeader';
import Button from '../components/common/Button';
import HeroBanner from '../components/common/HeroBanner';
import ProfileTrophyGallery from '../components/profile/ProfileTrophyGallery';
import ProfileListsSection from '../components/profile/ProfileListsSection';
import ProfileWatchedSection from '../components/profile/ProfileWatchedSection';
import ProfileClosetTaste from '../components/profile/ProfileClosetTaste';
import ProfileEditor from '../components/profile/ProfileEditor';
import { useClubAuth } from '../auth/GoogleAuth';

import { useMemberProfile } from '../hooks/useMemberProfile';
import { useProfileData } from '../hooks/useProfileData';
import { profileBackdropSources } from '../utils/profileBackdrop';
import { isCommitteeMember } from '../types/team';

interface ExpandToggleProps {
    expanded: boolean;
    onToggle: () => void;
    more: string;
    less: string;
    className?: string;
}

/** The "show more" link at the foot of a clamped section, over a hairline. */
const ExpandToggle: React.FC<ExpandToggleProps> = ({
    expanded,
    onToggle,
    more,
    less,
    className = 'mt-4',
}) => (
    <div className={`${className} border-t border-slate-700/40 pt-4 text-center`}>
        <Button onClick={onToggle} variant="link" aria-expanded={expanded}>
            {expanded ? less : more}
            {expanded ? (
                <ChevronUpIcon className="h-4 w-4" aria-hidden="true" />
            ) : (
                <ChevronDownIcon className="h-4 w-4" aria-hidden="true" />
            )}
        </Button>
    </div>
);

const ProfilePage: React.FC = () => {
    const { memberName } = useParams<{ memberName: string }>();
    const navigate = useNavigate();

    const {
        member,
        selectedFilms,
        topRatedFilms,
        mostControversialFilms,
        currentUserStats,
        rankings,
        reviewBlurbs,
        lists,
        allFilms,
        loading,
        error,
        isInterviewExpanded,
        toggleInterviewExpanded,
        isBlurbsSectionExpanded,
        toggleBlurbsSectionExpanded,
    } = useProfileData(memberName);

    const { configured, canEditAs } = useClubAuth();
    // The live `club.json` record, for a member looking at a profile they may
    // edit: a bio saved a minute ago is not in the bundle yet.
    const { profile, loading: profileLoading, applyLocal } = useMemberProfile(member?.name);

    if (loading) return <LoadingSpinner />;
    if (error || !member) {
        return (
            <ErrorDisplay
                message={error || 'Could not load profile details.'}
                backPath="/about"
                backButtonLabel="Back to About Page"
            />
        );
    }

    // Everything below renders the live record when there is one, so a save
    // shows on the page that asked for it rather than after the next build.
    const shown = profile ?? member;
    const canEdit = configured && canEditAs(shown.name);

    // Constants for UI display, can remain in component
    const MAX_INTERVIEW_ITEMS_BEFORE_SCROLL = 2;
    const needsInterviewExpansion =
        shown.interview && shown.interview.length > MAX_INTERVIEW_ITEMS_BEFORE_SCROLL;
    const collapsedInterviewMaxHeight = 'max-h-80';
    const hasEnoughControversialFilms = mostControversialFilms.length >= 1;
    // A friend of the club who hasn't selected or scored a club film would only
    // get a card reading "Films Selected: 0", so they get no stats section at all.
    const hasClubActivity =
        !!currentUserStats &&
        (currentUserStats.totalSelections > 0 || currentUserStats.avgGivenScore !== null);
    const hasStats =
        currentUserStats &&
        (isCommitteeMember(member) || hasClubActivity) &&
        Object.entries(currentUserStats).some(
            ([key, val]) =>
                (val !== null && val !== 0 && (!Array.isArray(val) || val.length > 0)) ||
                (key === 'totalSelections' && val === 0)
        );
    const MAX_BLURBS_COLLAPSED = 3;
    const needsBlurbsSectionExpansion = reviewBlurbs.length > MAX_BLURBS_COLLAPSED;
    const displayedBlurbs = isBlurbsSectionExpanded
        ? reviewBlurbs
        : reviewBlurbs.slice(0, MAX_BLURBS_COLLAPSED);
    const MAX_RATING_DISPLAY = 9;

    return (
        <PageLayout>
            <Button onClick={() => navigate(-1)} variant="link" size="md" className="mb-8 group">
                <ChevronLeftIcon
                    className="h-5 w-5 transition-transform group-hover:-translate-x-1"
                    aria-hidden="true"
                />
                Back
            </Button>

            {/* Content is capped at the un-bled width and centered, so when the
                card bleeds wider on large screens the extra width is banner art
                only — the avatar and bio stay where they were. */}
            {/* `sources` rather than `films`, because a member may have named
                films the club never watched — those have no `Film` record at
                all, and their art comes from the same summary cache the lists
                and watch logs read. */}
            <HeroBanner
                sources={profileBackdropSources(shown, topRatedFilms)}
                className="mb-8"
                contentClassName="mx-auto w-full max-w-[74rem] py-12 sm:p-6 md:p-10 flex flex-col sm:flex-row items-center sm:items-start sm:space-x-10 md:space-x-16"
            >
                <CircularImage
                    src={shown.image}
                    alt={shown.name}
                    size="w-36 h-36 sm:w-40 sm:h-40 md:w-48 md:h-48"
                    className="flex-shrink-0 border-2 border-slate-600 mb-4 !sm:mb-6 sm:mb-0 shadow-lg"
                />
                {/* Set like a title card: the member's role as a small-caps
                    credit over their name, a short rule, then the bio as an
                    epigraph in serif italic. */}
                <div className="text-center sm:text-left flex-grow min-w-0 sm:ml-8 mt-3 sm:mt-4">
                    {shown.title && (
                        <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.2em] text-blue-300/80">
                            {shown.title}
                        </p>
                    )}
                    <h1 className="font-serif text-4xl sm:text-5xl leading-tight tracking-tight text-slate-100 break-words">
                        {shown.name}
                    </h1>
                    <span
                        className="mx-auto mt-5 mb-5 block h-px w-12 bg-slate-500/60 sm:mx-0"
                        aria-hidden="true"
                    />
                    <div className="font-serif italic text-slate-300 leading-relaxed mx-auto sm:mx-0 prose prose-sm prose-invert max-w-none">
                        <Markdown>{shown.bio}</Markdown>
                    </div>
                    {shown.url && (
                        <a
                            className="group mt-5 inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400 transition-colors hover:text-blue-300"
                            href={shown.url}
                        >
                            {shown.url.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                            <ArrowUpRightIcon
                                className="h-3 w-3 transition-transform group-hover:-translate-y-px group-hover:translate-x-px"
                                aria-hidden="true"
                            />
                        </a>
                    )}
                </div>
            </HeroBanner>

            {/* The way into editing this profile, for the member it belongs to
                (or an admin). Everyone else sees the page exactly as it was
                before editing existed; signing in is offered in the nav and
                nowhere else. */}
            {canEdit && (
                <ProfileEditor
                    member={shown}
                    profileLoading={profileLoading}
                    onSaved={applyLocal}
                />
            )}

            {/* Every section below is headed the same way (SectionHeader, as the
                almanac and the film page head theirs) and spaced by this stack
                rather than by margins of its own, so the page reads as one run
                of sections. A section with nothing to show renders nothing and
                takes no space. They run from the member's own things, through
                what they said, to the club's numbers and the films. */}
            <div className="space-y-14 sm:space-y-16">
                {/* Renders nothing when this member has no lists — unless the
                    signed-in member is looking at their own profile, where it
                    is the way into the list editor. */}
                <ProfileListsSection lists={lists} owner={member.name} />

                {/* Personal watches, sitting alongside the lists at the top of
                    the page but out of every club statistic below them — see
                    `types/watched.ts`. Renders nothing for a member with an
                    empty log, unless it's their own profile. */}
                <ProfileWatchedSection owner={member.name} />

                {shown.interview && shown.interview.length > 0 && (
                    <AccentCard>
                        {/* Serif italic, as every section head on the page is:
                            this one set the style, closer to a printed
                            interview than to a panel of data. */}
                        <SectionHeader as="h2" title="Interview" />
                        <div
                            className={`transition-all duration-500 ease-in-out overflow-hidden ${!isInterviewExpanded && needsInterviewExpansion ? collapsedInterviewMaxHeight : 'max-h-[1500px]'}`}
                        >
                            <div
                                className={`pr-2 -mr-2 ${!isInterviewExpanded && needsInterviewExpansion ? 'overflow-y-auto ' + collapsedInterviewMaxHeight : ''}`}
                            >
                                <div className="divide-y divide-slate-700/40">
                                    {shown.interview.map((item, index) => (
                                        <InterviewItem
                                            key={index}
                                            question={item.question}
                                            answer={item.answer}
                                            speaker={shown.name}
                                        />
                                    ))}
                                </div>
                            </div>
                        </div>
                        {needsInterviewExpansion && (
                            <ExpandToggle
                                expanded={isInterviewExpanded}
                                onToggle={toggleInterviewExpanded}
                                more="Show Full Interview"
                                less="Show Less"
                            />
                        )}
                    </AccentCard>
                )}

                {(hasStats || hasEnoughControversialFilms) && (
                    <div className="grid grid-cols-1 gap-x-12 gap-y-14 lg:grid-cols-3">
                        {hasStats && (
                            <div className="lg:col-span-2">
                                <ProfileStatsSection stats={currentUserStats} rankings={rankings} />
                            </div>
                        )}
                        {hasEnoughControversialFilms && (
                            <AccentCard>
                                <SectionHeader
                                    as="h2"
                                    title="Most Divergent"
                                    description="Furthest from the club average, either way."
                                />
                                <div className="space-y-2">
                                    {mostControversialFilms.map((film) => (
                                        <ControversialFilmItem key={film.filmId} film={film} />
                                    ))}
                                </div>
                            </AccentCard>
                        )}
                    </div>
                )}

                {/* Trophy Case Section */}
                {allFilms && member.name && (
                    <ProfileTrophyGallery memberName={member.name} films={allFilms} />
                )}

                {reviewBlurbs.length > 0 && (
                    <AccentCard>
                        <SectionHeader
                            as="h2"
                            title="In Their Own Words"
                            aside={
                                <span className={sectionMetaClass}>
                                    {reviewBlurbs.length} review
                                    {reviewBlurbs.length !== 1 ? 's' : ''}
                                </span>
                            }
                        />
                        {/* The rows pad themselves, so each one's art has room
                            to fade out above and below; the first and last are
                            pulled in to sit on the head and the toggle. */}
                        <div className="-my-5 divide-y divide-slate-700/40">
                            {displayedBlurbs.map((blurbItem) => (
                                <ProfileBlurbItem
                                    key={blurbItem.filmId}
                                    blurbItem={blurbItem}
                                    maxRating={MAX_RATING_DISPLAY}
                                />
                            ))}
                        </div>
                        {needsBlurbsSectionExpansion && (
                            <ExpandToggle
                                expanded={isBlurbsSectionExpanded}
                                onToggle={toggleBlurbsSectionExpanded}
                                more="Show More Reviews"
                                less="Show Fewer Reviews"
                                className="mt-6"
                            />
                        )}
                    </AccentCard>
                )}

                {/* Loads the closet picks file and this member's watch log on
                    its own, and renders nothing until both are in or for a
                    member with no guest sharing two of their favorites. */}
                <ProfileClosetTaste memberName={member.name} />

                {topRatedFilms.length > 0 && (
                    <FilmList films={topRatedFilms} title="Top Rated" headingStyle="section" />
                )}

                {selectedFilms.length > 0 ? (
                    <FilmList films={selectedFilms} title="Club Picks" headingStyle="section" />
                ) : (
                    (!currentUserStats ||
                        currentUserStats.totalSelections === null ||
                        currentUserStats.totalSelections < 0) && (
                        <p className="text-center italic text-slate-400">
                            {member.name} hasn't selected any films yet.
                        </p>
                    )
                )}
            </div>
        </PageLayout>
    );
};

export default ProfilePage;
