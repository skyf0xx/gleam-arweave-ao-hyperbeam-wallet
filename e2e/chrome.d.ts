/**
 * The few `chrome.*` calls the e2e tests make inside extension pages and
 * the service worker (`page.evaluate`, `worker.evaluate`). The repo has no
 * `@types/chrome`; WXT's browser types belong to the extension package.
 */
declare namespace chrome {
  namespace runtime {
    function sendMessage(message: unknown, reply: (response: { res?: unknown; err?: { message: string } } | undefined) => void): void;
    function getContexts(filter: { contextTypes: string[] }): Promise<unknown[]>;
  }
  namespace downloads {
    interface DownloadItem {
      id: number;
      url: string;
      finalUrl: string;
      byExtensionId?: string;
    }
    function search(query: { id?: number }): Promise<DownloadItem[]>;
    function download(options: { url: string; filename?: string }): Promise<number>;
    const onCreated: { addListener(listener: (item: DownloadItem) => void): void };
  }
  namespace storage {
    const local: {
      get(key?: string): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      clear(): Promise<void>;
    };
    const session: Pick<typeof local, "get">;
  }
}
