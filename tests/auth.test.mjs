import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

vi.mock("next-auth", () => ({ default: () => vi.fn() }));

test("f9ad8ec 84fdab5 01ad57f adc4ab3 4e775a0 provider availability and secret handling follow the environment at startup", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const credential = fc.constantFrom(undefined, "", "configured");
  const whitespace = fc.stringMatching(/^[ \t]{0,8}$/);
  await fc.assert(
    fc.asyncProperty(
      credential,
      credential,
      fc.option(fc.uuid()),
      whitespace,
      fc.boolean(),
      fc.option(fc.domain()),
      async (id, key, secret, padding, production, host) => {
        vi.resetModules();
        vi.stubEnv(
          "NEXTAUTH_URL",
          host ? padding + "https://" + host + padding : padding || undefined,
        );
        vi.stubEnv("NODE_ENV", production ? "production" : "development");
        vi.stubEnv("GOOGLE_CLIENT_ID", id);
        vi.stubEnv("GOOGLE_CLIENT_SECRET", key);
        vi.stubEnv(
          "NEXTAUTH_SECRET",
          secret ? padding + secret + padding : padding || undefined,
        );
        const { authOptions, default: handler } =
          await import("@/pages/api/auth/[...nextauth]");
        expect(authOptions.providers.map((p) => p.id)).toEqual(
          id && key ? ["github", "google"] : ["github"],
        );
        expect(authOptions.url).toBe(host ? "https://" + host : undefined);
        if (secret) expect(authOptions.secret).toBe(secret);
        if (production && !secret) {
          const res = {
            setHeader: vi.fn(),
            status: vi.fn().mockReturnThis(),
            json: vi.fn(),
          };
          await handler({}, res);
          expect(res.status).toHaveBeenCalledWith(500);
          expect(res.json).toHaveBeenCalledWith(
            expect.objectContaining({ error: "ConfigurationError" }),
          );
        } else expect(vi.isMockFunction(handler)).toBe(true);
      },
    ),
  );
});

test("3218919 GitHub profile images survive JWT refresh and reach the session", async () => {
  vi.stubEnv("NODE_ENV", "test");
  vi.resetModules();
  const {
    authOptions: { callbacks },
  } = await import("@/pages/api/auth/[...nextauth]");
  await fc.assert(
    fc.asyncProperty(fc.webUrl(), fc.emailAddress(), async (image, email) => {
      const token = await callbacks.jwt({
        token: { email },
        account: { provider: "github" },
        user: { image },
      });
      const refreshed = await callbacks.jwt({ token });
      const session = await callbacks.session({
        session: { user: { email } },
        token: refreshed,
      });
      expect(session.user).toEqual({ email, avatar_url: image });
    }),
  );
});

test("4c65833 authentication fixtures are isolated across environment changes", async () => {
  await fc.assert(
    fc.asyncProperty(fc.uuid(), fc.uuid(), async (clientId, secret) => {
      vi.stubEnv("NODE_ENV", "test");
      vi.stubEnv("GOOGLE_CLIENT_ID", clientId);
      vi.stubEnv("GOOGLE_CLIENT_SECRET", secret);
      vi.resetModules();
      const configured = await import("@/pages/api/auth/[...nextauth]");
      vi.stubEnv("GOOGLE_CLIENT_SECRET", undefined);
      vi.resetModules();
      const missing = await import("@/pages/api/auth/[...nextauth]");
      expect(missing.authOptions.providers.some((p) => p.id === "google")).toBe(
        false,
      );
      expect(
        configured.authOptions.providers.find((p) => p.id === "google").options,
      ).toMatchObject({ clientId, clientSecret: secret });
    }),
    { numRuns: 20 },
  );
});
