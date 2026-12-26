# @familia/crypto

Crypto helpers — chosen, vetted algorithms with one well-known interface.

- Passwords: argon2id with conservative parameters.
- Hashing for tamper-evidence: SHA-256.
- Tokens: 32-byte URL-safe random.
- Single stored values: AES-256-GCM (`encryptField`, `decryptField` in `src/field.ts`).

## Field encryption

For values that must not be readable in a copy of the database, such as the secrets of authenticator apps. It uses Node's own crypto and keys from a setting. There is no key management service.

- `FIELD_KEYS` holds the keys: `keyId:base64key`, comma-separated, 32 bytes each. The first encrypts, and every listed key decrypts. The API checks it at startup with `assertFieldKeys()`.
- To change keys, add the new one last and restart every API pod, then move it first and restart again. Until all pods have it, one that does not could not decrypt what another encrypted. Keep the old ones after it. Never remove a key while a stored value still starts with `v1.<its id>.`: that value would be lost.
- The `context` says which column and owner a value belongs to, such as `TotpCredential.secretEnc:<userId>`. It is required, and a value copied to another place does not decrypt.

## Resilience contract

- Pure helpers. No external deps beyond Node's `crypto` and `argon2`.
- Argon2 is CPU-bound; the API runs password verification on a worker thread pool to avoid blocking the event loop.
