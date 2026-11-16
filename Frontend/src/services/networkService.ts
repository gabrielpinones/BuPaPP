import { api } from '@/services/api';

export type StopRef = { code: string; name: string } | null;

export type LineSummary = {
  id: number;
  code: string;
  name: string;
  color: string;
  status: 'ACTIVE' | 'SUSPENDED';
  statusReason: string | null;
  expectedResumeAt: string | null;
  inServiceNow: boolean;
  endpoints: { start: StopRef; end: StopRef };
};

export const getLines = () => api.get<LineSummary[]>('/lines');
