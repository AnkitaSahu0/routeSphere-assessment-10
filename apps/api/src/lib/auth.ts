import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import type { Role } from "@prisma/client";
import { fail } from "./errors.js";

function secret(name: string, developmentFallback: string) {
  const value = process.env[name] ?? (process.env.NODE_ENV === "production" ? undefined : developmentFallback);
  if (!value || value.length < 32) throw new Error(`${name} must contain at least 32 characters.`);
  return value;
}
const ACCESS = secret("JWT_ACCESS_SECRET", "local-only-access-secret-do-not-deploy");
const REFRESH = secret("JWT_REFRESH_SECRET", "local-only-refresh-secret-do-not-deploy");

export type TokenUser = {
  sub: string;
  tenantId: string;
  role: Role;
  email: string;
};

export function signAccess(user: TokenUser) {
  return jwt.sign(user, ACCESS, { expiresIn: (process.env.JWT_ACCESS_TTL ?? "15m") as jwt.SignOptions["expiresIn"] });
}

export function signRefresh(user: TokenUser) {
  return jwt.sign({ ...user, typ: "refresh" }, REFRESH, {
    expiresIn: (process.env.JWT_REFRESH_TTL ?? "7d") as jwt.SignOptions["expiresIn"],
  });
}

export function verifyAccess(token: string): TokenUser {
  try {
    return jwt.verify(token, ACCESS) as TokenUser;
  } catch {
    fail(401, "invalid_token", "Session expired. Sign in again.");
  }
}

export function verifyRefresh(token: string): TokenUser {
  try {
    return jwt.verify(token, REFRESH) as TokenUser;
  } catch {
    fail(401, "invalid_refresh", "Refresh token is no longer valid.");
  }
}

export async function hashPassword(plain: string) {
  return bcrypt.hash(plain, 11);
}

export async function checkPassword(plain: string, hash: string) {
  return bcrypt.compare(plain, hash);
}
