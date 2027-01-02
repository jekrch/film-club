/**
 * `screenings.json` as last published under `/data/`. Not bundled:
 * `sync-screenings.yml` republishes it daily without a build.
 */

import { useEffect, useState } from 'react';

import { DATA_BASE } from '../config/editorEnv';
import type { ScreeningsFile } from '../types/screenings';

let request: Promise<ScreeningsFile> | null = null;

/** Fetched once per page load. A failure is forgotten, so a later page retries. */
function fetchScreenings(): Promise<ScreeningsFile> {
    request ??= fetch(`${DATA_BASE}/screenings.json`, { cache: 'no-cache' })
        .then(async (response) => {
            if (!response.ok) throw new Error(`screenings.json: ${response.status}`);
            const file = (await response.json()) as ScreeningsFile;
            if (!file?.venues || !Array.isArray(file.screenings)) {
                throw new Error('screenings.json: unexpected shape');
            }
            return file;
        })
        .catch((error: unknown) => {
            request = null;
            throw error;
        });
    return request;
}

export interface ScreeningsState {
    /** Null until loaded, and if it couldn't be. */
    file: ScreeningsFile | null;
    failed: boolean;
}

export function useScreenings(): ScreeningsState {
    const [state, setState] = useState<ScreeningsState>({ file: null, failed: false });
    useEffect(() => {
        let live = true;
        fetchScreenings().then(
            (file) => live && setState({ file, failed: false }),
            (error: unknown) => {
                console.warn('Could not load screenings:', error);
                if (live) setState({ file: null, failed: true });
            }
        );
        return () => {
            live = false;
        };
    }, []);
    return state;
}

/** Forgets what was fetched. For tests. */
export const resetScreenings = (): void => {
    request = null;
};
