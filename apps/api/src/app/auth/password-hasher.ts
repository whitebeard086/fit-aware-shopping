import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

/**
 * Password-hashing contract. Swapping the algorithm (e.g. argon2 -> bcryptjs
 * fallback) is a one-file change: implement this interface and update the
 * provider binding in auth.module.ts (research Pitfall 6).
 */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
}

/** DI token for PasswordHasher (interfaces are erased at runtime). */
export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');

/** Argon2id implementation (OWASP-recommended KDF; salt built in). */
@Injectable()
export class Argon2PasswordHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    return argon2.hash(password);
  }

  async verify(hash: string, password: string): Promise<boolean> {
    return argon2.verify(hash, password);
  }
}