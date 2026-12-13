import { describe, it, expect } from 'vitest';
import { computeSankeyLinks } from './ApplicationSankeyGraph';
import type { ApplicationWithStages } from '../api/applications';

describe('computeSankeyLinks', () => {
  it('produces a link into Ghosted for an application ending in Ghosted', () => {
    const app: ApplicationWithStages = {
      appId: 'app-1',
      company: 'Acme',
      role: 'Engineer',
      stages: [
        { appStageId: 's2', stage: 'Ghosted', createdAt: '2026-12-02T00:00:00Z' },
        { appStageId: 's1', stage: 'Applied', createdAt: '2026-12-01T00:00:00Z' },
      ],
    };
    expect(computeSankeyLinks([app])).toEqual([{ source: 'Applied', target: 'Ghosted', value: 1 }]);
  });
});
