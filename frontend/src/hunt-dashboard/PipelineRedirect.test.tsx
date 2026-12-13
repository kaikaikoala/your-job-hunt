import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import PipelineRedirect from './PipelineRedirect';
import * as huntsApi from '../api/hunts';
import type { HuntSummary } from '../api/hunts';

vi.mock('../api/hunts');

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

function PipelineStub() {
  const { huntId } = useParams();
  return <div>pipeline {huntId}</div>;
}

function renderRedirect() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/application-pipeline']}>
        <Routes>
          <Route path="/application-pipeline" element={<PipelineRedirect />} />
          <Route path="/application-pipeline/:huntId" element={<PipelineStub />} />
          <Route path="/hunt" element={<div>hunt page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('PipelineRedirect', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a spinner while hunts load', () => {
    vi.mocked(huntsApi.fetchHunts).mockReturnValue(new Promise(() => {}));
    renderRedirect();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('redirects to the first active hunt', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([
      makeHunt({ huntId: 'active-new' }),
      makeHunt({ huntId: 'active-old', startDate: '2026-01-01' }),
      makeHunt({ huntId: 'done', status: 'complete', endDate: '2026-11-30' }),
    ]);
    renderRedirect();
    expect(await screen.findByText('pipeline active-new')).toBeInTheDocument();
  });

  it('redirects to the most recent hunt when only completed hunts exist', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([
      makeHunt({ huntId: 'done-new', status: 'complete', endDate: '2026-11-30' }),
      makeHunt({ huntId: 'done-old', status: 'complete', endDate: '2026-05-01' }),
    ]);
    renderRedirect();
    expect(await screen.findByText('pipeline done-new')).toBeInTheDocument();
  });

  it('redirects to /hunt when there are no hunts', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([]);
    renderRedirect();
    expect(await screen.findByText('hunt page')).toBeInTheDocument();
  });
});
