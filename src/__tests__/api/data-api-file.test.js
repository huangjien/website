import fileHandler from "../../pages/api/data-api/file";
import { createMocks } from "node-mocks-http";
import { dataApiFetch } from "../../lib/dataApiClient";
import { getServerSession } from "next-auth/next";

jest.mock("next-auth/next", () => ({
  getServerSession: jest.fn(),
}));

jest.mock("../../pages/api/auth/[...nextauth]", () => ({
  authOptions: {},
}));

jest.mock("../../lib/dataApiClient", () => ({
  dataApiFetch: jest.fn(),
}));

async function call({ method = "GET", query = {} } = {}) {
  const { req, res } = createMocks({ method, query });
  await fileHandler(req, res);
  return res;
}

const rawResponse = (type) => ({
  ok: true,
  status: 200,
  headers: new Map([
    ["Content-Type", type],
    ["Content-Length", "11"],
  ]),
  arrayBuffer: () =>
    Promise.resolve(Uint8Array.from(Buffer.from("hello file")).buffer),
});

describe("/api/data-api/file", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    dataApiFetch.mockReset();
    getServerSession.mockReset();
    process.env = { ...originalEnv };
    process.env.DATA_API_TOKEN = "read-token";
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("streams an asset file with its upstream content type", async () => {
    getServerSession.mockResolvedValue({ user: { email: "a@b.c" } });
    dataApiFetch.mockResolvedValueOnce(rawResponse("image/png"));

    const res = await call({ query: { path: "brand/icon.png" } });

    expect(res.statusCode).toBe(200);
    expect(res.getHeader("Content-Type")).toBe("image/png");
    expect(res.getHeader("Content-Length")).toBe("11");
    expect(Buffer.from(res._getData()).toString()).toBe("hello file");
    expect(dataApiFetch).toHaveBeenCalledWith(
      "assets/brand/icon.png",
      expect.objectContaining({ parse: "raw", method: "GET" }),
    );
  });

  it("targets the project namespace with ?project=", async () => {
    getServerSession.mockResolvedValue({ user: { email: "a@b.c" } });
    dataApiFetch.mockResolvedValueOnce(rawResponse("text/markdown"));

    await call({ query: { path: "notes/a b.md", project: "the-last-leaf" } });

    expect(dataApiFetch).toHaveBeenCalledWith(
      "projects/the-last-leaf/files/notes/a%20b.md",
      expect.anything(),
    );
  });

  it("rejects invalid paths", async () => {
    getServerSession.mockResolvedValue({ user: { email: "a@b.c" } });

    for (const path of ["", "../etc/passwd", ".hidden", "a/.hidden", "a\\b"]) {
      const res = await call({ query: { path } });
      expect(res.statusCode).toBe(400);
    }
    expect(dataApiFetch).not.toHaveBeenCalled();
  });

  it("rejects an invalid project id", async () => {
    getServerSession.mockResolvedValue({ user: { email: "a@b.c" } });

    const res = await call({ query: { path: "a.png", project: "../x" } });

    expect(res.statusCode).toBe(400);
  });

  it("returns 401 when unauthenticated", async () => {
    getServerSession.mockResolvedValue(null);

    const res = await call({ query: { path: "a.png" } });

    expect(res.statusCode).toBe(401);
    expect(dataApiFetch).not.toHaveBeenCalled();
  });

  it("answers HEAD without a body", async () => {
    getServerSession.mockResolvedValue({ user: { email: "a@b.c" } });
    dataApiFetch.mockResolvedValueOnce(rawResponse("image/png"));

    const res = await call({ method: "HEAD", query: { path: "a.png" } });

    expect(res.statusCode).toBe(200);
    expect(res.getHeader("Content-Type")).toBe("image/png");
    expect(res._getBuffer().length).toBe(0);
  });
});
