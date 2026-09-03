import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { hashPassword, verifyPassword, sha256Hex } from '../../lib/crypto.js';

describe('crypto', () => {
  it('should hash and verify password (argon2id)', async () => {
    const pwd = 'Test1234!';
    const hash = await hashPassword(pwd);
    expect(hash).toContain('$argon2id$');
    expect(await verifyPassword(hash, pwd)).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
  });

  it('should produce deterministic sha256', () => {
    const a = sha256Hex('hello');
    const b = sha256Hex('hello');
    expect(a).toBe(b);
    expect(a).toMatch(/^[a-f0-9]{64}$/);
  });
});
