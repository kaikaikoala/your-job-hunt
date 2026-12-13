import { describe, it, expect } from 'vitest';
import { isTerminalStage } from './stages';

describe('isTerminalStage', () => {
  it.each(['Rejected', 'Ghosted', 'Declined', 'Accepted'])('returns true for %s', (stage) => {
    expect(isTerminalStage(stage)).toBe(true);
  });

  it('returns false for Offer', () => {
    expect(isTerminalStage('Offer')).toBe(false);
  });

  it('returns false for undefined', () => {
    expect(isTerminalStage(undefined)).toBe(false);
  });

  it('returns false for an empty string', () => {
    expect(isTerminalStage('')).toBe(false);
  });
});
