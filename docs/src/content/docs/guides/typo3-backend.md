---
title: TYPO3 Backend
description: PHP middleware, Fluid templates, and FlexForm settings for AJAX form submission.
---

The TYPO3 integration is split into a **frontend JavaScript layer** (`initTypo3Forms`) and a **backend PHP layer** in the sitepackage extension. The backend intercepts AJAX submissions and returns JSON instead of a full HTML page reload.

## Overview

```mermaid
sequenceDiagram
    participant Browser
    participant Middleware as AjaxFormSubmitMiddleware
    participant FormRuntime
    participant Fluid as FluidFormRenderer

    Browser->>Middleware: POST + X-Form-Ajax: 1
    Middleware->>FormRuntime: bind(request) + process step
    alt validation failed
        Middleware-->>Browser: JSON valid:false + errors + state
    else next step
        FormRuntime->>Fluid: render()
        Middleware-->>Browser: JSON valid:true + html + state + page
    else finished
        FormRuntime->>FormRuntime: invokeFinishers()
        Middleware-->>Browser: JSON finished:true + message/redirect
    end
```

## Request Middleware

`AjaxFormSubmitMiddleware` (`packages/sitepackage/Classes/Middleware/AjaxFormSubmitMiddleware.php`) is registered in `Configuration/RequestMiddlewares.php`:

```php
'frontend' => [
    't13forms/ajax-form-submit' => [
        'target' => \T13Forms\Sitepackage\Middleware\AjaxFormSubmitMiddleware::class,
        'after' => ['typo3/cms-frontend/prepare-tsfe-rendering'],
        'before' => ['typo3/cms-frontend/shortcut-and-mountpoint-redirect'],
    ],
],
```

### Detection

The middleware activates when **all** of the following are true:

- Request method is `POST`
- Header `X-Form-Ajax: 1` is present (set by `createTypo3Submit` on the frontend)

Non-AJAX requests pass through to the normal TYPO3 form controller unchanged.

### Processing Steps

1. **Parse form arguments** from `tx_form_formframework[...]`
2. **Require `__persistenceIdentifier`** — identifies which form definition to load
3. **Load form definition** via `FormPersistenceManager`
4. **Set `renderingOptions.useAjax = true`** — ensures re-rendered HTML includes AJAX-specific hidden fields
5. **Build and bind FormRuntime** — same processing as a normal POST (validation, page resolution, state)
6. **Filter client-variant errors** — errors on conditionally hidden fields are stripped
7. **Return JSON** based on outcome

### JSON Response Shape

Every response uses a consistent structure:

```typescript
{
  valid: boolean;
  errors: Record<string, string[]>;
  page: { current: number; total: number };
  finished: boolean;
  redirect: string | null;
  message: string | null;   // finisher HTML when finished
  html: string | null;      // next step HTML (full <form> from Fluid)
  state: string;            // HMAC-protected serialized FormState
}
```

| Outcome | `valid` | `finished` | `html` | `message` |
|---------|---------|------------|--------|-----------|
| Validation error | `false` | `false` | `null` | `null` |
| Next step (incl. summary) | `true` | `false` | rendered form HTML | `null` |
| Finishers (inline) | `true` | `true` | `null` | finisher output |
| Finishers (redirect) | `true` | `true` | `null` | `null` (+ `redirect`) |

HTTP status codes: `400` for malformed requests, `500` for unhandled exceptions.

### Multistep and Summary Steps

When validation passes and the form is not yet past the last page, the middleware calls `FormRuntime::render()` and returns the result as `html`. This includes:

- Regular input steps
- **Summary steps** (pages with no input fields, only review content)
- Navigation buttons (Next, Previous, Submit)

The rendered HTML is a complete `<form>` element from the Fluid template. The frontend `remount` function replaces the old form's `outerHTML` and registers a fresh controller.

When the user submits the summary step, `__currentPage` indicates past-the-last-page, finishers run, and the response has `finished: true`.

### Required Hidden Fields

The custom Form template outputs these when AJAX is enabled:

```html
<input type="hidden" name="tx_form_formframework[formId-4][__persistenceIdentifier]" value="..." />
<input type="hidden" name="tx_form_formframework[formId-4][__state]" value="..." />
<input type="hidden" name="tx_form_formframework[formId-4][__currentPage]" value="..." />
```

The middleware sets `useAjax: true` on every AJAX request so re-rendered steps always include `__persistenceIdentifier`. Without it, subsequent step submissions fail with a 400 error.

## Validate-only requests

Used by [server validation](/guides/server-validation/) (`data-server-validation` on the form). The frontend sends the whole form, like a submit, with one extra header:

```http
POST /contact
X-Form-Ajax: 1
X-Form-Validate: email,username
```

`AjaxFormSubmitMiddleware` handles these requests in its own branch:

1. Binds `FormRuntime` exactly as for an AJAX submit and **validates the page the visitor is on** (the last displayed page from `__state`). `__currentPage` is set to the next page internally, because a request without a pressed button would otherwise count as "went back", and TYPO3 skips validation for that.
2. Does **not** advance the page, return or change `__state`, render, or run finishers. Nothing is saved and no mail is sent.
3. Strips errors on fields disabled by client variants, as for submits.
4. Returns only the requested fields:

```json
{
  "fields": { "email": ["This email address is already registered."], "username": [] },
  "form": []
}
```

Keys are the names the client sent: element identifiers or full names (`tx_form_formframework[contact][email]`). `[]` means valid. `form` holds errors that belong to no single field.

| Status | When |
|--------|------|
| `200` | Validation ran, even if fields have errors |
| `400` | Missing or malformed `X-Form-Validate` (empty, invalid names, more than 100 fields), missing form data, or a missing or tampered `__state` |
| `429` | Per-IP rate limit hit (with `Retry-After`) |
| `500` | Unexpected error; the body has no details |

The browser keeps its client-side result for any status other than `200`.

### Side effects it avoids

- **Honeypot:** `FormRuntime::bind()` writes a new honeypot field name into the visitor's session. The middleware restores the previous name afterwards, so the honeypot in the page the visitor sees keeps working on submit.
- **File uploads:** uploaded files are not mapped, because mapping an upload stores it. File fields always come back valid from these requests; their client rules (`FileSize`, `MimeType`) and the submit still check them.

### Rate limiting

Validate-only requests can be sent while the visitor types, so they are rate limited per IP: 120 per minute (sliding window) by default. Change the limit in `config/system/additional.php`:

```php
$GLOBALS['TYPO3_CONF_VARS']['SYS']['rateLimiter']['sitepackage-form-validate'] = [
    'limit' => 300,
    // or 'policy' => 'no_limit',
];
```

A validator that queries the database or an API (such as "email not already registered") can also tell an attacker whether a value exists. Keep such checks to data that is harmless to reveal, or check it on submit only.

### Server-only validators

`sitepackage:form.validationData` emits validators that have no FormLayer client validator with `"server": true`:

```json
[{"type":"EmailAddress"},{"type":"NotEmpty"},{"type":"UniqueEmail","server":true}]
```

The client skips those rules and leaves them to these requests and to the submit. A custom PHP validator that **does** have a TypeScript twin (registered with `registerValidator()`) implements `ClientMirroredValidatorInterface`, and is then emitted as a normal client rule:

```php
final class PostalCodeValidator extends AbstractValidator implements ClientMirroredValidatorInterface
{
    public static function getClientValidatorType(): string
    {
        return 'PostalCode';
    }
    // ...
}
```

### Turning it on for a form

Set `renderingOptions.serverValidation` in the form definition. The Form template renders it as `data-server-validation`. AJAX submission must be on for the content element (the "Use AJAX submission" setting).

```yaml
type: Form
identifier: registration
renderingOptions:
  serverValidation: 'client+server'
renderables:
  - type: Page
    identifier: page-1
    renderables:
      - type: Email
        identifier: email
        label: 'Email address'
        validators:
          - identifier: NotEmpty
          - identifier: EmailAddress
          - identifier: UniqueEmail   # PHP only, checked on blur
```

The sitepackage ships `UniqueEmail` (no `fe_users` record with that email) as an example, and `Resources/Private/FormDefinitions/server-validation-example.form.yaml` uses it.

## Fluid Templates

### Plugin Render Template

`Resources/Private/Frontend/Templates/Render.fluid.html` merges the FlexForm AJAX setting into the form configuration before rendering:

```html
<formvh:render overrideConfiguration="{sitepackage:form.mergeAjaxSetting(configuration: formConfiguration, useAjax: settings.useAjax)}" />
```

### Form Template Override

`Resources/Private/Frontend/Templates/Form.fluid.html` extends the default form wrapper:

- Adds `class="t3-form"` and `data-ajax="1"` when AJAX is enabled
- Outputs `__persistenceIdentifier` hidden field when `useAjax` is true
- Renders the current page partial and navigation

Prototype configuration in `Configuration/Form/FrontendOverrides/config.yaml` points template paths to the sitepackage.

## FlexForm Setting

`AddAjaxFlexFormFieldListener` adds a **"Use AJAX submission"** checkbox to the form content element plugin settings in the TYPO3 backend.

When enabled:

1. `MergeAjaxSettingViewHelper` sets `renderingOptions.useAjax = true` on the form definition
2. The Form template outputs AJAX attributes and hidden fields
3. The frontend `initTypo3Forms()` submit handler sends the `X-Form-Ajax` header

Forms without this checkbox use the standard full-page POST flow.

## Client Variants (Server-Side)

`ClientVariantsValidationListener` listens to `AfterCurrentPageIsResolvedEvent` and disables form elements whose `clientVariants` conditions are not met **before** TYPO3 validates the page.

`ClientVariantsResolver` decides which elements are disabled. The listener and the middleware (which strips errors on disabled fields) both use it, and it follows the frontend `ClientVariantsPlugin` rules:

- **Containers:** a failing `clientVariants` condition on a section or fieldset disables every element inside it.
- **Hidden means empty:** a disabled element counts as empty in other elements' conditions. Conditions are evaluated again until the set of disabled elements stops changing, so chains settle the same way on both sides. Circular conditions stop after as many rounds as there are conditions.

The `__clientVariantsDisabled` field sent by the browser lists the fields it hid. It is useful for logging differences, but the server evaluates the conditions itself.

## ViewHelpers

| ViewHelper | Purpose |
|------------|---------|
| `sitepackage:form.mergeAjaxSetting` | Merges FlexForm `useAjax` into form definition `renderingOptions` |
| `sitepackage:form.validationData` | Outputs `data-validate` JSON for form fields (`"server": true` for PHP-only validators) |
| `sitepackage:form.clientVariantsData` | Outputs `clientVariants` JSON for conditional fields |

## Error Handling

Common 400 responses:

| Error | Cause |
|-------|-------|
| `No form data received` | Missing `tx_form_formframework` in POST body |
| `Could not determine form identifier` | Malformed form arguments |
| `Missing persistence identifier` | `__persistenceIdentifier` hidden field missing (often after step transition without `useAjax`) |

On network failure or non-JSON responses, the frontend falls back to native form submission via `fallbackToNative()`.

## File Reference

| File | Role |
|------|------|
| `Classes/Middleware/AjaxFormSubmitMiddleware.php` | AJAX intercept + JSON response |
| `Configuration/RequestMiddlewares.php` | Middleware registration |
| `Classes/EventListener/AddAjaxFlexFormFieldListener.php` | FlexForm AJAX checkbox |
| `Classes/ViewHelpers/Form/MergeAjaxSettingViewHelper.php` | Merge `useAjax` into definition |
| `Classes/EventListener/ClientVariantsValidationListener.php` | Server-side client variant disabling |
| `Classes/Expression/ClientVariantsResolver.php` | Client variant rules shared by listener and middleware |
| `Classes/Middleware/ValidateOnlyFields.php` | `X-Form-Validate` parsing and error filtering |
| `Classes/Validation/UniqueEmailValidator.php` | Server-only example validator |
| `Resources/Private/Frontend/Templates/Form.fluid.html` | AJAX form wrapper template |
| `Resources/Private/Frontend/Templates/Render.fluid.html` | Plugin render entry point |
