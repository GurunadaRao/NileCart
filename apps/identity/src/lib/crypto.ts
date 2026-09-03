import * as argon2 from 'argon2';
import { createHash } from 'node:crypto';
import { config } from '../config.js';

export async function hashPassword(password: string): Promise<string> {
  const peppered = password + config.pepper;
  return argon2.hash(peppered, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  const peppered = password + config.pepper;
  try {
    return await argon2.verify(hash, peppered);
  } catch {
    return false;
  }
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}
