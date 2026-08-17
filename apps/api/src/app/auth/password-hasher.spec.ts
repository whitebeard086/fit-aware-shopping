import { describe, expect, it } from 'vitest';
import { Argon2PasswordHasher } from './password-hasher';

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher();
  const password = 'correct-horse-battery-staple';

  it('hash produces an argon2id hash that differs from the plaintext', async () => {
    const hash = await hasher.hash(password);
    expect(hash).not.toBe(password);
    expect(hash).toMatch(/^\$argon2id\$/);
  });

  it('verify round-trips true for the correct password', async () => {
    const hash = await hasher.hash(password);
    await expect(hasher.verify(hash, password)).resolves.toBe(true);
  });

  it('verify returns false for a wrong password', async () => {
    const hash = await hasher.hash(password);
    await expect(hasher.verify(hash, 'wrong-password-1')).resolves.toBe(false);
  });

  it('two hashes of the same password differ (per-hash salt)', async () => {
    const [a, b] = await Promise.all([hasher.hash(password), hasher.hash(password)]);
    expect(a).not.toBe(b);
  });

  it('verify rejects a malformed hash', async () => {
    await expect(hasher.verify('not-a-hash', password)).rejects.toThrow();
  });
});