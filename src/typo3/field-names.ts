/**
 * Turn an error key from TYPO3 into a FormLayer field name (dotted path).
 *
 * - `tx_form_formframework[contact][email]` → `email`
 * - `tx_form_formframework[contact][participants][1][email]` → `participants.1.email`
 * - `participants[1][email]` → `participants.1.email`
 * - `email`, `participants.1.email` → unchanged
 */
export function typo3KeyToFieldName(key: string): string {
  const prefixed = /^tx_form_formframework\[[^\]]*\](\[.+)$/.exec(key);
  const rest = prefixed ? prefixed[1] : key;
  const segments = Array.from(rest.matchAll(/\[([^\]]*)\]/g), (match) => match[1]);
  if (prefixed) return segments.join('.');
  if (segments.length === 0) return key;
  return [rest.slice(0, rest.indexOf('[')), ...segments].join('.');
}
