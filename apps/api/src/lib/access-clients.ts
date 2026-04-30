import { createHash, randomBytes } from "node:crypto";

const ACCESS_CLIENT_TOKEN_PREFIX = "gk_live_";

export const generateAccessClientToken = (): string =>
  `${ACCESS_CLIENT_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;

export const hashAccessClientToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

export const getAccessClientTokenPrefix = (token: string): string =>
  token.slice(0, 18);

export const parseBearerToken = (
  authorizationHeader: string | null | undefined,
): string | null => {
  if (!authorizationHeader) {
    return null;
  }

  const [scheme, token] = authorizationHeader.split(/\s+/, 2);

  if (scheme?.toLowerCase() !== "bearer" || !token) {
    return null;
  }

  return token;
};
