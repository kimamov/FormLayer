import { registerFieldType } from 'formlayer';
import RepeatableField, { createRepeatableField } from './repeatable';
import type { RepeatableOptions } from './repeatable';

export { RepeatableField, createRepeatableField };
export default RepeatableField;
export type { RepeatableOptions, RepeatableMessages, RepeatableRowDetail, RepeatableApi } from './repeatable';

export const REPEATABLE_FIELD_TYPE = 'repeatable';

export interface RegisterRepeatableOptions extends RepeatableOptions {
  /** Field type to register (`data-field-type`). Default: `repeatable`. */
  type?: string;
}

/**
 * Register the repeatable group field type (`data-field-type="repeatable"`).
 * It is small and registered synchronously, so the add/remove buttons appear
 * as soon as the form is enhanced.
 */
export function registerRepeatablePlugin(options: RegisterRepeatableOptions = {}): void {
  const { type = REPEATABLE_FIELD_TYPE, ...config } = options;
  registerFieldType(type, Object.keys(config).length > 0 ? createRepeatableField(config) : RepeatableField);
}
