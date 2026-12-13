import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import HuntAddDialog from './HuntAddDialog';
import * as huntsApi from '../api/hunts';

vi.mock('../api/hunts');

function renderDialog() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/hunt']}>
        <Routes>
          <Route path="/hunt" element={<HuntAddDialog open onClose={() => {}} />} />
          <Route path="/application-pipeline/:huntId" element={<div>Pipeline page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('HuntAddDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('pre-fills the name and start date from today', () => {
    renderDialog();
    expect(screen.getByLabelText(/name/i)).toHaveValue('Dec 2026 Hunt');
    expect(screen.getByLabelText(/start date/i)).toHaveValue('2026-12-13');
  });

  it('disables Create when the name is blank', async () => {
    renderDialog();
    await userEvent.clear(screen.getByLabelText(/name/i));
    await userEvent.type(screen.getByLabelText(/name/i), '   ');
    expect(screen.getByRole('button', { name: 'Create' })).toBeDisabled();
  });

  it('submits trimmed values and navigates to the new hunt', async () => {
    vi.mocked(huntsApi.createHunt).mockResolvedValue({
      huntId: 'h9',
      name: 'Spring push',
      description: 'Backend roles',
      status: 'active',
      startDate: '2026-12-13',
      endDate: null,
    });
    renderDialog();
    const name = screen.getByLabelText(/name/i);
    await userEvent.clear(name);
    await userEvent.type(name, '  Spring push  ');
    await userEvent.type(screen.getByLabelText(/description/i), '  Backend roles ');
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(await screen.findByText('Pipeline page')).toBeInTheDocument();
    expect(huntsApi.createHunt).toHaveBeenCalledWith({
      name: 'Spring push',
      description: 'Backend roles',
      startDate: '2026-12-13',
    });
  });

  it('shows a generic error when the server gives no message', async () => {
    vi.mocked(huntsApi.createHunt).mockRejectedValue(new Error('boom'));
    renderDialog();
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(
      await screen.findByText("Couldn't create the hunt. Check the name and start date."),
    ).toBeInTheDocument();
  });
});
