import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { getJwtSecret } from "./env.js";
import type { RoleName } from "../../../shared/types/index.js";

const KEY_LEN = 64;
const SCRYPT_PARAMS: ScryptOptions = { N: 16384, r: 8, p: 1 };

function scryptAsync(
  password: string,
  salt: string,
  keylen: number,
  options: ScryptOptions
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = await scryptAsync(password, salt, KEY_LEN, SCRYPT_PARAMS);
  return `scrypt$${SCRYPT_PARAMS.N}$${SCRYPT_PARAMS.r}$${SCRYPT_PARAMS.p}$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!salt || !expectedHex || !Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) {
    return false;
  }
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const derived = await scryptAsync(password, salt, expectedBuf.length, {
    N,
    r,
    p,
  });

  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(derived, expectedBuf);
}

export interface JwtPayload {
  sub: string;
  email: string;
  roleId: string;
  roleName: RoleName;
  iat?: number;
  exp?: number;
}

export const SESSION_COOKIE_NAME = "oims_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export async function signAuthToken(payload: JwtPayload): Promise<string> {
  return new SignJWT({
    email: payload.email,
    roleId: payload.roleId,
    roleName: payload.roleName,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getJwtSecret());
}

export async function verifyAuthToken(token: string): Promise<JwtPayload> {
  const { payload } = await jwtVerify(token, getJwtSecret(), {
    algorithms: ["HS256"],
  });

  if (!payload.sub || !payload.email || !payload.roleId || !payload.roleName) {
    throw new Error("Malformed token payload");
  }

  return {
    sub: payload.sub,
    email: String(payload.email),
    roleId: String(payload.roleId),
    roleName: String(payload.roleName) as RoleName,
    iat: payload.iat,
    exp: payload.exp,
  };
}
