import { registerPlugin } from "@capacitor/core";
import type {
  CapacitorBarcodeScannerOptions,
  CapacitorBarcodeScannerScanResult,
} from "@capacitor/barcode-scanner";
import type { QrScannerPort } from "@gleam/app/src/app-platform/types.ts";
import { QrScanError } from "@gleam/app/src/app-platform/qr-scanner.ts";
import { pluginErrorCode } from "./plugin-error";
import { errorMessage } from "@gleam/core";

// The package's entry imports html5-qrcode on load. A wallet bundle should not carry that. This registers the native plugin directly. The native scanner asks for the camera itself.
interface BarcodeScannerPlugin {
  scanBarcode(options: CapacitorBarcodeScannerOptions): Promise<CapacitorBarcodeScannerScanResult>;
}

const QR_CODE = 0;

// The plugin rejects with `OS-PLUG-BARC-<code>`. Code 0006 means the scanner closed. Code 0007 means camera access is denied.
const CANCELLED = "OS-PLUG-BARC-0006";
const CAMERA_DENIED = "OS-PLUG-BARC-0007";

export function createQrScanner(): QrScannerPort {
  const BarcodeScanner = registerPlugin<BarcodeScannerPlugin>("CapacitorBarcodeScanner");
  return {
    scan: async () => {
      try {
        const result = await BarcodeScanner.scanBarcode({
          hint: QR_CODE,
          scanInstructions: " ",
          scanButton: false,
          scanText: " ",
          cameraDirection: 1,
          scanOrientation: 3,
        });
        return result.ScanResult;
      } catch (error) {
        const code = pluginErrorCode(error);
        if (code === CANCELLED) return null;
        if (code === CAMERA_DENIED) {
          throw new QrScanError("permission-denied", "Camera access is off for Gleam.");
        }
        throw new QrScanError("failed", errorMessage(error));
      }
    },
  };
}
