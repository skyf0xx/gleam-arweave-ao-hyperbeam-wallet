import { describe, expect, it, vi } from "vitest";
import { createFileUrls } from "./file-urls";

function fakeUrlApi() {
  const blobs = new Map<string, Blob>();
  const api = {
    createObjectURL: vi.fn((blob: Blob) => {
      const url = `blob:chrome-extension://gleam-id/${blobs.size + 1}`;
      blobs.set(url, blob);
      return url;
    }),
    revokeObjectURL: vi.fn((url: string) => void blobs.delete(url)),
  };
  return { api, blobs };
}

describe("keyring/file-urls", () => {
  it("serves the bytes from a blob: URL with the given type", async () => {
    const { api, blobs } = fakeUrlApi();
    const url = createFileUrls(api).create(new TextEncoder().encode('{"kty":"RSA"}'), "application/json");

    const blob = blobs.get(url)!;
    expect(blob.type).toBe("application/json");
    expect(await blob.text()).toBe('{"kty":"RSA"}');
  });

  it("keeps serving the file after the caller wipes its bytes", async () => {
    const { api, blobs } = fakeUrlApi();
    const bytes = new TextEncoder().encode("key");
    const url = createFileUrls(api).create(bytes, "application/json");
    bytes.fill(0);

    expect(await blobs.get(url)!.text()).toBe("key");
  });

  it("revokes a URL it created, once", () => {
    const { api } = fakeUrlApi();
    const files = createFileUrls(api);
    const url = files.create(new Uint8Array([1]), "application/json");

    files.revoke(url);
    files.revoke(url);

    expect(api.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(api.revokeObjectURL).toHaveBeenCalledWith(url);
  });

  it("ignores a URL it didn't create", () => {
    const { api } = fakeUrlApi();
    createFileUrls(api).revoke("blob:chrome-extension://gleam-id/elsewhere");
    expect(api.revokeObjectURL).not.toHaveBeenCalled();
  });
});
