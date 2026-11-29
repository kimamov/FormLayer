import { announce, defineField } from 'formlayer';
import type { DefinedFieldClass, FieldAdapter, FieldContext } from 'formlayer';

export interface RepeatableMessages {
  /** Announced after a row was added. Placeholders: `{label}`, `{number}`, `{count}`. */
  added: string;
  /** Announced after a row was removed. Placeholders: `{label}`, `{number}`, `{count}`. */
  removed: string;
}

export interface RepeatableOptions {
  messages?: Partial<RepeatableMessages>;
  /** Placeholder replaced by the row index in the template. Default: `__INDEX__`. */
  placeholder?: string;
}

export interface RepeatableRowDetail {
  /** The group's field name, e.g. `participants`. */
  name: string;
  /** The row's index in field names (`participants.3.email` → 3). Indexes are never reused. */
  index: number;
  row: HTMLElement;
  /** Number of rows after the change. */
  count: number;
}

declare global {
  interface HTMLElementEventMap {
    'formlayer:row-added': CustomEvent<RepeatableRowDetail>;
    /** Before a row is removed. Call `preventDefault()` to keep it. */
    'formlayer:row-remove': CustomEvent<RepeatableRowDetail>;
    'formlayer:row-removed': CustomEvent<RepeatableRowDetail>;
  }
}

const DEFAULT_MESSAGES: RepeatableMessages = {
  added: '{label} {number} added.',
  removed: '{label} {number} removed. {count} left.',
};

const FOCUSABLE = 'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Read `minimum` / `maximum` from a `Count` rule in `data-validate`, if there is one. */
function countRule(wrapper: HTMLElement): { minimum?: number; maximum?: number } {
  try {
    const rules = JSON.parse(wrapper.getAttribute('data-validate') ?? '[]') as Array<{ type?: string; options?: Record<string, unknown> }>;
    const rule = rules.find((r) => r.type === 'Count');
    const number = (value: unknown) => (value === undefined || value === '' ? undefined : Number(value));
    return { minimum: number(rule?.options?.minimum), maximum: number(rule?.options?.maximum) };
  } catch {
    return {};
  }
}

/**
 * Create a repeatable group field class with your own messages.
 * `registerRepeatablePlugin(options)` does this for you.
 */
export function createRepeatableField(config: RepeatableOptions = {}): DefinedFieldClass {
  return defineField({
    setup(ctx) {
      return setupRepeatable(ctx, config);
    },
  });
}

function setupRepeatable(ctx: FieldContext, config: RepeatableOptions): FieldAdapter {
  const { wrapper, name, signal } = ctx;
  const placeholder = config.placeholder ?? '__INDEX__';

  /** Elements of this group, not of a group nested in one of its rows. */
  const own = <T extends HTMLElement = HTMLElement>(part: string): T[] =>
    Array.from(wrapper.querySelectorAll<T>(`[data-fl-part="${part}"]`)).filter((el) => el.closest('[data-form-field]') === wrapper);
  const ownOne = <T extends HTMLElement = HTMLElement>(part: string): T => {
    const [el] = own<T>(part);
    if (!el) throw new Error(`[FormLayer] Repeatable "${name}" needs an element with data-fl-part="${part}"`);
    return el;
  };

  const list = ownOne('list');
  const template = ownOne<HTMLTemplateElement>('template');
  const addButton = ownOne<HTMLButtonElement>('add');

  const rule = countRule(wrapper);
  const attr = (key: string) => (wrapper.dataset[key] !== undefined && wrapper.dataset[key] !== '' ? Number(wrapper.dataset[key]) : undefined);
  const min = attr('min') ?? rule.minimum ?? 0;
  const max = attr('max') ?? rule.maximum ?? Infinity;
  const label = wrapper.dataset.itemLabel ?? 'Item';
  const messages: RepeatableMessages = {
    ...DEFAULT_MESSAGES,
    ...config.messages,
    ...(wrapper.dataset.repeatableAdded ? { added: wrapper.dataset.repeatableAdded } : {}),
    ...(wrapper.dataset.repeatableRemoved ? { removed: wrapper.dataset.repeatableRemoved } : {}),
  };

  const rows = (): HTMLElement[] => own('item').filter((row) => list.contains(row));

  const indexPattern = new RegExp(`^${escapeRegExp(name)}\\.(\\d+)(\\.|$)`);
  /** The row's index: `data-index`, or read from the names of its fields. */
  function indexOf(row: HTMLElement): number {
    if (row.dataset.index !== undefined) return Number(row.dataset.index);
    for (const field of Array.from(row.querySelectorAll('[data-form-field]'))) {
      const match = indexPattern.exec(field.getAttribute('data-form-field') ?? '');
      if (match) {
        row.dataset.index = match[1];
        return Number(match[1]);
      }
    }
    return -1;
  }

  // Indexes only grow: the server must accept gaps, but a removed row's errors can't land on a new one.
  let nextIndex = Math.max(-1, ...rows().map(indexOf)) + 1;

  function detail(row: HTMLElement, count = rows().length): RepeatableRowDetail {
    return { name, index: indexOf(row), row, count };
  }

  function refresh(): void {
    const all = rows();
    all.forEach((row, i) => {
      for (const number of own('number').filter((el) => row.contains(el))) number.textContent = String(i + 1);
      for (const remove of own<HTMLButtonElement>('remove').filter((el) => row.contains(el))) {
        remove.hidden = false;
        remove.disabled = all.length <= min;
      }
    });
    addButton.hidden = false;
    addButton.disabled = all.length >= max;
  }

  function focusFirstIn(element: HTMLElement | null | undefined): boolean {
    const target = element?.querySelector<HTMLElement>(FOCUSABLE);
    if (!target) return false;
    target.focus();
    return document.activeElement === target;
  }

  function add(): HTMLElement | null {
    if (rows().length >= max) return null;
    const index = nextIndex++;
    const holder = document.createElement('template');
    holder.innerHTML = template.innerHTML.split(placeholder).join(String(index));
    const row = holder.content.querySelector<HTMLElement>('[data-fl-part="item"]');
    if (!row) throw new Error(`[FormLayer] Repeatable "${name}": the template needs a data-fl-part="item" element`);
    row.dataset.index = String(index);
    list.append(holder.content);
    refresh();
    const count = rows().length;
    focusFirstIn(row);
    announce(format(messages.added, { label, number: count, count }), wrapper);
    wrapper.dispatchEvent(new CustomEvent('formlayer:row-added', { bubbles: true, detail: detail(row, count) }));
    ctx.commit();
    return row;
  }

  function remove(row: HTMLElement): boolean {
    const all = rows();
    const position = all.indexOf(row);
    if (position === -1 || all.length <= min) return false;
    const before = new CustomEvent('formlayer:row-remove', { bubbles: true, cancelable: true, detail: detail(row, all.length - 1) });
    if (!wrapper.dispatchEvent(before)) return false;

    const next = all[position + 1];
    row.remove();
    refresh();
    const count = rows().length;
    // Focus the row that moved into its place, else the add button.
    if (!focusFirstIn(next)) addButton.focus();
    announce(format(messages.removed, { label, number: position + 1, count }), wrapper);
    wrapper.dispatchEvent(new CustomEvent('formlayer:row-removed', { bubbles: true, detail: { ...before.detail, count } }));
    ctx.commit();
    return true;
  }

  addButton.addEventListener('click', () => add(), { signal });
  list.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('[data-fl-part="remove"]');
    if (!button || !own('remove').includes(button)) return;
    const row = button.closest<HTMLElement>('[data-fl-part="item"]');
    if (row) remove(row);
  }, { signal });

  refresh();
  // Group errors (e.g. "Add at least one participant") belong to the add button: it's
  // where focus goes after a failed submit, and the action that fixes them.
  ctx.setControl(addButton);

  // Expose add/remove for integrator code: `wrapper.repeatable.add()`.
  (wrapper as HTMLElement & { repeatable?: RepeatableApi }).repeatable = { add, remove, rows };

  return {
    /** The row indexes, e.g. `['0', '2']`: `Count` counts them. */
    read: () => rows().map((row) => String(indexOf(row))),
    // Rows come from markup and user actions; a value can't create them.
    write: () => {},
    reset: () => refresh(),
    destroy() {
      addButton.hidden = true;
      for (const button of own<HTMLButtonElement>('remove')) button.hidden = true;
      delete (wrapper as HTMLElement & { repeatable?: RepeatableApi }).repeatable;
    },
  };
}

/** `wrapper.repeatable` on an enhanced group. */
export interface RepeatableApi {
  /** Add a row (as the add button does). Returns it, or `null` at the maximum. */
  add(): HTMLElement | null;
  /** Remove a row (as its remove button does). Returns `false` at the minimum or when cancelled. */
  remove(row: HTMLElement): boolean;
  rows(): HTMLElement[];
}

/**
 * Repeatable group of fields: rows added from a `<template>`, removed again,
 * numbered, limited, with focus management and announcements. The group is a
 * field itself (value: its row indexes), so a `Count` rule and server errors
 * keyed by the group name render on it.
 */
const RepeatableField: DefinedFieldClass = createRepeatableField();
export default RepeatableField;
