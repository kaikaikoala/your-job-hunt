import { describe, it, expect } from 'vitest';
import { formatHuntInterval, pickDefaultHunt } from './huntFormat';
import type { HuntSummary } from '../api/hunts';

describe('formatHuntInterval', () => {
  it('formats an open interval as "– present"', () => {
    expect(formatHuntInterval('2026-12-01')).toBe('Dec 1, 2026 – present');
  });

  it('treats a null end date as present', () => {
    expect(formatHuntInterval('2026-12-01', null)).toBe('Dec 1, 2026 – present');
  });

  it('formats a closed interval', () => {
    expect(formatHuntInterval('2026-12-01', '2027-03-03')).toBe('Dec 1, 2026 – Mar 3, 2027');
  });

  it('parses dates as local dates so the day does not shift', () => {
    expect(formatHuntInterval('2027-01-01', '2027-12-31')).toBe('Jan 1, 2027 – Dec 31, 2027');
  });
});

function makeHunt(overrides: Partial<HuntSummary> = {}): HuntSummary {
  return {
    huntId: 'h1',
    name: 'Hunt',
    description: null,
    status: 'active',
    startDate: '2026-12-01',
    endDate: null,
    stageCounts: {
      applied: 0, inProgress: 0, offer: 0, rejected: 0, ghosted: 0, declined: 0, accepted: 0,
    },
    ...overrides,
  };
}

describe('pickDefaultHunt', () => {
  it('returns the first active hunt', () => {
    const hunts = [
      makeHunt({ huntId: 'a1', startDate: '2026-12-01' }),
      makeHunt({ huntId: 'a2', startDate: '2026-06-01' }),
      makeHunt({ huntId: 'c1', status: 'complete', endDate: '2026-11-01' }),
    ];
    expect(pickDefaultHunt(hunts)?.huntId).toBe('a1');
  });

  it('falls back to the first hunt when none is active', () => {
    const hunts = [
      makeHunt({ huntId: 'c1', status: 'complete', endDate: '2026-11-01' }),
      makeHunt({ huntId: 'c2', status: 'complete', endDate: '2026-05-01' }),
    ];
    expect(pickDefaultHunt(hunts)?.huntId).toBe('c1');
  });

  it('returns undefined when there are no hunts', () => {
    expect(pickDefaultHunt([])).toBeUndefined();
  });
});
