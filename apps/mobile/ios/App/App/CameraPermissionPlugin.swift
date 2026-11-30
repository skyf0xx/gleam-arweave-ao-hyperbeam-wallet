import AVFoundation
import Capacitor
import UIKit

/**
 * The camera permission for Airgap mode's scanner, which reads QR frames
 * through the web view. Once the user turns it down, iOS shows no prompt
 * again, so `openSettings` is the way back.
 */
@objc(CameraPermissionPlugin)
public class CameraPermissionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CameraPermissionPlugin"
    public let jsName = "CameraPermission"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
    ]

    @objc override public func checkPermissions(_ call: CAPPluginCall) {
        call.resolve(["camera": Self.state()])
    }

    @objc override public func requestPermissions(_ call: CAPPluginCall) {
        AVCaptureDevice.requestAccess(for: .video) { _ in
            call.resolve(["camera": Self.state()])
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("The settings page has no URL.")
                return
            }
            UIApplication.shared.open(url) { _ in call.resolve() }
        }
    }

    private static func state() -> String {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: return "granted"
        case .notDetermined: return "prompt"
        default: return "denied"
        }
    }
}
