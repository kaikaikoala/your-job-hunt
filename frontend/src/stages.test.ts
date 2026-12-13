import { describe, it, expect } from 'vitest';
import { isTerminalStage } from './stages';

describe('isTerminalStage', () => {
  it('returns true for Rejected', () => {
    expect(isTerminalStage('Rejected')).toBe(true);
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
