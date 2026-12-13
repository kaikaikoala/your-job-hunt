function parseLocalDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatDate(iso: string): string {
  return parseLocalDate(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatHuntInterval(startDate: string, endDate?: string | null): string {
  return `${formatDate(startDate)} – ${endDate ? formatDate(endDate) : 'present'}`;
}
