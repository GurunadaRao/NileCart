import { randomUUID, randomBytes } from 'node:crypto';
import { hashPassword, verifyPassword, sha256Hex } from '../../lib/crypto.js';
import { findUserByEmail, findUserById, createUser, incrementTokenVersion, createRefreshToken, findRefreshByHash, revokeRefreshFamily, revokeRefreshByHash } from '../../lib/db.js';
import { signAccessToken, verifyAccessToken } from '../../lib/jwt.js';
import { redisSetEx, redisGet, redisDel } from '../../lib/redis.js';
import { config, parseTtlToSeconds } from '../../config.js';

export async function register(email: string, password: string, role: string = 'customer') {
  const existing = await findUserByEmail(email);
  if (existing) throw Object.assign(new Error('Email already exists'), { statusCode: 409 });
  const hash = await hashPassword(password);
  const id = randomUUID();
  const user = await createUser({ id, email, password_hash: hash, role });
  // TODO: outbox → Kafka user.registered
  return { id: user.id, email: user.email, role: user.role };
}

export async function login(email: string, password: string) {
  const user = await findUserByEmail(email);
  if (!user) throw Object.assign(new Error('Invalid credentials'), { statusCode: 401 });
  const ok = await verifyPassword(user.password_hash, password);
  if (!ok) throw Object.assign(new Error('Invalid credentials'), { statusCode: 401 });

  const { token, jti, exp } = await signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    token_version: user.token_version,
  });

  const rawRefresh = randomBytes(64).toString('hex');
  const hash = sha256Hex(rawRefresh);
  const familyId = randomUUID();
  const refreshExp = new Date(Date.now() + parseTtlToSeconds(config.refreshTtl) * 1000);
  await createRefreshToken({ id: randomUUID(), user_id: user.id, token_hash: hash, family_id: familyId, expires_at: refreshExp });

  // store jti session for quick revocation check (optional)
  await redisSetEx(`sess:${jti}`, Math.floor((exp * 1000 - Date.now()) / 1000), user.id);

  return {
    accessToken: token,
    refreshToken: rawRefresh,
    refreshFamilyId: familyId,
    jti,
    exp,
    user: { id: user.id, email: user.email, role: user.role },
  };
}

export async function refresh(rawRefresh: string) {
  if (!rawRefresh) throw Object.assign(new Error('Missing refresh token'), { statusCode: 401 });
  const hash = sha256Hex(rawRefresh);
  const row: any = await findRefreshByHash(hash);
  if (!row) throw Object.assign(new Error('Invalid refresh token'), { statusCode: 401 });
  if (row.revoked) {
    // reuse detection → revoke family
    await revokeRefreshFamily(row.family_id);
    throw Object.assign(new Error('Refresh token reuse detected - family revoked'), { statusCode: 403 });
  }
  if (new Date(row.expires_at) < new Date()) {
    throw Object.assign(new Error('Refresh token expired'), { statusCode: 401 });
  }
  const user = await findUserById(row.user_id);
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 401 });

  // rotate: revoke old, issue new
  await revokeRefreshByHash(hash);

  const { token, jti, exp } = await signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    token_version: user.token_version,
  });

  const newRaw = randomBytes(64).toString('hex');
  const newHash = sha256Hex(newRaw);
  const refreshExp = new Date(Date.now() + parseTtlToSeconds(config.refreshTtl) * 1000);
  // keep same family for reuse detection lineage
  await createRefreshToken({ id: randomUUID(), user_id: user.id, token_hash: newHash, family_id: row.family_id, expires_at: refreshExp });
  await redisSetEx(`sess:${jti}`, Math.floor((exp * 1000 - Date.now()) / 1000), user.id);

  return { accessToken: token, refreshToken: newRaw, jti, exp, user: { id: user.id, email: user.email, role: user.role } };
}

export async function logout(jti: string, exp: number, rawRefresh?: string) {
  if (jti && exp) {
    const ttl = Math.max(1, exp - Math.floor(Date.now() / 1000));
    await redisSetEx(`blacklist:${jti}`, ttl, '1');
    await redisDel(`sess:${jti}`);
  }
  if (rawRefresh) {
    const hash = sha256Hex(rawRefresh);
    const row: any = await findRefreshByHash(hash);
    if (row) {
      await revokeRefreshFamily(row.family_id);
    }
  }
  // increment token_version optional for strong logout-all? Not on single logout
}

export async function verify(token: string) {
  const payload: any = await verifyAccessToken(token);
  // blacklist check
  const bl = await redisGet(`blacklist:${payload.jti}`);
  if (bl) throw Object.assign(new Error('Token revoked'), { statusCode: 401 });
  const user = await findUserById(payload.sub);
  if (!user) throw Object.assign(new Error('User not found'), { statusCode: 401 });
  if (user.token_version !== payload.token_version) {
    throw Object.assign(new Error('Token version mismatch - password changed'), { statusCode: 401 });
  }
  return { user, payload };
}

export async function changePassword(userId: string) {
  await incrementTokenVersion(userId);
}
