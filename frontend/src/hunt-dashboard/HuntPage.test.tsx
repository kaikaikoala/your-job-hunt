import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import { theme } from '../theme';
import HuntPage from './HuntPage';
import * as applicationsApi from '../api/applications';
import * as emailSettingsApi from '../api/emailSettings';
import * as huntsApi from '../api/hunts';
import type { HuntSummary, StageCounts } from '../api/hunts';

// Mock Firebase auth context
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { displayName: 'Test User', photoURL: null },
    signOut: vi.fn(),
  }),
}));

vi.mock('../api/applications');
vi.mock('../api/emailSettings');
vi.mock('../api/hunts');

const ZERO_COUNTS: StageCounts = {
  applied: 0, inProgress: 0, offer: 0, rejected: 0, ghosted: 0, declined: 0, accepted: 0,
};

function makeHunt(overrides: Partial<HuntSummary> = {}): HuntSummary {
  return {
    huntId: 'h1',
    name: 'Dec 2026 Hunt',
    description: null,
    status: 'active',
    startDate: '2026-12-01',
    endDate: null,
    stageCounts: ZERO_COUNTS,
    ...overrides,
  };
}

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <ThemeProvider theme={theme}>
        <MemoryRouter>{ui}</MemoryRouter>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

describe('HuntPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(emailSettingsApi.fetchEmailSettings).mockResolvedValue(null);
  });

  it('shows loading indicator while hunts are pending', () => {
    vi.mocked(huntsApi.fetchHunts).mockReturnValue(new Promise(() => {}));
    renderWithProviders(<HuntPage />);
    expect(screen.getAllByRole('progressbar').length).toBeGreaterThan(0);
  });

  it('shows empty state when there are no hunts', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([]);
    renderWithProviders(<HuntPage />);
    await waitFor(() => {
      expect(screen.getByText('No hunts yet.')).toBeInTheDocument();
    });
  });

  it('renders one card per hunt in the given order', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([
      makeHunt({ huntId: 'h2', name: 'Dec 2026 Hunt', startDate: '2026-12-01' }),
      makeHunt({ huntId: 'h1', name: 'Mar 2026 Hunt', status: 'complete', startDate: '2026-03-01', endDate: '2026-06-15' }),
    ]);
    renderWithProviders(<HuntPage />);
    const cards = await screen.findAllByTestId('hunt-card');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText('Dec 2026 Hunt')).toBeInTheDocument();
    expect(within(cards[0]).getByText('Dec 1, 2026 – present')).toBeInTheDocument();
    expect(within(cards[1]).getByText('Mar 2026 Hunt')).toBeInTheDocument();
    expect(within(cards[1]).getByText('Mar 1, 2026 – Jun 15, 2026')).toBeInTheDocument();
  });

  it('shows the "Go to active hunt" chip when a hunt is active', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([makeHunt()]);
    renderWithProviders(<HuntPage />);
    expect(await screen.findByText('Go to active hunt')).toBeInTheDocument();
  });

  it('hides the "Go to active hunt" chip when no hunt is active', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([
      makeHunt({ status: 'complete', endDate: '2026-12-10' }),
    ]);
    renderWithProviders(<HuntPage />);
    await screen.findAllByTestId('hunt-card');
    expect(screen.queryByText('Go to active hunt')).not.toBeInTheDocument();
  });

  it('shows funnel counts and only non-zero terminal counts in the footer', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([
      makeHunt({
        stageCounts: { ...ZERO_COUNTS, applied: 10, inProgress: 4, offer: 1, rejected: 3, ghosted: 1 },
      }),
    ]);
    renderWithProviders(<HuntPage />);
    const [card] = await screen.findAllByTestId('hunt-card');
    expect(within(card).getByText('10')).toBeInTheDocument();
    expect(within(card).getByText('4')).toBeInTheDocument();
    expect(within(card).getByText('Rejected 3 · Ghosted 1')).toBeInTheDocument();
    expect(within(card).queryByText(/Declined/)).not.toBeInTheDocument();
    expect(within(card).queryByText(/Accepted/)).not.toBeInTheDocument();
  });

  it('hides the terminal footer when all terminal counts are zero', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([
      makeHunt({ stageCounts: { ...ZERO_COUNTS, applied: 2 } }),
    ]);
    renderWithProviders(<HuntPage />);
    const [card] = await screen.findAllByTestId('hunt-card');
    expect(within(card).queryByText(/Rejected|Ghosted|Declined|Accepted/)).not.toBeInTheDocument();
  });

  it('"New Application" button opens the add dialog', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([]);
    renderWithProviders(<HuntPage />);
    await waitFor(() => screen.getByText('No hunts yet.'));

    await userEvent.click(screen.getByRole('button', { name: /new application/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText(/company/i)).toBeInTheDocument();
  });

  it('"New hunt" chip opens the hunt dialog', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([makeHunt()]);
    renderWithProviders(<HuntPage />);
    await userEvent.click(await screen.findByText('New hunt'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument();
  });

  it('"Start a hunt" button in the empty state opens the hunt dialog', async () => {
    vi.mocked(huntsApi.fetchHunts).mockResolvedValue([]);
    renderWithProviders(<HuntPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Start a hunt' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument();
  });

  it('shows "Sync Emails" button when email settings exist', async () => {
    vi.mocked(applicationsApi.fetchApplications).mockResolvedValue([]);
    vi.mocked(emailSettingsApi.fetchEmailSettings).mockResolvedValue({ email: 'me@gmail.com' });
    renderWithProviders(<HuntPage />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /sync emails/i })).toBeInTheDocument();
    });
  });

  it('"Sync Emails" button is disabled and shows "Syncing…" while a sync is running', async () => {
    vi.mocked(applicationsApi.fetchApplications).mockResolvedValue([]);
    vi.mocked(emailSettingsApi.fetchEmailSettings).mockResolvedValue({ email: 'me@gmail.com' });
    vi.mocked(emailSettingsApi.startEmailSync).mockResolvedValue({ syncId: 'sync-1', status: 'running' });
    vi.mocked(emailSettingsApi.fetchEmailSync).mockResolvedValue({ syncId: 'sync-1', status: 'running' });

    renderWithProviders(<HuntPage />);
    const syncBtn = await screen.findByRole('button', { name: /sync emails/i });

    await userEvent.click(syncBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /syncing/i })).toBeDisabled();
    });
  });

  it('"Sync Emails" button re-enables after sync completes', async () => {
    vi.mocked(applicationsApi.fetchApplications).mockResolvedValue([]);
    vi.mocked(emailSettingsApi.fetchEmailSettings).mockResolvedValue({ email: 'me@gmail.com' });
    vi.mocked(emailSettingsApi.startEmailSync).mockResolvedValue({ syncId: 'sync-1', status: 'running' });
    vi.mocked(emailSettingsApi.fetchEmailSync).mockResolvedValue({ syncId: 'sync-1', status: 'completed' });

    renderWithProviders(<HuntPage />);
    const syncBtn = await screen.findByRole('button', { name: /sync emails/i });

    await userEvent.click(syncBtn);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /sync emails/i })).not.toBeDisabled();
    });
  });
});
