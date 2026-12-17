// No 0/O or 1/I/L, so a code read aloud or off a screen is not misheard.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const LENGTH = 6;

export const REGISTRATION_ID_PATTERN = /^[A-HJKMNP-Z2-9]{6}$/;

export function generateRegistrationId() {
	const bytes = crypto.getRandomValues(new Uint8Array(LENGTH));
	return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}
