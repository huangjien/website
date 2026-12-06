import { Writable } from "node:stream";
import { ReadableStream } from "node:stream/web";
import { TextEncoder } from "node:util";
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
  const { req, res: mockRes } = createMocks({ method, query });
  // The route streams via `pipeline`, which needs a real Writable
  // destination; node-mocks-http's response is not one. Stream into the
  // mock and return it for assertions.
  const res = new Writable({
    write(chunk, _encoding, callback) {
      mockRes.write(chunk);
      callback();
    },
    final(callback) {
      mockRes.end();
      callback();
    },
  });
  res.setHeader = (...args) => mockRes.setHeader(...args);
  res.getHeader = (...args) => mockRes.getHeader(...args);
  res.status = (code) => {
    mockRes.statusCode = code;
    return res;
  };
  res.json = (...args) => mockRes.json(...args);
  await fileHandler(req, res);
  return mockRes;
}

const rawResponse = (type) => ({
  ok: true,
  status: 200,
  headers: new Map([
    ["Content-Type", type],
    ["Content-Length", "11"],
  ]),
  body: new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("hello file"));
      controller.close();
    },
  }),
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
    expect(Buffer.concat(res._getChunks()).toString()).toBe("hello file");
    expect(dataApiFetch).toHaveBeenCalledWith(
      "assets/brand/icon.png",
      expect.objectContaining({ parse: "raw", method: "GET" }),
    );
  });

  it("rejects an empty upstream body with 502", async () => {
    getServerSession.mockResolvedValue({ user: { email: "a@b.c" } });
    dataApiFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Map(),
      body: null,
    });

    const res = await call({ query: { path: "brand/icon.png" } });

    expect(res.statusCode).toBe(502);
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
    expect(res._getChunks().length).toBe(0);
  });
});
