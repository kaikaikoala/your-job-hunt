import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import ApplicationCard from './ApplicationCard';
import * as huntsApi from '../api/hunts';
import * as stagesApi from '../api/stages';
import type { Hunt } from '../api/hunts';
import type { ApplicationWithStages } from '../api/applications';

vi.mock('../api/hunts');
vi.mock('../api/stages');
vi.mock('./ApplicationAiAssistant', () => ({ default: () => null }));

const app: ApplicationWithStages = {
  appId: 'a1',
  company: 'Acme',
  role: 'Engineer',
  huntId: 'h1',
  latestStage: { stage: 'Offer' },
  stages: [],
};

function makeHunt(status: Hunt['status']): Hunt {
  return {
    huntId: 'h1',
    name: 'Dec 2026 Hunt',
    description: null,
    status,
    startDate: '2026-12-01',
    endDate: status === 'complete' ? '2026-12-10' : null,
  };
}

function renderCard(card: ApplicationWithStages = app) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ApplicationCard app={card} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function addStage(stage: string) {
  await userEvent.click(screen.getByRole('button', { name: 'Passed Round' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('combobox'));
  await userEvent.click(await screen.findByRole('option', { name: stage }));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Add Stage' }));
  await vi.waitFor(() => expect(stagesApi.createStage).toHaveBeenCalled());
  await vi.waitFor(() => expect(screen.queryByText('Add Stage')).not.toBeInTheDocument());
}

describe('ApplicationCard Accepted hook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(stagesApi.createStage).mockResolvedValue({} as Awaited<ReturnType<typeof stagesApi.createStage>>);
  });

  it('opens the congrats HuntEndDialog after adding an Accepted stage', async () => {
    vi.mocked(huntsApi.fetchHuntApplications).mockResolvedValue({
      hunt: makeHunt('active'),
      applications: [{ ...app, latestStage: { stage: 'Accepted' } }],
    });
    renderCard();
    expect(huntsApi.fetchHuntApplications).not.toHaveBeenCalled();
    await addStage('Accepted');
    expect(await screen.findByText('Congratulations on your offer!')).toBeInTheDocument();
    expect(huntsApi.fetchHuntApplications).toHaveBeenCalledWith('h1');
    expect(screen.getByRole('button', { name: 'Not yet' })).toBeInTheDocument();
  });

  it('does not open the dialog after adding another stage', async () => {
    renderCard();
    await addStage('Rejected');
    expect(screen.queryByText('Congratulations on your offer!')).not.toBeInTheDocument();
    expect(huntsApi.fetchHuntApplications).not.toHaveBeenCalled();
  });

  it('does not open the dialog when the hunt is complete', async () => {
    vi.mocked(huntsApi.fetchHuntApplications).mockResolvedValue({
      hunt: makeHunt('complete'),
      applications: [{ ...app, latestStage: { stage: 'Accepted' } }],
    });
    renderCard();
    await addStage('Accepted');
    await vi.waitFor(() => expect(huntsApi.fetchHuntApplications).toHaveBeenCalledWith('h1'));
    // Let the query settle before asserting the dialog stays closed.
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Congratulations on your offer!')).not.toBeInTheDocument();
  });

  it('does not load a hunt for an application without huntId', async () => {
    renderCard({ ...app, huntId: undefined });
    await addStage('Accepted');
    expect(huntsApi.fetchHuntApplications).not.toHaveBeenCalled();
    expect(screen.queryByText('Congratulations on your offer!')).not.toBeInTheDocument();
  });
});
