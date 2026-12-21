import { afterEach, describe, expect, it, vi } from "vitest";
import type { Browser } from "wxt/browser";
import { createDownloadPort, eraseSavedDownloads, watchDownloadHistory, type DownloadPortOptions, type FileUrlSource } from "./downloads";

vi.mock("wxt/browser", () => ({ browser: {} }));

type Delta = Browser.downloads.DownloadDelta;
type Item = Partial<Browser.downloads.DownloadItem>;
type DownloadsApi = NonNullable<DownloadPortOptions["downloads"]>;
type PermissionsApi = NonNullable<DownloadPortOptions["permissions"]>;

const EXTENSION_ID = "gleam-extension-id";
const BLOB_URL = `blob:chrome-extension://${EXTENSION_ID}/7d1c5c1e-1b0a-4f43-9d8e-2f4f0c1d2e3f`;

afterEach(() => {
  vi.useRealTimers();
});

function fakeDownloadsApi(options: { initial?: Item; reject?: Error; history?: Item[] } = {}) {
  const listeners = new Set<(delta: Delta) => void>();
  let item: Item = options.initial ?? { id: 42, state: "in_progress" };
  const api = {
    download: vi.fn<(options: Browser.downloads.DownloadOptions) => Promise<number>>(async () => {
      if (options.reject) throw options.reject;
      return 42;
    }),
    search: vi.fn<(query: Browser.downloads.DownloadQuery) => Promise<Browser.downloads.DownloadItem[]>>(async (query) =>
      (options.history ? options.history.filter((entry) => query.id === undefined || entry.id === query.id) : [item]) as Browser.downloads.DownloadItem[],
    ),
    erase: vi.fn<(query: Browser.downloads.DownloadQuery) => Promise<number[]>>(async () => [42]),
    onChanged: {
      addListener: (listener: (delta: Delta) => void) => listeners.add(listener),
      removeListener: (listener: (delta: Delta) => void) => listeners.delete(listener),
    },
  };
  const settle = (next: Item, id = 42) => {
    item = { ...item, ...next };
    for (const listener of listeners) {
      listener({
        id,
        state: { current: next.state },
        ...(next.error ? { error: { current: next.error } } : {}),
      } as Delta);
    }
  };
  return { api: api as unknown as DownloadsApi & typeof api, settle, listeners };
}

function fakePermissionsApi(granted: boolean) {
  const listeners = new Set<(added: Browser.permissions.Permissions) => void>();
  const api = {
    contains: vi.fn(async () => granted),
    onAdded: {
      addListener: (listener: (added: Browser.permissions.Permissions) => void) => listeners.add(listener),
      removeListener: (listener: (added: Browser.permissions.Permissions) => void) => listeners.delete(listener),
    },
  };
  const grant = (permissions: Browser.permissions.Permissions["permissions"]) => {
    for (const listener of listeners) listener({ permissions });
  };
  return { api: api as unknown as PermissionsApi, grant, listeners };
}

function fakeFileUrls(options: { reject?: Error } = {}) {
  const served: Array<{ text: string; mimeType: string }> = [];
  const fileUrls = {
    create: vi.fn<FileUrlSource["create"]>(async (bytes, mimeType) => {
      if (options.reject) throw options.reject;
      served.push({ text: new TextDecoder().decode(bytes), mimeType });
      return BLOB_URL;
    }),
    revoke: vi.fn<FileUrlSource["revoke"]>(async () => {}),
  };
  return { fileUrls, served };
}

/** A port whose file URLs nobody inspects. */
const port = (options: DownloadPortOptions = {}) => createDownloadPort(fakeFileUrls().fileUrls, options);

const FILE = {
  filename: "jade-arweave-keyfile.json",
  mimeType: "application/json",
  bytes: new TextEncoder().encode('{"kty":"RSA","n":"abc"}'),
};

describe("createDownloadPort: saveFile", () => {
  it("downloads the file from a blob: URL, so the URL other extensions see holds no bytes", async () => {
    const { api, settle, listeners } = fakeDownloadsApi();
    const { fileUrls, served } = fakeFileUrls();
    const saving = createDownloadPort(fileUrls, { downloads: api }).saveFile(FILE);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    settle({ state: "complete", filename: "/home/me/Downloads/jade-arweave-keyfile (1).json" });

    await expect(saving).resolves.toEqual({ ok: true, filename: "jade-arweave-keyfile (1).json" });
    expect(served).toEqual([{ text: '{"kty":"RSA","n":"abc"}', mimeType: "application/json" }]);
    const { url, filename, saveAs } = api.download.mock.calls[0]![0];
    expect(url).toBe(BLOB_URL);
    expect(filename).toBe(FILE.filename);
    expect(saveAs).toBeUndefined();
  });

  it.each([
    ["completes", { state: "complete" }],
    ["is interrupted", { state: "interrupted", error: "FILE_NO_SPACE" }],
  ] as const)("revokes the blob: URL once the download %s", async (_, outcome) => {
    const { api, settle, listeners } = fakeDownloadsApi();
    const { fileUrls } = fakeFileUrls();
    const saving = createDownloadPort(fileUrls, { downloads: api }).saveFile(FILE);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    expect(fileUrls.revoke).not.toHaveBeenCalled();
    settle(outcome);
    await saving;
    expect(fileUrls.revoke).toHaveBeenCalledWith(BLOB_URL);
  });

  it("revokes the blob: URL when the download call rejects", async () => {
    const { api } = fakeDownloadsApi({ reject: new Error("Download canceled") });
    const { fileUrls } = fakeFileUrls();
    await createDownloadPort(fileUrls, { downloads: api }).saveFile(FILE);
    expect(fileUrls.revoke).toHaveBeenCalledWith(BLOB_URL);
  });

  it("fails without downloading when no blob: URL can be made", async () => {
    const { api } = fakeDownloadsApi();
    const { fileUrls } = fakeFileUrls({ reject: new Error("Gleam's keyring didn't answer.") });
    await expect(createDownloadPort(fileUrls, { downloads: api }).saveFile(FILE)).resolves.toEqual({ ok: false, reason: "failed" });
    expect(api.download).not.toHaveBeenCalled();
  });

  it("erases the history entry", async () => {
    const { api, settle, listeners } = fakeDownloadsApi();
    const saving = port({ downloads: api }).saveFile(FILE);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    settle({ state: "complete" });
    await saving;
    expect(api.erase).toHaveBeenCalledWith({ id: 42 });
  });

  it("resolves a download that finished before the listener was attached", async () => {
    const { api, listeners } = fakeDownloadsApi({ initial: { id: 42, state: "complete", filename: "/d/x.json" } });
    await expect(port({ downloads: api }).saveFile(FILE)).resolves.toEqual({ ok: true, filename: "x.json" });
    expect(listeners.size).toBe(0);
  });

  it("reports a cancelled save dialog as cancelled", async () => {
    const { api, settle, listeners } = fakeDownloadsApi();
    const saving = port({ downloads: api }).saveFile(FILE);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    settle({ state: "interrupted", error: "USER_CANCELED" });
    await expect(saving).resolves.toEqual({ ok: false, reason: "cancelled" });
    expect(api.erase).toHaveBeenCalledWith({ id: 42 });
  });

  it("reports a cancel that rejects the download call as cancelled", async () => {
    const { api } = fakeDownloadsApi({ reject: new Error("Download canceled") });
    await expect(port({ downloads: api }).saveFile(FILE)).resolves.toEqual({ ok: false, reason: "cancelled" });
  });

  it("reports any other interruption as failed", async () => {
    const { api, settle, listeners } = fakeDownloadsApi();
    const saving = port({ downloads: api }).saveFile(FILE);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    settle({ state: "interrupted", error: "FILE_NO_SPACE" });
    await expect(saving).resolves.toEqual({ ok: false, reason: "failed" });
  });

  it("reports a rejected download call as failed", async () => {
    const { api } = fakeDownloadsApi({ reject: new Error("Invalid filename") });
    await expect(port({ downloads: api }).saveFile(FILE)).resolves.toEqual({ ok: false, reason: "failed" });
  });

  it("gives up on a download that never settles, and still erases and revokes it", async () => {
    const { api, listeners } = fakeDownloadsApi();
    const { fileUrls } = fakeFileUrls();
    const saving = createDownloadPort(fileUrls, { downloads: api, settleTimeoutMs: 20 }).saveFile(FILE);
    await expect(saving).resolves.toEqual({ ok: false, reason: "failed" });
    expect(listeners.size).toBe(0);
    expect(api.erase).toHaveBeenCalledWith({ id: 42 });
    expect(fileUrls.revoke).toHaveBeenCalledWith(BLOB_URL);
  });
});

describe("createDownloadPort: ensureAllowed", () => {
  it("is allowed at once when the permission is already granted", async () => {
    const { api } = fakePermissionsApi(true);
    await expect(port({ permissions: api }).ensureAllowed()).resolves.toBe(true);
  });

  it("waits for the grant the popup asked for", async () => {
    const { api, grant, listeners } = fakePermissionsApi(false);
    const allowed = port({ permissions: api }).ensureAllowed();
    await vi.waitFor(() => expect(api.contains).toHaveBeenCalled());
    grant(["tabs"]);
    grant(["downloads"]);
    await expect(allowed).resolves.toBe(true);
    expect(listeners.size).toBe(0);
  });

  it("gives up when no grant arrives", async () => {
    const { api, listeners } = fakePermissionsApi(false);
    await expect(port({ permissions: api, permissionWaitMs: 20 }).ensureAllowed()).resolves.toBe(false);
    expect(listeners.size).toBe(0);
  });
});

describe("createDownloadPort: isAllowed and abort", () => {
  it("reports the current grant without waiting", async () => {
    await expect(port({ permissions: fakePermissionsApi(false).api }).isAllowed()).resolves.toBe(false);
    await expect(port({ permissions: fakePermissionsApi(true).api }).isAllowed()).resolves.toBe(true);
  });

  it("stops waiting for the grant when aborted", async () => {
    const { api, listeners } = fakePermissionsApi(false);
    const controller = new AbortController();
    const allowed = port({ permissions: api }).ensureAllowed(controller.signal);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    controller.abort();
    await expect(allowed).resolves.toBe(false);
    expect(listeners.size).toBe(0);
  });
});

describe("download history cleanup", () => {
  const history: Item[] = [
    { id: 1, url: BLOB_URL, byExtensionId: EXTENSION_ID, state: "complete" },
    { id: 2, url: BLOB_URL, byExtensionId: EXTENSION_ID, state: "interrupted" },
    { id: 3, url: BLOB_URL, byExtensionId: EXTENSION_ID, state: "in_progress" },
    { id: 4, url: BLOB_URL, byExtensionId: "another-extension", state: "complete" },
    { id: 5, url: "https://example.com/report.json", byExtensionId: EXTENSION_ID, state: "complete" },
    { id: 6, url: BLOB_URL, state: "complete" },
  ];

  it("erases only this extension's settled blob: downloads", async () => {
    const { api } = fakeDownloadsApi({ history });
    await eraseSavedDownloads(api, EXTENSION_ID);
    expect(api.erase.mock.calls.map(([query]) => query)).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("erases a keyfile's data: row an earlier release left behind", async () => {
    const { api } = fakeDownloadsApi({
      history: [{ id: 7, url: "data:application/json;base64,eyJrdHkiOiJSU0EifQ==", byExtensionId: EXTENSION_ID, state: "complete" }],
    });
    await eraseSavedDownloads(api, EXTENSION_ID);
    const query = api.search.mock.calls[0]![0];
    expect(new RegExp(query.urlRegex!).test("data:application/json;base64,eyJrdHkiOiJSU0EifQ==")).toBe(true);
    expect(api.erase).toHaveBeenCalledWith({ id: 7 });
  });

  it("sweeps on start and erases a keyfile download that settles later", async () => {
    const { api, settle, listeners } = fakeDownloadsApi({ history });
    const { api: permissions } = fakePermissionsApi(true);
    watchDownloadHistory(EXTENSION_ID, { downloads: api, permissions });
    expect(listeners.size).toBe(1);
    await vi.waitFor(() => expect(api.erase).toHaveBeenCalledTimes(2));

    api.erase.mockClear();
    settle({ state: "complete" }, 1);
    settle({ state: "complete" }, 4);
    await vi.waitFor(() => expect(api.erase).toHaveBeenCalledTimes(1));
    expect(api.erase).toHaveBeenCalledWith({ id: 1 });
  });

  it("starts once the downloads permission is granted later", async () => {
    const { api: permissions, grant } = fakePermissionsApi(false);
    const downloads = fakeDownloadsApi({ history });
    // `browser.downloads` only exists once the permission is granted.
    const source: { api?: DownloadsApi } = {};
    watchDownloadHistory(EXTENSION_ID, {
      get downloads() {
        return source.api;
      },
      permissions,
    });
    expect(downloads.listeners.size).toBe(0);

    source.api = downloads.api;
    grant(["downloads"]);
    grant(["downloads"]);
    expect(downloads.listeners.size).toBe(1);
  });
});
