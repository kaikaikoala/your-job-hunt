import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import HuntEndDialog from './HuntEndDialog';
import * as huntsApi from '../api/hunts';
import type { Hunt } from '../api/hunts';
import type { ApplicationWithStages } from '../api/applications';

vi.mock('../api/hunts');

const hunt: Hunt = {
  huntId: 'h1',
  name: 'Dec 2026 Hunt',
  description: null,
  status: 'active',
  startDate: '2026-12-01',
  endDate: null,
};

function app(appId: string, stage: string, company = `Co ${appId}`, role = 'Engineer'): ApplicationWithStages {
  return { appId, company, role, huntId: 'h1', latestStage: { stage }, stages: [] };
}

function renderDialog(
  applications: ApplicationWithStages[],
  props: { variant?: 'confirm' | 'congrats'; onClose?: () => void } = {},
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(qc, 'invalidateQueries');
  render(
    <QueryClientProvider client={qc}>
      <HuntEndDialog
        open
        onClose={props.onClose ?? (() => {})}
        hunt={hunt}
        applications={applications}
        variant={props.variant}
      />
    </QueryClientProvider>,
  );
  return { invalidate };
}

describe('HuntEndDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(huntsApi.completeHunt).mockResolvedValue({ ...hunt, status: 'complete', endDate: '2026-12-13' });
  });

  it('counts open applications and offers, ignoring terminal ones', () => {
    renderDialog([
      app('a1', 'Applied'),
      app('a2', 'Interview'),
      app('a3', 'Rejected'),
      app('a4', 'Offer'),
      app('a5', 'Accepted'),
    ]);
    expect(
      screen.getByText('Ending this hunt will mark 2 open applications as Ghosted and 1 offers as Declined.'),
    ).toBeInTheDocument();
  });

  it('has no radio list without Offer applications and ends the hunt without acceptedAppId', async () => {
    const onClose = vi.fn();
    const { invalidate } = renderDialog([app('a1', 'Applied')], { onClose });
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'End hunt' }));
    expect(huntsApi.completeHunt).toHaveBeenCalledWith('h1', undefined);
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['applications'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['hunts'] });
  });

  it('has no radio list when an application is already Accepted', () => {
    renderDialog([app('a1', 'Offer'), app('a2', 'Accepted')]);
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End hunt' })).toBeEnabled();
  });

  it('requires an offer choice and sends the chosen app as acceptedAppId', async () => {
    renderDialog([
      app('a1', 'Offer', 'Acme', 'Backend Engineer'),
      app('a2', 'Offer', 'Globex', 'Staff Engineer'),
      app('a3', 'Applied'),
    ]);
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'None accepted' })).not.toBeChecked();
    const endButton = screen.getByRole('button', { name: 'End hunt' });
    expect(endButton).toBeDisabled();
    expect(
      screen.getByText('Ending this hunt will mark 1 open applications as Ghosted and 2 offers as Declined.'),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Acme — Backend Engineer' }));
    expect(endButton).toBeEnabled();
    expect(
      screen.getByText('Ending this hunt will mark 1 open applications as Ghosted and 1 offers as Declined.'),
    ).toBeInTheDocument();

    await userEvent.click(endButton);
    expect(huntsApi.completeHunt).toHaveBeenCalledWith('h1', 'a1');
  });

  it('sends no acceptedAppId when "None accepted" is chosen', async () => {
    renderDialog([app('a1', 'Offer', 'Acme', 'Backend Engineer')]);
    await userEvent.click(screen.getByRole('radio', { name: 'None accepted' }));
    await userEvent.click(screen.getByRole('button', { name: 'End hunt' }));
    expect(huntsApi.completeHunt).toHaveBeenCalledWith('h1', undefined);
  });

  it('shows the congrats variant without a radio list', () => {
    renderDialog([app('a1', 'Accepted'), app('a2', 'Offer'), app('a3', 'Applied')], { variant: 'congrats' });
    expect(screen.getByText('Congratulations on your offer!')).toBeInTheDocument();
    expect(screen.getByText('Want to wrap up this hunt?')).toBeInTheDocument();
    expect(
      screen.getByText('Ending this hunt will mark 1 open applications as Ghosted and 1 offers as Declined.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Not yet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End hunt' })).toBeEnabled();
  });

  it('shows a generic error when the server gives no message', async () => {
    vi.mocked(huntsApi.completeHunt).mockRejectedValue(new Error('boom'));
    renderDialog([app('a1', 'Applied')]);
    await userEvent.click(screen.getByRole('button', { name: 'End hunt' }));
    expect(await screen.findByText("Couldn't end the hunt. Please try again.")).toBeInTheDocument();
  });
});
