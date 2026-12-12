import type { PersonInfo } from '../types/film';
import persons from '../assets/persons.json';

/**
 * Name, headshot and dates for everyone in `persons.json` with a birthday: all
 * that the retrospective's age match reads (`ageTwin` in `retrospectiveUtils.ts`).
 *
 * The build bundles `persons.json` cut down to just this (`slimPersonsData` in
 * `vite.config.ts`), and only the retrospective imports this module, so it
 * loads with that page. Tests read the full file, a superset.
 */
export type PersonDates = Pick<PersonInfo, 'name' | 'profileUrl' | 'birthday' | 'deathday'>;

const datesById = persons as unknown as Record<string, PersonDates>;

/** The dates on record for a TMDb person id; undefined without a birthday. */
export const getPersonDates = (tmdbId: number): PersonDates | undefined =>
    datesById[String(tmdbId)];
