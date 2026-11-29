---
title: Repeatable Groups
description: Let users add and remove rows of fields, such as participants or line items.
---

`formlayer-plugin-repeatable` lets users add rows of fields from a `<template>` and remove them again. Rows are numbered, the group has a minimum and maximum, focus goes where the user expects, and every change is announced. No integrator code is needed.

```bash
npm install formlayer-plugin-repeatable
```

```typescript
import { registerRepeatablePlugin } from 'formlayer-plugin-repeatable';
import { initTypo3Forms } from 'formlayer/typo3';

registerRepeatablePlugin();
initTypo3Forms();
```

## Markup

```html
<section data-form-field="participants" data-field-type="repeatable"
         data-item-label="Participant" data-min="1" data-max="5"
         data-validate='[{"type":"Count","options":{"minimum":1,"maximum":5,"message":"Add 1 to 5 participants."}}]'
         aria-labelledby="participants-title">
  <h2 id="participants-title">Participants</h2>

  <div data-fl-part="list">
    <!-- Rows rendered by the server: at least the minimum, plus any the user submitted. -->
    <fieldset data-fl-part="item">
      <legend>Participant <span data-fl-part="number">1</span></legend>
      <div data-form-field="participants.0.name" data-validate='[{"type":"NotEmpty"}]'>
        <label for="participants-0-name">Full name</label>
        <input id="participants-0-name" name="participants[0][name]" autocomplete="off">
        <p id="participants-0-name-errors" class="invalid-feedback"></p>
      </div>
      <button type="button" data-fl-part="remove" hidden>
        Remove participant <span data-fl-part="number"></span>
      </button>
    </fieldset>
  </div>

  <template data-fl-part="template">
    <fieldset data-fl-part="item">
      <legend>Participant <span data-fl-part="number"></span></legend>
      <div data-form-field="participants.__INDEX__.name" data-validate='[{"type":"NotEmpty"}]'>
        <label for="participants-__INDEX__-name">Full name</label>
        <input id="participants-__INDEX__-name" name="participants[__INDEX__][name]" autocomplete="off">
        <p id="participants-__INDEX__-name-errors" class="invalid-feedback"></p>
      </div>
      <button type="button" data-fl-part="remove" hidden>
        Remove participant <span data-fl-part="number"></span>
      </button>
    </fieldset>
  </template>

  <p id="participants-errors" class="invalid-feedback"></p>
  <button type="button" data-fl-part="add" hidden>Add participant</button>
</section>
```

| Part | Purpose |
|------|---------|
| `data-fl-part="list"` | Holds the rows |
| `data-fl-part="item"` | One row |
| `data-fl-part="template"` | A `<template>` for new rows; `__INDEX__` is replaced by the row index |
| `data-fl-part="add"`, `data-fl-part="remove"` | The buttons. Mark them `hidden`: they appear once the group is enhanced, so users without JavaScript get the server-rendered rows and no dead buttons. |
| `data-fl-part="number"` | Filled with the row's position (1, 2, 3…), in legends and button labels |

| Attribute | Purpose |
|-----------|---------|
| `data-min`, `data-max` | Limits. Without them, the minimum and maximum of a `Count` rule are used. |
| `data-item-label` | Used in announcements (default "Item") |
| `data-repeatable-added`, `data-repeatable-removed` | Announcement texts with `{label}`, `{number}` and `{count}`, e.g. for translations from the CMS |

## Behaviour

- **Adding** copies the template with the next free index, focuses the row's first control and announces "Participant 2 added." The new row's fields register and validate like any other.
- **Removing** takes the row out, renumbers the others, focuses the row that moved into its place (or the add button after the last row) and announces "Participant 2 removed. 1 left."
- At the maximum the add button is disabled; at the minimum the remove buttons are.
- **Indexes are never reused.** After removing row 1 of 0–2, the next row gets index 3, not 1. A removed row's server errors can't land on a new one, but **the server must accept gaps** (`participants[0]`, `participants[2]`, `participants[3]`).

## The group is a field

The group registers as a field itself. Its value is the list of row indexes (`['0', '2', '3']`), so:

- a `Count` rule in `data-validate` checks the number of rows, on the client and, mirrored, on the server;
- server errors keyed by the group name (`participants`) render in the group's error container;
- group errors are linked to the add button, and after a failed submit focus goes there: it's the action that fixes "Add at least one participant".

The group's error container is found like any field's: `#<group id>-errors`, or the first `.invalid-feedback` that isn't inside one of the rows' fields.

Row fields use dotted names (`participants.1.email`), so server errors for a row field land on the right row.

## Events

```typescript
group.addEventListener('formlayer:row-added', (event) => {
  const { name, index, row, count } = event.detail;
});

// Before a row is removed: cancel to keep it, e.g. after asking for confirmation.
group.addEventListener('formlayer:row-remove', (event) => {
  if (!confirm('Remove this participant?')) event.preventDefault();
});

group.addEventListener('formlayer:row-removed', (event) => { /* … */ });
```

For your own buttons or scripts, an enhanced group has a small API:

```typescript
const group = document.querySelector('[data-form-field="participants"]');
group.repeatable.add();           // returns the new row, or null at the maximum
group.repeatable.remove(row);     // false at the minimum or when cancelled
group.repeatable.rows();
```

Messages can also be set in code:

```typescript
registerRepeatablePlugin({
  messages: { added: '{label} {number} hinzugefügt.', removed: '{label} {number} entfernt. Noch {count}.' },
});
```

## TYPO3

EXT:form has no repeatable container in the core. Extensions add one (for example a "repeatable container" form element). Whichever you use, the frontend needs this from the server:

- **Markup:** the group wrapper above, the rows the user submitted (at least the minimum), and the row markup once more inside `<template data-fl-part="template">` with `__INDEX__` in names and ids.
- **Names:** `tx_form_formframework[<form>][participants][<index>][name]`, with `data-form-field="participants.<index>.name"`.
- **Gaps:** accept any set of indexes; don't expect `0…n-1`.
- **Errors:** key them by the element path. FormLayer maps both `tx_form_formframework[<form>][participants][1][email]` and `participants.1.email` to the field `participants.1.email`, and `participants` to the group.
- **Limits:** validate the number of rows on the server too, and render the same `Count` rule into `data-validate`.

The playground scenario `04-repeatable` and its mock server (`playground/server/forms.ts`) show the full round trip.
