import { fileURLToPath } from 'node:url';
import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import { DEFAULT_HYPERBEAM_PEER_URLS } from '../../packages/core/src/models/network';
import { FALLBACK_GATEWAY_URLS } from '../../packages/core/src/arweave/first-run-gateway';
import { FALLBACK_GATEWAYS as GRAPHQL_FALLBACK_GATEWAYS } from '../../packages/core/src/arweave/graphql';
import { isolateKeyring, recordBundleModules } from './build-plugins';
import { extensionPagesCsp } from './src/csp';
import { DEV_SITE_HOSTS, SITE_ORIGIN } from './src/site-pages';

// Dev builds carry the store's public key. An unpacked copy then gets the store id. The store rejects an upload that has a `key`.
const STORE_PUBLIC_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtDZnKbW6qjEJnZtf+Os2Vw2RDocHxgB+B7YYdVskVjjGfrKi9Aso6TgmXr3KCwZI8A5lLuBmR92FvIu/CGBP3yjYhskjNPesDubM7kPwFS+ycQZKxiKIe6X5eE4jVmx5K+ol/Q/17NwQiwd54hwRYfeOGC8hUKj39BvBCJttW7bjUISy3vvm1rgbfwUJgPvXByLfURhQSzxVTlVy7iiqBEt7vRSJB4Q0jSGpEMwxYHiP3R5vY7a9D38QSX5IZHlsCP1lFNW3u3Vz7KPIbuBOBy60phPJeIxJFuU92u5GlLKPddJuRRRxoaQ4imrErrdurpxKakMN8OMM/LvWf6AGiwIDAQAB';

// Stops unimport from adding `wxt/*` imports to workspace packages, which can't resolve `wxt`. WXT's type omits `exclude`. That is why this is a variable.
const AUTO_IMPORT_OPTIONS = {
  imports: [],
  exclude: [/node_modules/, /\.git/, /[\\/]packages[\\/]/],
};

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  imports: AUTO_IMPORT_OPTIONS,
  manifest: ({ command, mode }) => ({
    name: 'Gleam',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    ...(mode === 'development' ? { key: STORE_PUBLIC_KEY } : {}),
    // runtime.getContexts needs Chrome 116.
    minimum_chrome_version: '116',
    // 'tabs' lets the worker resolve tab origins without a per-origin host permission.
    permissions: ['storage', 'sidePanel', 'tabs', 'alarms', 'offscreen', 'idle', 'identity'],
    // Optional: a new required permission disables the extension on update until the user approves it again.
    optional_permissions: ['downloads'],
    // Origins the worker fetches without CORS need a fixed host permission. Other HyperBEAM peers are requested at runtime.
    host_permissions: [
      ...new Set([
        'https://arweave.net/*',
        'https://up.arweave.net/*',
        ...DEFAULT_HYPERBEAM_PEER_URLS.map((url) => `${url}/*`),
        ...FALLBACK_GATEWAY_URLS.map((url) => `${url}/*`),
        ...GRAPHQL_FALLBACK_GATEWAYS.map((url) => `${url}/*`),
      ]),
    ],
    optional_host_permissions: ['https://*/*'],
    externally_connectable: {
      matches: [
        `${SITE_ORIGIN}/*`,
        ...(mode === 'development' ? DEV_SITE_HOSTS.map((host) => `http://${host}/*`) : []),
      ],
    },
    // `injectScript` loads provider.js from here. `use_dynamic_url` keeps pages from probing for its id.
    web_accessible_resources: [
      {
        resources: ['provider.js'],
        matches: ['http://*/*', 'https://*/*'],
        use_dynamic_url: true,
      },
    ],
    content_security_policy: {
      extension_pages: extensionPagesCsp(command),
    },
  }),
  vite: () => ({
    plugins: [
      tailwindcss(),
      // Keystone's UR libraries need the `stream` and `events` polyfills when they load.
      nodePolyfills({ include: ['stream', 'events'] }),
      isolateKeyring(),
      recordBundleModules(),
    ],
    resolve: {
      alias: [{ find: /^function-bind$/, replacement: fileURLToPath(new URL('./src/shims/function-bind.cjs', import.meta.url)) }],
    },
    build: {
      // Skips modulepreload. Chrome warns about it for chunks in these short-lived extension pages.
      modulePreload: false,
    },
  }),
});
