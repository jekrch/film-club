import React, { useCallback, useMemo, useState } from 'react';
import Highcharts from 'highcharts';
// Named, not default: Vite 8 hands a default import of this CommonJS module
// the whole `module.exports` object rather than the component.
import { HighchartsReact } from 'highcharts-react-official';

import { Film, filmData } from '../types/film';
import { TeamMember, teamMembers as teamMembersData } from '../types/team';
import { parseWatchDate as parseWatchDateUtil, countValidRatings } from '../utils/filmUtils'; // Renamed to avoid conflict
import { calculateClubAverage } from '../utils/ratingUtils';

import { useAlmanacCharts, ChartCategory, CATEGORY_LABELS } from '../hooks/useAlmanacCharts';
import { useMemberStatistics } from '../hooks/useMemberStatistics';
import { useFrequentPersons } from '../hooks/useFrequentPersons';

import StatCard from '../components/almanac/StatCard';
import ChartContainer from '../components/almanac/ChartContainer';
import CategorySelector from '../components/almanac/CategorySelector';
import ChartSwap from '../components/almanac/ChartSwap';
import FilteredFilmListSection from '../components/almanac/FilteredFilmSection';
import TimelineChartsCard from '../components/almanac/TimelineChartsCard';
import MemberStatCard from '../components/almanac/MemberStatCard';
import FrequentPersonCard from '../components/almanac/FrequentPersonCard';
import CreditsModal from '../components/common/CreditsModal';
import PageLayout from '../components/layout/PageLayout';
import HeroBanner from '../components/common/HeroBanner';
import SectionHeader, { sectionMetaClass } from '../components/common/SectionHeader';
import Collapse from '../components/common/Collapse';

import { useUnanimousScores } from '../hooks/useUnanimousScores';
import UnanimousScoresCard from '../components/almanac/UnanimousScoresCard';
import FilmConnectionGraph from '../components/almanac/FilmConnectionGraph';
import TrophyCabinetCard from '../components/almanac/TrophyCabinetCard';
import ClosetCrossoverCard from '../components/almanac/ClosetCrossoverCard';
import AlmanacChapter, {
    AlmanacChapterInfo,
    AlmanacContents,
} from '../components/almanac/AlmanacChapter';

/**
 * The almanac's parts, in page order. Each gathers the sections that answer one
 * kind of question, so a long run of charts and tables reads as a few chapters.
 */
const CHAPTERS = {
    collection: {
        id: 'almanac-collection',
        numeral: 'I',
        title: 'The Collection',
        shortTitle: 'Collection',
    },
    history: { id: 'almanac-history', numeral: 'II', title: 'History' },
    members: { id: 'almanac-members', numeral: 'III', title: 'Members' },
    credits: { id: 'almanac-credits', numeral: 'IV', title: 'Credits' },
    laurels: { id: 'almanac-laurels', numeral: 'V', title: 'Laurels' },
} satisfies Record<string, AlmanacChapterInfo>;

const CHAPTER_LIST: AlmanacChapterInfo[] = Object.values(CHAPTERS);

// The figures at the end of each chart's title rule.
const CATEGORY_PLURALS: Record<ChartCategory, string> = {
    country: 'countries',
    language: 'languages',
    decade: 'decades',
    runtime: 'lengths',
    genre: 'genres',
};

// Helper Functions (can be moved to utils if not already there)
const formatTotalMinutes = (totalMinutes: number): string => {
    if (isNaN(totalMinutes) || totalMinutes < 0) {
        return '0 days 00 hrs 00 min';
    }
    const minutesPerDay = 1440;
    const minutesPerHour = 60;
    const days = Math.floor(totalMinutes / minutesPerDay);
    const remainingMinutesAfterDays = totalMinutes % minutesPerDay;
    const hours = Math.floor(remainingMinutesAfterDays / minutesPerHour);
    const minutes = remainingMinutesAfterDays % minutesPerHour;
    const pad = (num: number) => String(num).padStart(2, '0');
    const dayLabel = days === 1 ? 'day' : 'days';
    // Plain words between the figures: StatCard drops them to small caps.
    return `${days} ${dayLabel} ${pad(hours)} hrs ${pad(minutes)} min`;
};

const daysBetween = (date1: Date, date2: Date): number => {
    const oneDay = 24 * 60 * 60 * 1000;
    const utc1 = Date.UTC(date1.getUTCFullYear(), date1.getUTCMonth(), date1.getUTCDate());
    const utc2 = Date.UTC(date2.getUTCFullYear(), date2.getUTCMonth(), date2.getUTCDate());
    return Math.floor(Math.abs(utc2 - utc1) / oneDay);
};

const AlmanacPage: React.FC = () => {
    const {
        selectedCategory,
        setSelectedCategory,
        donutChartOptions,
        selectedPieSliceName,
        filteredFilmsForPieSlice,
        closeFilteredList,
        filteredListTitle,
        filmListRef,
        meetingIntervalChartOptions,
        selectedIntervalDetail,
        closeIntervalDetail,
        currentDonutChartData,
        currentDonutChartTitle,
        meetingIntervalData,
    } = useAlmanacCharts(filmData);

    // The slice's film list as it last stood while open. Closing clears the
    // selection at once, but the list takes a moment to fold away, and it
    // should fold away showing the films it opened with rather than empty.
    const [shownFilmList, setShownFilmList] = useState({ title: '', films: [] as Film[] });
    if (
        selectedPieSliceName &&
        (shownFilmList.title !== filteredListTitle ||
            shownFilmList.films !== filteredFilmsForPieSlice)
    ) {
        setShownFilmList({ title: filteredListTitle, films: filteredFilmsForPieSlice });
    }

    const donutMeta = currentDonutChartData.length
        ? `${currentDonutChartData.length} ${CATEGORY_PLURALS[selectedCategory]}`
        : null;

    const { allMemberStats, getHighlightClass, formatAverage, formatYear } = useMemberStatistics(
        filmData,
        teamMembersData as TeamMember[]
    );

    // Columns that leave no member alone on a last row: four members sit two
    // by two rather than three and one.
    const memberGridColumns = allMemberStats.length % 3 === 1 ? '' : 'lg:grid-cols-3';

    const { frequentPersons, creditsModalState, handleFrequentPersonClick, closeCreditsModal } =
        useFrequentPersons(filmData);

    // General stats, derived during render rather than in an effect.
    //
    // `filmData` is a static import, so there is nothing here to wait for — and
    // computing it in a passive effect cost the page its first frame: the
    // founding banner is gated on `foundingDate`, so the initial paint had no
    // banner at all and the stat cards sat where it belongs. A frame later the
    // state landed, the banner mounted, and everything below it dropped by the
    // banner's full height. Deriving it during render means the first painted
    // frame is already the finished page, at its final height.
    const { totalRuntimeString, totalFilmsCount, watchedFilmsCount, foundingDate, daysActive } =
        useMemo(() => {
            const watchedWithDates = filmData
                .map((f) => ({ ...f, pDate: parseWatchDateUtil(f.movieClubInfo?.watchDate) }))
                .filter((f) => f.pDate) as (Film & { pDate: Date })[];
            // Sort ascending by date to find the first (founding) date
            const sortedWatchedForFounding = [...watchedWithDates].sort(
                (a, b) => a.pDate.getTime() - b.pDate.getTime()
            );
            const firstDate = sortedWatchedForFounding[0]?.pDate ?? null;

            const totalMinutes = watchedWithDates.reduce((sum, film) => {
                const runtimeStr = film.runtime;
                if (runtimeStr && typeof runtimeStr === 'string') {
                    const rt = parseInt(runtimeStr.replace(/\D/g, ''), 10);
                    if (!isNaN(rt)) return sum + rt;
                }
                return sum;
            }, 0);

            return {
                totalRuntimeString: formatTotalMinutes(totalMinutes),
                totalFilmsCount: filmData.length,
                watchedFilmsCount: watchedWithDates.length,
                foundingDate: firstDate,
                daysActive: firstDate ? daysBetween(firstDate, new Date()) : null,
            };
        }, []); // filmData is static; the only live input is today's date

    // The club's highest-scoring films, used as the collage behind the founding
    // banner. Requires 2+ scores so a single outlier rating can't top the list.
    const topRatedFilms = useMemo(
        () =>
            filmData
                .map((film) => ({
                    film,
                    avg: calculateClubAverage(film.movieClubInfo?.clubRatings),
                }))
                .filter(
                    (entry): entry is { film: Film; avg: number } =>
                        entry.avg !== null &&
                        countValidRatings(entry.film.movieClubInfo?.clubRatings) >= 2
                )
                .sort((a, b) => b.avg - a.avg)
                .slice(0, 12)
                .map(({ film }) => film),
        []
    );

    const handleCategorySelected = useCallback(
        (category: ChartCategory) => {
            setSelectedCategory(category);
        },
        [setSelectedCategory]
    );

    const { unanimousScores, totalUnanimousCount } = useUnanimousScores(
        filmData,
        teamMembersData as TeamMember[]
    );

    return (
        <PageLayout>
            {/* Always mounted so the modal can run its own close animation. */}
            <CreditsModal
                isOpen={creditsModalState.isOpen}
                onClose={closeCreditsModal}
                personName={creditsModalState.personName}
                filmography={creditsModalState.filmography}
            />
            {foundingDate && daysActive !== null && (
                // Founding banner, given the profile page's hero treatment: a
                // collage of the club's best-scored films washed behind the date.
                // Set like the profile's title card: a small-caps credit over
                // the date in serif, a short rule, then the tally as an epigraph.
                <HeroBanner films={topRatedFilms} className="mb-4 sm:mb-6">
                    <p className="mb-3 text-[11px] font-medium uppercase tracking-[0.2em] text-blue-300/80">
                        The Almanac · Founded
                    </p>
                    <h1 className="font-serif text-2xl sm:text-3xl leading-snug tracking-tight text-slate-200">
                        {foundingDate.toLocaleDateString('en-US', {
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric',
                        })}
                    </h1>
                    <span
                        className="mx-auto mt-4 mb-4 block h-px w-10 bg-slate-500/60"
                        aria-hidden="true"
                    />
                    <p className="font-serif italic text-slate-300">
                        Active for{' '}
                        <span className="not-italic tabular-nums text-slate-100">
                            {daysActive.toLocaleString()}
                        </span>{' '}
                        days
                    </p>
                </HeroBanner>
            )}

            <AlmanacContents chapters={CHAPTER_LIST} className="mb-10 sm:mb-12" />

            {/* The chapters, spaced by this stack and their sections by each
                chapter's own, so the page runs in an even rhythm with nothing
                carrying a margin of its own. */}
            <div className="space-y-16 sm:space-y-20">
                <AlmanacChapter chapter={CHAPTERS.collection}>
                    <div className="grid grid-cols-1 gap-x-12 gap-y-8 md:grid-cols-2">
                        <StatCard
                            label="Total Watch Time"
                            value={totalRuntimeString}
                            description={`Across ${watchedFilmsCount} watched films.`}
                        />
                        <StatCard
                            label="Total Films Logged"
                            value={totalFilmsCount}
                            description="Watched & upcoming."
                        />
                    </div>

                    {/* The chart and the films a click on it opens, kept as one
                        block so the list sits under its chart, not a section away. */}
                    <div>
                        <ChartContainer
                            title={currentDonutChartTitle}
                            meta={donutMeta}
                            description="Click on a category slice, bar, or label to view the corresponding films below."
                        >
                            <CategorySelector
                                categories={['country', 'language', 'decade', 'runtime', 'genre']}
                                labels={CATEGORY_LABELS}
                                selectedCategory={selectedCategory}
                                onSelectCategory={handleCategorySelected}
                                ariaLabel="Group films by"
                                className="mb-4"
                            />
                            {/* Each category mounts a fresh chart, so Highcharts plays
                                its intro (the donut sweeping round, the narrow-screen bars
                                growing out) rather than cutting to the new data, and the
                                swap eases between their heights: each category draws its
                                own height on narrow screens (one bar per value). */}
                            <ChartSwap swapKey={selectedCategory}>
                                {donutChartOptions.series &&
                                ((donutChartOptions.series[0] as Highcharts.SeriesPieOptions).data
                                    ?.length || 0) > 0 ? (
                                    <HighchartsReact
                                        highcharts={Highcharts}
                                        options={donutChartOptions}
                                    />
                                ) : (
                                    <div className="text-center py-8 text-slate-400 text-sm">
                                        Loading chart...
                                    </div>
                                )}
                            </ChartSwap>
                        </ChartContainer>

                        <Collapse open={selectedPieSliceName !== null}>
                            <FilteredFilmListSection
                                listRef={filmListRef as any}
                                title={shownFilmList.title}
                                films={shownFilmList.films}
                                onClose={closeFilteredList}
                                layoutMode="horizontal"
                                hideSizeButtons={true}
                                // The section's default, less its fade-in and its
                                // bottom margin: `Collapse` fades it as it opens,
                                // and the chapter's stack spaces what follows.
                                containerClassName="mt-6"
                            />
                        </Collapse>
                    </div>
                </AlmanacChapter>

                <AlmanacChapter chapter={CHAPTERS.history}>
                    <TimelineChartsCard
                        films={filmData}
                        members={teamMembersData as TeamMember[]}
                        meetingIntervalChartOptions={meetingIntervalChartOptions}
                        meetingIntervalData={meetingIntervalData}
                        selectedIntervalDetail={selectedIntervalDetail}
                        closeIntervalDetail={closeIntervalDetail}
                    />
                </AlmanacChapter>

                <AlmanacChapter chapter={CHAPTERS.members}>
                    <section>
                        <SectionHeader
                            title="Member Stats Breakdown"
                            aside={
                                allMemberStats.length > 0 ? (
                                    <span className={sectionMetaClass}>
                                        {allMemberStats.length} members
                                    </span>
                                ) : undefined
                            }
                        />
                        {allMemberStats.length > 0 ? (
                            <div
                                className={`grid grid-cols-1 gap-x-12 gap-y-10 md:grid-cols-2 ${memberGridColumns}`}
                            >
                                {allMemberStats.map(({ member, stats, highlights }) => (
                                    <MemberStatCard
                                        key={member.name}
                                        member={member}
                                        stats={stats}
                                        highlights={highlights as any}
                                        formatAverage={formatAverage}
                                        formatYear={formatYear}
                                        getHighlightClass={getHighlightClass as any}
                                    />
                                ))}
                            </div>
                        ) : (
                            <p className="text-center text-sm text-slate-400 italic py-4">
                                Calculating member stats...
                            </p>
                        )}
                    </section>

                    <UnanimousScoresCard
                        unanimousScores={unanimousScores}
                        totalCount={totalUnanimousCount}
                    />
                </AlmanacChapter>

                <AlmanacChapter chapter={CHAPTERS.credits}>
                    <section>
                        <SectionHeader
                            title="Frequently Credited Artists"
                            description="The names that keep turning up in our films' credits."
                        />
                        {frequentPersons.length > 0 ? (
                            <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
                                {frequentPersons.map((person) => (
                                    <FrequentPersonCard
                                        key={person.name}
                                        person={person}
                                        onOpenCredits={handleFrequentPersonClick}
                                    />
                                ))}
                            </div>
                        ) : (
                            <p className="text-center text-sm text-slate-400 italic py-4">
                                No persons found appearing in multiple films yet.
                            </p>
                        )}
                    </section>

                    <FilmConnectionGraph films={filmData} />
                </AlmanacChapter>

                {/* Last on the page: the closet's data loads as a chunk of its
                    own, and arriving here it pushes nothing down but the footer.
                    Both sections render nothing when they have nothing to show,
                    and take no space in the stack. */}
                <AlmanacChapter chapter={CHAPTERS.laurels}>
                    <TrophyCabinetCard films={filmData} />
                    <ClosetCrossoverCard films={filmData} />
                </AlmanacChapter>
            </div>
        </PageLayout>
    );
};

export default AlmanacPage;
