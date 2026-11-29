# formlayer-plugin-repeatable

Repeatable field groups for [FormLayer](https://github.com/kimamov/FormLayer): users add rows of fields from a `<template>` and remove them again, with numbering, min/max limits, focus management and screen reader announcements. No dependencies.

## Install

```bash
npm install formlayer formlayer-plugin-repeatable
```

## Usage

```typescript
import { registerRepeatablePlugin } from 'formlayer-plugin-repeatable';
import { initTypo3Forms } from 'formlayer/typo3';

registerRepeatablePlugin();
initTypo3Forms();
```

```html
<section data-form-field="participants" data-field-type="repeatable"
         data-item-label="Participant" data-min="1" data-max="5"
         data-validate='[{"type":"Count","options":{"minimum":1,"maximum":5}}]'>
  <div data-fl-part="list">…server-rendered rows (data-fl-part="item")…</div>
  <template data-fl-part="template">…row markup with __INDEX__…</template>
  <p id="participants-errors" class="invalid-feedback"></p>
  <button type="button" data-fl-part="add" hidden>Add participant</button>
</section>
```

The group is a field: its value is the list of row indexes, so `Count` checks the number of rows and server errors keyed `participants` render on it. Events: `formlayer:row-added`, `formlayer:row-remove` (cancelable), `formlayer:row-removed`.

Full guide: https://github.com/kimamov/FormLayer/blob/main/docs/src/content/docs/guides/repeatable-groups.md
