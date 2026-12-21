import React from "react";
import ReactDOM from "react-dom/client";
import App from "@gleam/app/src/App.tsx";
import { PlatformProvider } from "@gleam/app/src/app-platform/context.tsx";
import type { AppPlatform } from "@gleam/app/src/app-platform/types.ts";
import { createMobileAppPlatform } from "./app-platform";
import "@gleam/app/src/app.css";

const root = ReactDOM.createRoot(document.getElementById("root")!);
let generation = 0;

function render(platform: AppPlatform) {
  root.render(
    <React.StrictMode>
      <PlatformProvider platform={platform}>
        <App key={generation} layout="phone" />
      </PlatformProvider>
    </React.StrictMode>,
  );
}

const platform: AppPlatform = await createMobileAppPlatform({
  onInviteGateChanged: () => {
    generation += 1;
    // Runs only after a worker reply. By then `platform` is set.
    render(platform);
  },
});
render(platform);
