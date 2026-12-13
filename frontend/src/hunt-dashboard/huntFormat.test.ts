import { describe, it, expect } from 'vitest';
import { formatHuntInterval } from './huntFormat';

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
