import * as fc from "fast-check";
import { beforeEach, expect, test, vi } from "vitest";

vi.mock("next-auth/next", () => ({ getServerSession: vi.fn() }));
vi.mock("@/pages/api/auth/[...nextauth]", () => ({ authOptions: {} }));
import { getServerSession } from "next-auth/next";
import author from "@/pages/api/author";

beforeEach(() => {
  for (const level of ["info", "warn", "error"])
    vi.spyOn(console, level).mockImplementation(() => {});
  getServerSession.mockReset();
});

async function request(method) {
  const res = {
    headers: {},
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
    },
  };
  await author({ headers: {}, method, query: {} }, res);
  return res;
}

test("e8a4c15 GET reports the session capability with no-store and a request id", async () => {
  getServerSession.mockResolvedValueOnce({ user: { name: "editor" } });
  const authed = await request("GET");
  expect(authed.statusCode).toBe(200);
  expect(authed.body).toEqual({ authenticated: true, canPublish: true });
  expect(authed.headers["Cache-Control"]).toBe("no-store");
  expect(authed.headers["X-Request-Id"]).toMatch(/.+/);

  getServerSession.mockResolvedValueOnce(null);
  const anon = await request("GET");
  expect(anon.statusCode).toBe(200);
  expect(anon.body).toEqual({ authenticated: false, canPublish: false });
  expect(anon.headers["Cache-Control"]).toBe("no-store");
});

test("f2b9d40 every rejected method answers 405 with an Allow header before any session work", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("POST", "PUT", "DELETE", "PATCH", "HEAD"),
      async (method) => {
        const res = await request(method);
        expect(res.statusCode).toBe(405);
        expect(res.body).toEqual({
          error: "Method Not Allowed",
          details: null,
        });
        expect(res.headers.Allow).toBe("GET");
        expect(getServerSession).not.toHaveBeenCalled();
      },
    ),
  );
});

test("a5c7e91 a session lookup failure becomes a structured 500, not a crash", async () => {
  getServerSession.mockRejectedValueOnce(new Error("store offline"));
  const res = await request("GET");
  expect(res.statusCode).toBe(500);
  expect(res.body).toEqual({ error: "store offline", details: null });
});
