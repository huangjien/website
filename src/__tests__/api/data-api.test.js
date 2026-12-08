import { TextEncoder } from "node:util";
import { Writable } from "node:stream";
import { ReadableStream } from "node:stream/web";
import backlogHandler from "../../pages/api/data-api/backlog";
import projectsHandler from "../../pages/api/data-api/projects";
import filesHandler from "../../pages/api/data-api/projects/[id]/files";
import assetsHandler from "../../pages/api/data-api/assets";
import fileHandler from "../../pages/api/data-api/file";
import tokensHandler from "../../pages/api/data-api/tokens";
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

const handlers = {
  backlog: backlogHandler,
  projects: projectsHandler,
  files: filesHandler,
  assets: assetsHandler,
  file: fileHandler,
  tokens: tokensHandler,
};

async function call(handler, { method = "GET", query = {}, body } = {}) {
  const { req, res } = createMocks({ method, query, body });
  await handler(req, res);
  return res;
}

describe("/api/data-api/* auth guard", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    dataApiFetch.mockReset();
    getServerSession.mockReset();
    process.env = { ...originalEnv };
    process.env.DATA_API_TOKEN = "read-token";
    process.env.DATA_API_ADMIN_KEY = "admin-key";
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it.each(Object.entries(handlers))(
    "%s returns 401 when unauthenticated",
    async (_name, handler) => {
      getServerSession.mockResolvedValueOnce(null);

      const res = await call(handler);

      expect(res._getStatusCode()).toBe(401);
      expect(JSON.parse(res._getData()).error).toBe("Unauthorized");
      expect(dataApiFetch).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["backlog", "GET"],
    ["projects", "GET"],
    ["files", "GET"],
    ["assets", "GET"],
    ["tokens", "GET"],
  ])("%s rejects non-allowed methods", async (name) => {
    const res = await call(handlers[name], { method: "PUT" });

    expect(res._getStatusCode()).toBe(405);
    expect(dataApiFetch).not.toHaveBeenCalled();
  });

  it("backlog proxies 500 when env token missing", async () => {
    getServerSession.mockResolvedValue({ user: {} });
    delete process.env.DATA_API_TOKEN;
    dataApiFetch.mockRejectedValue(
      Object.assign(new Error("Data API is not configured"), {
        name: "ApiError",
        status: 500,
      }),
    );

    const res = await call(handlers.backlog);

    expect(res._getStatusCode()).toBe(500);
  });
});

describe("/api/data-api/backlog", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    dataApiFetch.mockReset();
    getServerSession.mockReset();
    process.env = { ...originalEnv };
    process.env.DATA_API_TOKEN = "read-token";
    getServerSession.mockResolvedValue({ user: {} });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("returns parsed ideas with null parseError", async () => {
    dataApiFetch.mockResolvedValueOnce(
      "schema: backlog/1\nideas:\n  - id: a\n    status: idea\n    source: manual\n    links:\n      yt-en: https://example.com/a\n",
    );

    const res = await call(handlers.backlog);

    expect(dataApiFetch).toHaveBeenCalledWith("/backlog", { parse: "text" });
    expect(res._getStatusCode()).toBe(200);
    expect(res.getHeader("Cache-Control")).toBe("no-store");
    const data = JSON.parse(res._getData());
    expect(data.schema).toBe("backlog/1");
    expect(data.ideas).toEqual([
      {
        id: "a",
        status: "idea",
        anchors: [],
        links: [{ label: "yt-en", url: "https://example.com/a" }],
        source: "manual",
      },
    ]);
    expect(data.parseError).toBeNull();
  });

  it("returns parseError envelope for malformed yaml", async () => {
    dataApiFetch.mockResolvedValueOnce("::: garbage");

    const res = await call(handlers.backlog);

    expect(res._getStatusCode()).toBe(200);
    const data = JSON.parse(res._getData());
    expect(data.parseError).toContain("no ideas list");
    expect(data.ideas).toEqual([]);
  });
});

describe.each([
  ["projects", "/projects", (query) => call(handlers.projects, { query })],
  ["assets", "/assets", (query) => call(handlers.assets, { query })],
])("/api/data-api/%s", (_name, path, invoke) => {
  const originalEnv = process.env;

  beforeEach(() => {
    dataApiFetch.mockReset();
    getServerSession.mockReset();
    process.env = { ...originalEnv };
    process.env.DATA_API_TOKEN = "read-token";
    getServerSession.mockResolvedValue({ user: {} });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("proxies list JSON as-is", async () => {
    dataApiFetch.mockResolvedValueOnce({ items: [{ id: "p1" }], next: "c1" });

    const res = await invoke({ limit: "10", after: "c0" });

    expect(dataApiFetch).toHaveBeenCalledWith(path, {
      params: { limit: 10, after: "c0" },
    });
    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData())).toEqual({
      items: [{ id: "p1" }],
      next: "c1",
    });
  });
});

describe("/api/data-api/projects/[id]/files", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    dataApiFetch.mockReset();
    getServerSession.mockReset();
    process.env = { ...originalEnv };
    process.env.DATA_API_TOKEN = "read-token";
    getServerSession.mockResolvedValue({ user: {} });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("lists files for a valid project id", async () => {
    dataApiFetch.mockResolvedValueOnce({ items: [], next: null });

    const res = await call(handlers.files, { query: { id: "my-project" } });

    expect(dataApiFetch).toHaveBeenCalledWith("/projects/my-project/files", {
      params: {},
    });
    expect(res._getStatusCode()).toBe(200);
  });

  it.each(["", ".hidden", "a/b", "a\\b", "a\tb", {}])(
    "rejects invalid id %j with 400",
    async (id) => {
      const res = await call(handlers.files, { query: { id } });

      expect(res._getStatusCode()).toBe(400);
      expect(JSON.parse(res._getData()).error).toBe("Invalid project id");
      expect(dataApiFetch).not.toHaveBeenCalled();
    },
  );
});

describe("/api/data-api/tokens", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    dataApiFetch.mockReset();
    getServerSession.mockReset();
    process.env = { ...originalEnv };
    process.env.DATA_API_TOKEN = "read-token";
    process.env.DATA_API_ADMIN_KEY = "admin-key";
    getServerSession.mockResolvedValue({ user: {} });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("GET lists tokens with admin key", async () => {
    dataApiFetch.mockResolvedValueOnce({ items: [{ id: "a".repeat(32) }] });

    const res = await call(handlers.tokens);

    expect(dataApiFetch).toHaveBeenCalledWith("/admin/tokens/api", {
      admin: true,
    });
    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).items).toHaveLength(1);
  });

  it("POST proxies valid token request as 201", async () => {
    dataApiFetch.mockResolvedValueOnce({ token: "id.secret" });

    const res = await call(handlers.tokens, {
      method: "POST",
      body: { name: "website", scope: "read", days: 30 },
    });

    expect(dataApiFetch).toHaveBeenCalledWith("/admin/tokens/api", {
      method: "POST",
      body: { name: "website", scope: "read", days: 30 },
      admin: true,
    });
    expect(res._getStatusCode()).toBe(201);
    expect(JSON.parse(res._getData())).toEqual({ token: "id.secret" });
  });

  it.each([
    { name: "", scope: "read", days: 30 },
    { name: "x".repeat(81), scope: "read", days: 30 },
    { name: "ok!", scope: "read", days: 30 },
    { name: "ok", scope: "admin", days: 30 },
    { name: "ok", scope: "read", days: 0 },
    { name: "ok", scope: "read", days: 366 },
    { name: "ok", scope: "read", days: 1.5 },
    null,
  ])("POST rejects invalid body %j with 400", async (body) => {
    const res = await call(handlers.tokens, { method: "POST", body });

    expect(res._getStatusCode()).toBe(400);
    expect(JSON.parse(res._getData()).error).toBe("Invalid token request");
    expect(dataApiFetch).not.toHaveBeenCalled();
  });

  it("DELETE revokes a valid 32-hex id", async () => {
    const id = "a".repeat(32);

    const res = await call(handlers.tokens, {
      method: "DELETE",
      query: { id },
    });

    expect(dataApiFetch).toHaveBeenCalledWith(`/admin/tokens/api/${id}`, {
      method: "DELETE",
      admin: true,
    });
    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData())).toEqual({ revoked: id });
  });

  it.each(["short", "Z".repeat(32), "g".repeat(32)])(
    "DELETE rejects invalid id %s with 400",
    async (id) => {
      const res = await call(handlers.tokens, {
        method: "DELETE",
        query: { id },
      });

      expect(res._getStatusCode()).toBe(400);
      expect(dataApiFetch).not.toHaveBeenCalled();
    },
  );
});

describe("/api/data-api/file", () => {
  const upstreamResponse = (text, contentType = "text/plain") => ({
    headers: {
      get: (name) =>
        name.toLowerCase() === "content-type" ? contentType : null,
    },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(text));
        controller.close();
      },
    }),
  });

  // The route streams via `pipeline`, which needs a real Writable
  // destination; node-mocks-http's response is not one.
  const streamCall = async ({ method = "GET", query = {} } = {}) => {
    const { req } = createMocks({ method, query });
    const chunks = [];
    const res = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk);
        callback();
      },
    });
    res.setHeader = jest.fn();
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    await fileHandler(req, res);
    return { res, body: Buffer.concat(chunks).toString("utf8") };
  };

  beforeEach(() => {
    dataApiFetch.mockReset();
    getServerSession.mockReset();
    getServerSession.mockResolvedValue({ user: {} });
  });

  it("rejects invalid file paths with 400", async () => {
    for (const path of ["", "../secret", undefined]) {
      const res = await call(fileHandler, { query: { path } });
      expect(res._getStatusCode()).toBe(400);
    }
    expect(dataApiFetch).not.toHaveBeenCalled();
  });

  it("streams the upstream body and content type", async () => {
    dataApiFetch.mockResolvedValue(upstreamResponse("file-bytes"));

    const { res, body } = await streamCall({ query: { path: "docs/a.md" } });

    expect(res.statusCode).toBe(200);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "text/plain");
    expect(body).toBe("file-bytes");
    expect(dataApiFetch).toHaveBeenCalledWith("assets/docs/a.md", {
      method: "GET",
      parse: "raw",
    });
  });

  it("proxies project files by project id", async () => {
    dataApiFetch.mockResolvedValue(upstreamResponse("# hello"));

    const { body } = await streamCall({
      query: { path: "a/b.md", project: "my-project" },
    });

    expect(body).toBe("# hello");
    expect(dataApiFetch).toHaveBeenCalledWith(
      "projects/my-project/files/a/b.md",
      { method: "GET", parse: "raw" },
    );
  });

  it("ends HEAD requests without a body", async () => {
    dataApiFetch.mockResolvedValue(upstreamResponse("ignored"));

    const { res, body } = await streamCall({
      method: "HEAD",
      query: { path: "a.png" },
    });

    expect(res.statusCode).toBe(200);
    expect(body).toBe("");
  });
});
