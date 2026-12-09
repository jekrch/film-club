import { NO_MUSIC, SOUNDTRACKS, openingMusic, playOrder, soundtrackChoices } from './retrospective';

describe('playOrder', () => {
    const ids = (tracks: { id: string }[]) => tracks.map((t) => t.id);

    it('starts on the chosen track and wraps round through the rest', () => {
        const order = playOrder(SOUNDTRACKS, SOUNDTRACKS[2].id);
        expect(order[0]).toBe(SOUNDTRACKS[2]);
        expect(ids(order)).toEqual(ids([...SOUNDTRACKS.slice(2), ...SOUNDTRACKS.slice(0, 2)]));
    });

    it('is empty for no music', () => {
        expect(playOrder(SOUNDTRACKS, 'none')).toEqual([]);
    });
});

describe('soundtrackChoices', () => {
    it('puts a valid audition first, and ignores anything else', () => {
        expect(soundtrackChoices('abcdefghijk')[0].youtube).toBe('abcdefghijk');
        expect(soundtrackChoices('not a key')).toBe(SOUNDTRACKS);
        expect(soundtrackChoices(null)).toBe(SOUNDTRACKS);
    });
});

describe('openingMusic', () => {
    const first = SOUNDTRACKS[0].id;
    const third = SOUNDTRACKS[2].id;

    it('opens on the first score for someone who has never chosen', () => {
        expect(first).toBe('jurassic-park');
        expect(openingMusic(SOUNDTRACKS, null, null)).toBe(first);
    });

    it('keeps the last choice in this browser, silence included', () => {
        expect(openingMusic(SOUNDTRACKS, null, third)).toBe(third);
        expect(openingMusic(SOUNDTRACKS, null, NO_MUSIC)).toBe(NO_MUSIC);
    });

    it('takes a score from the address over the last choice', () => {
        expect(openingMusic(SOUNDTRACKS, third, NO_MUSIC)).toBe(third);
    });

    it('takes silence from the address only for whoever chose it', () => {
        expect(openingMusic(SOUNDTRACKS, NO_MUSIC, null)).toBe(first);
        expect(openingMusic(SOUNDTRACKS, NO_MUSIC, third)).toBe(third);
        expect(openingMusic(SOUNDTRACKS, NO_MUSIC, NO_MUSIC)).toBe(NO_MUSIC);
    });

    it('opens on an audition when there is one', () => {
        const choices = soundtrackChoices('abcdefghijk');
        expect(openingMusic(choices, null, NO_MUSIC)).toBe(choices[0].id);
    });

    it('ignores something in the address that is no choice at all', () => {
        expect(openingMusic(SOUNDTRACKS, 'nonsense', null)).toBe(first);
    });
});
