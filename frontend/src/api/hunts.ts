import axiosInstance from './axiosInstance';

export type HuntStatus = 'active' | 'complete';

export interface Hunt {
  huntId: string;
  name: string;
  description: string | null;
  status: HuntStatus;
  startDate: string;
  endDate: string | null;
}

export interface StageCounts {
  applied: number;
  inProgress: number;
  offer: number;
  rejected: number;
  ghosted: number;
  declined: number;
  accepted: number;
}

export type HuntSummary = Hunt & { stageCounts: StageCounts };

export const fetchHunts = (): Promise<HuntSummary[]> =>
  axiosInstance.get('/hunts').then((r) => r.data.hunts);
