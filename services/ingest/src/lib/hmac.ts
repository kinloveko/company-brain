import { createHmac, timingSafeEqual } from "crypto";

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
