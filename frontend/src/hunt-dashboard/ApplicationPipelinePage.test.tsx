import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import { AxiosError, type AxiosResponse } from 'axios';
import { theme } from '../theme';
import ApplicationPipelinePage from './ApplicationPipelinePage';
import * as huntsApi from '../api/hunts';
import * as emailSettingsApi from '../api/emailSettings';
import type { Hunt } from '../api/hunts';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { displayName: 'Test User', photoURL: null },
    signOut: vi.fn(),
  }),
}));

vi.mock('../api/hunts');
vi.mock('../api/emailSettings');
vi.mock('../api/applications');

function makeHunt(overrides: Partial<Hunt> = {}): Hunt {
  return {
    huntId: 'h1',
    name: 'Dec 2026 Hunt',
    description: 'Looking for staff roles',
    status: 'active',
    startDate: '2026-12-01',
    endDate: null,
    ...overrides,
  };
}

function renderPage(huntId = 'h1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider theme={theme}>
        <MemoryRouter initialEntries={[`/application-pipeline/${huntId}`]}>
          <Routes>
            <Route path="/application-pipeline/:huntId" element={<ApplicationPipelinePage />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe('ApplicationPipelinePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(emailSettingsApi.fetchEmailSettings).mockResolvedValue(null);
  });

  it('shows the hunt name, status chip, interval and description', async () => {
    vi.mocked(huntsApi.fetchHuntApplications).mockResolvedValue({
      hunt: makeHunt(),
      applications: [],
    });
    renderPage();
    expect(await screen.findByText('Dec 2026 Hunt')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Dec 1, 2026 – present')).toBeInTheDocument();
    expect(screen.getByText('Looking for staff roles')).toBeInTheDocument();
    expect(huntsApi.fetchHuntApplications).toHaveBeenCalledWith('h1');
  });

  it('shows Complete and the end date for a completed hunt', async () => {
    vi.mocked(huntsApi.fetchHuntApplications).mockResolvedValue({
      hunt: makeHunt({ status: 'complete', endDate: '2027-03-03', description: null }),
      applications: [],
    });
    renderPage();
    expect(await screen.findByText('Complete')).toBeInTheDocument();
    expect(screen.getByText('Dec 1, 2026 – Mar 3, 2027')).toBeInTheDocument();
  });

  it('shows "Hunt not found" on a 404', async () => {
    const response = { status: 404, data: {}, headers: {}, statusText: 'Not Found', config: {} } as AxiosResponse;
    vi.mocked(huntsApi.fetchHuntApplications).mockRejectedValue(
      new AxiosError('Not Found', 'ERR_BAD_REQUEST', undefined, undefined, response),
    );
    renderPage('missing');
    expect(await screen.findByText('Hunt not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to hunts' })).toHaveAttribute('href', '/hunt');
  });

  it('shows an End hunt button for an active hunt that opens the dialog', async () => {
    vi.mocked(huntsApi.fetchHuntApplications).mockResolvedValue({
      hunt: makeHunt(),
      applications: [],
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'End hunt' }));
    expect(await screen.findByText('End this hunt?')).toBeInTheDocument();
  });

  it('hides the End hunt button for a completed hunt', async () => {
    vi.mocked(huntsApi.fetchHuntApplications).mockResolvedValue({
      hunt: makeHunt({ status: 'complete', endDate: '2027-03-03' }),
      applications: [],
    });
    renderPage();
    expect(await screen.findByText('Complete')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'End hunt' })).not.toBeInTheDocument();
  });
});
