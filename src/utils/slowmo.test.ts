import { slowmoFactor } from './slowmo';

const at = (search: string, hash = '') => slowmoFactor({ search, hash });

describe('slowmoFactor', () => {
    it('reads the factor from the hash route’s query', () => {
        expect(at('', '#/retrospective/2026?slide=3&slowmo=4')).toBe(4);
    });

    it('reads it from the page’s own query too', () => {
        expect(at('?slowmo=2.5', '#/')).toBe(2.5);
    });

    it('is off without one, or with one that slows nothing', () => {
        expect(at('', '#/retrospective/2026')).toBeNull();
        expect(at('?slowmo=1')).toBeNull();
        expect(at('?slowmo=0')).toBeNull();
        expect(at('?slowmo=fast')).toBeNull();
    });
});
