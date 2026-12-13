export const TERMINAL_STAGES: ReadonlySet<string> = new Set(['Rejected']);
export const isTerminalStage = (stage?: string): boolean => !!stage && TERMINAL_STAGES.has(stage);
