import { describe, expect, it } from "vitest";
import { EVIDENCE_LINK_TTL_SEC, signLinkToken, verifyLinkToken, type LinkPurpose } from "@/lib/signed-token";

const J = "cmxoj8mgl0005y1edby9xg4wy";

describe("token firmado de evidencia", () => {
  it("acepta un token válido para su jornada y propósito", () => {
    const { token, expiresAt } = signLinkToken("evidence", J, EVIDENCE_LINK_TTL_SEC);
    expect(verifyLinkToken("evidence", J, token)).toBe(true);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
    expect(token).toMatch(/^[0-9a-z]+\.[A-Za-z0-9_-]{43}$/); // seguro para URL
  });

  it("rechaza el token en otra jornada", () => {
    const { token } = signLinkToken("evidence", J, 3600);
    expect(verifyLinkToken("evidence", "otrajornada000000000000", token)).toBe(false);
  });

  it("rechaza el token para otro propósito", () => {
    const { token } = signLinkToken("evidence", J, 3600);
    expect(verifyLinkToken("receipt" as LinkPurpose, J, token)).toBe(false);
  });

  it("rechaza firma alterada y expiración alterada", () => {
    const { token } = signLinkToken("evidence", J, 3600);
    const [exp, sig] = token.split(".") as [string, string];
    const flipped = sig.slice(0, -1) + (sig.endsWith("A") ? "B" : "A");
    expect(verifyLinkToken("evidence", J, `${exp}.${flipped}`)).toBe(false);
    const longer = (parseInt(exp, 36) + 86_400 * 365).toString(36);
    expect(verifyLinkToken("evidence", J, `${longer}.${sig}`)).toBe(false);
  });

  it("rechaza token vencido", () => {
    const now = Date.now();
    const { token } = signLinkToken("evidence", J, 60, now);
    expect(verifyLinkToken("evidence", J, token, now + 30_000)).toBe(true);
    expect(verifyLinkToken("evidence", J, token, now + 61_000)).toBe(false);
  });

  it("rechaza entradas malformadas sin lanzar", () => {
    for (const bad of [null, undefined, "", "abc", "x.y", "a".repeat(200), "zz.!!!!", `1.${"a".repeat(43)}`]) {
      expect(verifyLinkToken("evidence", J, bad)).toBe(false);
    }
    const { token } = signLinkToken("evidence", J, 3600);
    expect(verifyLinkToken("evidence", "a|b", token)).toBe(false);
  });
});
