import axiosInstance from './axiosInstance';
import type { ApplicationWithStages } from './applications';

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

export interface HuntApplications {
  hunt: Hunt;
  applications: ApplicationWithStages[];
}

export const fetchHuntApplications = (huntId: string): Promise<HuntApplications> =>
  axiosInstance.get(`/hunts/${huntId}/applications`).then((r) => r.data);

export interface CreateHuntInput {
  name: string;
  description?: string;
  startDate: string;
}

export const createHunt = (input: CreateHuntInput): Promise<Hunt> =>
  axiosInstance.post('/hunts', input).then((r) => r.data);

export const completeHunt = (huntId: string, acceptedAppId?: string): Promise<Hunt> =>
  axiosInstance
    .post(`/hunts/${huntId}/complete`, acceptedAppId ? { acceptedAppId } : {})
    .then((r) => r.data);
