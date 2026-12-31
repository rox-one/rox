/**
 * Branded type for RoxId strings.
 * Format: `macro|email@domain.com`. What follows the bar may instead be a
 * placeholder that says nothing about the person: see `addressInId`.
 */
declare const RoxIdBrand: unique symbol;
export type RoxId = string & { readonly [RoxIdBrand]: never };

/**
 * Type guard to check if a string is a valid RoxId.
 */
export function isRoxId(str: string): str is RoxId {
  return (
    (str.startsWith('macro|') && str.slice(6).includes('@')) ||
    (str.startsWith('rox|') && str.slice(4).includes('@'))
  );
}

/**
 * Attempts to parse a string as a RoxId.
 * Returns the RoxId if valid, undefined otherwise.
 */
export function tryRoxId(str: string): RoxId | undefined {
  return isRoxId(str) ? str : undefined;
}

/**
 * Extracts the email from a RoxId.
 */
export function roxIdToEmail(id: RoxId): string {
  return id.startsWith('rox|') ? id.slice(4) : id.slice(6);
}

/** Ends the placeholder of an account id that holds no address. */
const ADDRESSLESS_ID = /@people\.rox\.internal$/i;

/** Whether an address is the placeholder of an account id that holds none. */
export function isAddresslessId(address: string): boolean {
  return ADDRESSLESS_ID.test(address.trim());
}

/**
 * The address a user id was made from, or nothing for an id that holds none.
 * It is what a person signs in with, so it is never shown to anyone else.
 */
export function addressInId(id: string): string | undefined {
  const address = id.replace(/^(?:macro|rox)\|/i, '');
  return isAddresslessId(address) ? undefined : address;
}

/**
 * Creates a RoxId from an email address.
 * Returns undefined if the email is invalid.
 */
export function emailToRoxId(email: string): RoxId | undefined {
  if (!email.includes('@')) {
    return undefined;
  }
  return `macro|${email}` as RoxId;
}
