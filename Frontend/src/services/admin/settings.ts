import { api } from '@/services/api';
import type { SettingsValues } from '@/components/admin/settingsRules';
import type { OperationSettings } from './index';

export interface OperationSettingsRecord extends OperationSettings {
  updatedBy: number | null;
  updatedAt: string | null;
}

export const getSettings = () => api.get<OperationSettingsRecord>('/admin/operation-settings');

export const updateOperationSettings = (changes: Partial<SettingsValues>) =>
  api.put<OperationSettingsRecord>('/admin/operation-settings', changes);
