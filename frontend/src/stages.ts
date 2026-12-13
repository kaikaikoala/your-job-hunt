export const TERMINAL_STAGES: ReadonlySet<string> = new Set([
  'Rejected',
  'Ghosted',
  'Declined',
  'Accepted',
]);
export const isTerminalStage = (stage?: string): boolean => !!stage && TERMINAL_STAGES.has(stage);
