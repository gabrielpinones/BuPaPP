import { api } from '@/services/api';
import type { OperationSettings } from './index';

export type SettingsField = 'toleranceMinutes' | 'staleLocationSeconds' | 'lostLocationSeconds';
export type SettingsValues = Pick<OperationSettings, SettingsField>;

export interface OperationSettingsRecord extends OperationSettings {
  updatedBy: number | null;
  updatedAt: string | null;
}

export const getSettings = () => api.get<OperationSettingsRecord>('/admin/operation-settings');

export const updateOperationSettings = (changes: Partial<SettingsValues>) =>
  api.put<OperationSettingsRecord>('/admin/operation-settings', changes);
