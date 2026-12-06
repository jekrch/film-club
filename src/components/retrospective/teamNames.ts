import { useSyncExternalStore } from 'react';
import type { FantasyRoster } from '../../utils/retrospectiveUtils';

/**
 * Team names saved this visit, by member: what the roster slide and the
 * closing card show from the moment one is saved, rather than after the
 * site's next build (about a minute) puts it in `club.json`. Null for a team
 * put back to the name it's given.
 */
const saved = new Map<string, string | null>();
const listeners = new Set<() => void>();

const keyOf = (member: string) => member.toLowerCase();

/** Records a member's team's new name (null: back to the one it's given), for everything showing it. */
export const saveTeamName = (member: string, name: string | null): void => {
    saved.set(keyOf(member), name);
    listeners.forEach((listener) => listener());
};

/** Forgets every name saved this visit. For tests. */
export const forgetTeamNames = (): void => {
    saved.clear();
    listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

/**
 * What a member's team goes by: a name saved this visit if there is one, else
 * the roster's own, and whether it's one they gave it.
 */
export const useTeamName = (
    member: string,
    roster: Pick<FantasyRoster, 'team' | 'generated' | 'custom'>
): { team: string; custom: boolean } => {
    const value = useSyncExternalStore(subscribe, () => saved.get(keyOf(member)));
    if (value === undefined) return { team: roster.team, custom: roster.custom };
    return value === null
        ? { team: roster.generated, custom: false }
        : { team: value, custom: true };
};
