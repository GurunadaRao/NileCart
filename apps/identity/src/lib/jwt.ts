import { SignJWT, jwtVerify, importPKCS8, importSPKI, generateKeyPair, exportSPKI, exportPKCS8, type JWTPayload } from 'jose';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { config, parseTtlToSeconds } from '../config.js';
import { randomUUID } from 'node:crypto';

export interface JwtKeys {
  privateKey: CryptoKey | any;
  publicKey: CryptoKey | any;
  kid: string;
  privatePem: string;
  publicPem: string;
}

let cachedKeys: JwtKeys | null = null;

export async function getKeys(): Promise<JwtKeys> {
  if (cachedKeys) return cachedKeys;

  if (config.privateKeyPem && config.publicKeyPem) {
    const privateKey = await importPKCS8(config.privateKeyPem, 'RS256');
    const publicKey = await importSPKI(config.publicKeyPem, 'RS256');
    cachedKeys = {
      privateKey,
      publicKey,
      kid: 'prod-1',
      privatePem: config.privateKeyPem,
      publicPem: config.publicKeyPem,
    };
    return cachedKeys;
  }

  // Dev: generate ephemeral pair
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
  const privatePem = await exportPKCS8(privateKey as any);
  const publicPem = await exportSPKI(publicKey as any);
  cachedKeys = {
    privateKey,
    publicKey,
    kid: 'dev-' + randomUUID().slice(0, 8),
    privatePem: typeof privatePem === 'string' ? privatePem : String(privatePem),
    publicPem: typeof publicPem === 'string' ? publicPem : String(publicPem),
  };
  console.log(`[jwt] Generated ephemeral RS256 keys kid=${cachedKeys.kid}`);
  return cachedKeys;
}

export async function signAccessToken(payload: { sub: string; email: string; role: string; token_version: number; jti?: string }) {
  const { privateKey, kid } = await getKeys();
  const jti = payload.jti || randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const expSeconds = parseTtlToSeconds(config.accessTtl);

  const jwt = await new SignJWT({
    email: payload.email,
    role: payload.role,
    token_version: payload.token_version,
  })
    .setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' })
    .setSubject(payload.sub)
    .setIssuer(config.jwtIss)
    .setAudience(config.jwtAud)
    .setJti(jti)
    .setIssuedAt(now)
    .setExpirationTime(now + expSeconds)
    .sign(privateKey);

  return { token: jwt, jti, exp: now + expSeconds };
}

export async function verifyAccessToken(token: string) {
  const { publicKey } = await getKeys();
  const { payload, protectedHeader } = await jwtVerify(token, publicKey, {
    issuer: config.jwtIss,
    audience: config.jwtAud,
  });
  if (protectedHeader.alg !== 'RS256') throw new Error('Invalid alg');
  return payload as JWTPayload & { sub: string; email: string; role: string; token_version: number; jti: string };
}

export async function getJwks() {
  const { publicKey, kid } = await getKeys();
  // jose does not directly export JWK from CryptoKey easily; derive from SPKI
  const { publicPem } = await getKeys();
  // Use Node to export JWK
  const keyObject = createPublicKey(publicPem);
  const jwk = keyObject.export({ format: 'jwk' }) as any;
  return {
    keys: [
      {
        kty: jwk.kty,
        n: jwk.n,
        e: jwk.e,
        alg: 'RS256',
        use: 'sig',
        kid,
      },
    ],
  };
}
