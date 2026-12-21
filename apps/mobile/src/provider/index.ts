import { createNativeBridgeTransport, installProvider } from "@gleam/provider";
import { version } from "../../package.json";

installProvider({ transport: createNativeBridgeTransport(), walletVersion: version, arweaveWalletName: "ArConnect" });
