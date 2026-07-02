import { createHmac, timingSafeEqual } from "crypto";

/**
 * Verifies a GitHub webhook HMAC-SHA256 signature in constant time.
 *
 * The length guard before `timingSafeEqual` is required: the crypto API throws
 * on mismatched buffer lengths, so an attacker-controlled short header could
 * otherwise turn signature verification into a thrown exception rather than a
 * clean `false`. Fail closed, compare in constant time.
 */
export function verifyGithubSignature(
  secret: string,
  rawBody: Buffer,
  sigHeader: string,
): boolean {
  const digest = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(digest);
  const b = Buffer.from(sigHeader);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
