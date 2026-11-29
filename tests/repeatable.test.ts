/**
 * Repeatable groups (issue #15): rows from a <template>, numbering, limits,
 * focus, announcements, events, the group as a field (Count, server errors).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import RepeatableField, { createRepeatableField } from '../packages/plugin-repeatable/src/repeatable';
import { registerRepeatablePlugin } from '../packages/plugin-repeatable/src/index';
import { getRegisteredFieldTypes, unregisterFieldType } from '../src/forms/field-types';
import { registerDefaultValidators } from '../src/forms/validators';
import { FormController } from '../src/forms/form-controller';
import type { RepeatableApi } from '../packages/plugin-repeatable/src/repeatable';

registerDefaultValidators();

const row = (i: string, n = '') => `
  <fieldset data-fl-part="item">
    <legend>Participant <span data-fl-part="number">${n}</span></legend>
    <div data-form-field="participants.${i}.name" data-validate='[{"type":"NotEmpty"}]'>
      <label for="p-${i}-name">Name</label>
      <input id="p-${i}-name" name="participants[${i}][name]">
      <p id="p-${i}-name-errors" class="invalid-feedback"></p>
    </div>
    <button type="button" data-fl-part="remove" hidden>Remove</button>
  </fieldset>`;

function group(rows: string[], attrs = 'data-min="1" data-max="3"', validate = ''): string {
  return `<section data-form-field="participants" data-field-type="repeatable" data-item-label="Participant" ${attrs}
      ${validate ? `data-validate='${validate}'` : ''}>
    <div data-fl-part="list">${rows.join('')}</div>
    <template data-fl-part="template">${row('__INDEX__')}</template>
    <p id="participants-errors" class="invalid-feedback"></p>
    <button type="button" data-fl-part="add" hidden>Add participant</button>
  </section>`;
}

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.querySelector<HTMLElement>('[data-field-type="repeatable"]')!;
}

const api = (w: HTMLElement) => (w as HTMLElement & { repeatable: RepeatableApi }).repeatable;
const addButton = (w: HTMLElement) => w.querySelector<HTMLButtonElement>('[data-fl-part="add"]')!;
const removeButtons = (w: HTMLElement) => [...w.querySelectorAll<HTMLButtonElement>('[data-fl-part="list"] [data-fl-part="remove"]')];
const numbers = (w: HTMLElement) => [...w.querySelectorAll('[data-fl-part="list"] [data-fl-part="number"]')].map((n) => n.textContent);

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('enhancement', () => {
  it('shows the buttons, numbers the rows and disables remove at the minimum', () => {
    const w = mount(group([row('0')]));
    new RepeatableField(w);
    expect(addButton(w).hidden).toBe(false);
    expect(removeButtons(w)[0].hidden).toBe(false);
    expect(removeButtons(w)[0].disabled).toBe(true);
    expect(numbers(w)).toEqual(['1']);
  });

  it('takes min and max from a Count rule when there are no data-min/data-max', () => {
    const w = mount(group([row('0'), row('1')], '', '[{"type":"Count","options":{"minimum":2,"maximum":2}}]'));
    new RepeatableField(w);
    expect(removeButtons(w).every((b) => b.disabled)).toBe(true);
    expect(addButton(w).disabled).toBe(true);
  });

  it('destroy() hides the buttons again', () => {
    const w = mount(group([row('0')]));
    const field = new RepeatableField(w);
    field.destroy();
    expect(addButton(w).hidden).toBe(true);
    expect(removeButtons(w)[0].hidden).toBe(true);
  });
});

describe('adding rows', () => {
  it('fills __INDEX__ with growing indexes, numbers the row and focuses its first control', () => {
    const w = mount(group([row('0'), row('4')], 'data-max="5"'));
    new RepeatableField(w);
    addButton(w).click();
    const added = w.querySelector<HTMLElement>('[data-fl-part="list"] > [data-fl-part="item"]:last-child')!;
    expect(added.dataset.index).toBe('5'); // after the highest existing index
    expect(added.querySelector('input')!.name).toBe('participants[5][name]');
    expect(document.activeElement).toBe(added.querySelector('input'));
    expect(numbers(w)).toEqual(['1', '2', '3']);
  });

  it('never reuses an index after a removal', () => {
    const w = mount(group([row('0')], 'data-max="5"'));
    new RepeatableField(w);
    const first = api(w).add()!;
    api(w).remove(first);
    expect(api(w).add()!.dataset.index).toBe('2');
  });

  it('announces the new row and dispatches formlayer:row-added', async () => {
    vi.useFakeTimers();
    const w = mount(group([row('0')]));
    new RepeatableField(w);
    const added = vi.fn();
    w.addEventListener('formlayer:row-added', added);
    addButton(w).click();
    await vi.advanceTimersByTimeAsync(600);
    expect(document.querySelector('[data-fl-live-region]')!.textContent).toBe('Participant 2 added.');
    expect((added.mock.calls[0][0] as CustomEvent).detail).toMatchObject({ name: 'participants', index: 1, count: 2 });
  });

  it('stops at the maximum', () => {
    const w = mount(group([row('0')], 'data-max="2"'));
    new RepeatableField(w);
    addButton(w).click();
    expect(addButton(w).disabled).toBe(true);
    expect(api(w).add()).toBeNull();
    expect(api(w).rows()).toHaveLength(2);
  });

  it('uses messages from the options or the wrapper', async () => {
    vi.useFakeTimers();
    const w = mount(group([row('0')]).replace('data-item-label="Participant"', 'data-item-label="Teilnehmer" data-repeatable-added="{label} {number} hinzugefügt."'));
    new (createRepeatableField({ messages: { added: 'unused' } }))(w);
    addButton(w).click();
    await vi.advanceTimersByTimeAsync(600);
    expect(document.querySelector('[data-fl-live-region]')!.textContent).toBe('Teilnehmer 2 hinzugefügt.');
  });
});

describe('removing rows', () => {
  it('removes the row, renumbers, announces and focuses the row that took its place', async () => {
    vi.useFakeTimers();
    const w = mount(group([row('0'), row('1'), row('2')]));
    new RepeatableField(w);
    removeButtons(w)[1].click();
    expect(api(w).rows().map((r) => r.dataset.index)).toEqual(['0', '2']);
    expect(numbers(w)).toEqual(['1', '2']);
    expect(document.activeElement).toBe(w.querySelector('#p-2-name'));
    await vi.advanceTimersByTimeAsync(600);
    expect(document.querySelector('[data-fl-live-region]')!.textContent).toBe('Participant 2 removed. 2 left.');
  });

  it('focuses the add button after removing the last row', () => {
    const w = mount(group([row('0'), row('1')]));
    new RepeatableField(w);
    removeButtons(w)[1].click();
    expect(document.activeElement).toBe(addButton(w));
  });

  it('formlayer:row-remove can cancel; formlayer:row-removed follows a removal', () => {
    const w = mount(group([row('0'), row('1')]));
    new RepeatableField(w);
    const removed = vi.fn();
    w.addEventListener('formlayer:row-removed', removed);
    const cancel = (e: Event) => e.preventDefault();
    w.addEventListener('formlayer:row-remove', cancel);
    removeButtons(w)[1].click();
    expect(api(w).rows()).toHaveLength(2);
    w.removeEventListener('formlayer:row-remove', cancel);
    removeButtons(w)[1].click();
    expect(api(w).rows()).toHaveLength(1);
    expect((removed.mock.calls[0][0] as CustomEvent).detail).toMatchObject({ index: 1, count: 1 });
  });
});

describe('the group as a field', () => {
  function mountForm(html: string): { form: HTMLFormElement; ctrl: FormController } {
    const form = document.createElement('form');
    form.id = 'f';
    form.innerHTML = html;
    document.body.append(form);
    const ctrl = new FormController(form, async () => {}, { fieldsMap: { repeatable: RepeatableField } });
    return { form, ctrl };
  }

  it('its value is the row indexes', () => {
    const { ctrl } = mountForm(group([row('0'), row('3')]));
    expect(ctrl.getField('participants')!.value).toEqual(['0', '3']);
  });

  it('shows a Count error in its own container (not a row’s) and focuses the add button', async () => {
    const { form, ctrl } = mountForm(group([], 'data-max="3"', '[{"type":"Count","options":{"minimum":1,"message":"Add a participant."}}]'));
    expect(await ctrl.validate()).toBe(false);
    expect(form.querySelector('#participants-errors')!.textContent).toBe('Add a participant.');
    expect(document.activeElement).toBe(addButton(form.querySelector('section')!));
    expect(addButton(form.querySelector('section')!).getAttribute('aria-describedby')).toBe('participants-errors');
  });

  it('row fields register when added and unregister when removed', async () => {
    const { form, ctrl } = mountForm(group([row('0')]));
    const w = form.querySelector<HTMLElement>('section')!;
    const added = api(w).add()!;
    await Promise.resolve();
    expect(ctrl.getField('participants.1.name')).toBeDefined();
    api(w).remove(added);
    await Promise.resolve();
    expect(ctrl.getField('participants.1.name')).toBeUndefined();
    expect(ctrl.getField('participants')!.value).toEqual(['0']);
  });

  it('server errors keyed by the group name render on the group', async () => {
    const form = document.createElement('form');
    form.innerHTML = group([row('0')]) + '<button type="submit">Send</button>';
    document.body.append(form);
    form.querySelector<HTMLInputElement>('#p-0-name')!.value = 'Ada';
    new FormController(form, async (ctx) => { ctx.applyResult({ fields: { participants: ['Too many participants.'] } }); }, { fieldsMap: { repeatable: RepeatableField } });
    form.dispatchEvent(new SubmitEvent('submit', { cancelable: true, submitter: form.querySelector('button[type="submit"]') }));
    await new Promise((r) => setTimeout(r, 10));
    expect(form.querySelector('#participants-errors')!.textContent).toBe('Too many participants.');
    expect(form.querySelector('#p-0-name-errors')!.textContent).toBe('');
  });
});

it('a container field without its own error id still skips the containers of nested fields', async () => {
  const form = document.createElement('form');
  form.innerHTML = `<div data-form-field="outer" data-field-type="repeatable" data-validate='[{"type":"Count","options":{"minimum":2}}]'>
    <div data-fl-part="list">${row('0').replaceAll('participants', 'outer').replace(` data-validate='[{"type":"NotEmpty"}]'`, '')}</div>
    <template data-fl-part="template">${row('__INDEX__').replaceAll('participants', 'outer')}</template>
    <p class="invalid-feedback" data-own></p>
    <button type="button" data-fl-part="add" hidden>Add</button>
  </div>`;
  document.body.append(form);
  const ctrl = new FormController(form, async () => {}, { fieldsMap: { repeatable: RepeatableField } });
  expect(await ctrl.validate()).toBe(false);
  expect(form.querySelector('[data-own]')!.textContent).not.toBe('');
  expect(form.querySelector('#p-0-name-errors')!.textContent).toBe('');
});

describe('registerRepeatablePlugin()', () => {
  afterEach(() => unregisterFieldType('repeatable'));

  it('registers the field type synchronously', () => {
    registerRepeatablePlugin();
    expect(getRegisteredFieldTypes()).toHaveProperty('repeatable', RepeatableField);
  });
});
