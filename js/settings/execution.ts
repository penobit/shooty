import { getSetting, setSetting } from '../storage/store.ts';

export const EXECUTION_TYPES = ['neck-snap', 'kick-pistol', 'knife'] as const;
export type ExecutionType = (typeof EXECUTION_TYPES)[number];
export const DEFAULT_EXECUTION_TYPE: ExecutionType = 'neck-snap';
export const EXECUTION_SETTING_KEY = 'fps.executionType';

export function isExecutionType(value: unknown): value is ExecutionType {
  return EXECUTION_TYPES.some((type) => type === value);
}

/** Current player preference; available synchronously after initStore(). */
export function getExecutionType(): ExecutionType {
  return getSetting(EXECUTION_SETTING_KEY, isExecutionType, DEFAULT_EXECUTION_TYPE);
}

export function setExecutionType(value: unknown): void {
  if (isExecutionType(value)) setSetting(EXECUTION_SETTING_KEY, value);
}
