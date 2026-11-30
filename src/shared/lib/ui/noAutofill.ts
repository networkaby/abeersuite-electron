/**
 * Keeping Chrome and password managers out of boxes that are not a sign-in.
 *
 * A `type="password"` box makes Chrome treat its form as a sign-in: it fills
 * the saved login into it (and the email into the box before), and it
 * IGNORES `autoComplete="off"` on the password box itself. Staff then press
 * Save and the shop's login password is stored as an API key or token.
 * `"new-password"` is the value Chrome respects; the `data-*` tags ask
 * 1Password and LastPass to stay out too.
 *
 * Not for real sign-in / change-password boxes — there the password manager
 * should help (`current-password` / `new-password` without these tags).
 */

/** Spread on a box that takes a secret: API key, token, app secret, outside PIN. */
export const SECRET_INPUT = { type: "password", autoComplete: "new-password", "data-1p-ignore": true, "data-lpignore": "true" } as const;

/** Spread on the plain boxes around a secret (name, model…), so Chrome puts no email there. */
export const NO_AUTOFILL = { autoComplete: "off", "data-1p-ignore": true, "data-lpignore": "true" } as const;
