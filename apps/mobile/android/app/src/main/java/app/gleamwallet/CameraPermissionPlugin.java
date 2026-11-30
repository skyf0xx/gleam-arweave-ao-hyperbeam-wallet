package app.gleamwallet;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

/**
 * The camera permission for Airgap mode's scanner, which reads QR frames
 * through the WebView. Capacitor's base class answers `checkPermissions`
 * and `requestPermissions` for the alias below, and reports a permission
 * the user turned down for good as denied. `openSettings` is the way back
 * from there: Android shows no prompt again.
 */
@CapacitorPlugin(name = "CameraPermission", permissions = { @Permission(strings = { Manifest.permission.CAMERA }, alias = "camera") })
public class CameraPermissionPlugin extends Plugin {

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().startActivity(intent);
        call.resolve();
    }
}
