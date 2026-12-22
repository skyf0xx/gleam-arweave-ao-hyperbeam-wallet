package app.gleamwallet;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.view.MotionEvent;
import org.junit.Test;

public class OverlayGuardPluginTest {

    private static final int ANDROID_11 = 30;
    private static final int ANDROID_12 = 31;

    @Test
    public void blocksATapUnderAnotherWindow() {
        assertTrue(OverlayGuardPlugin.blocks(true, MotionEvent.FLAG_WINDOW_IS_OBSCURED, ANDROID_11));
        assertTrue(OverlayGuardPlugin.blocks(true, MotionEvent.FLAG_WINDOW_IS_OBSCURED, ANDROID_12));
    }

    @Test
    public void blocksATapBesideAnOverlayOnAndroid11() {
        assertTrue(OverlayGuardPlugin.blocks(true, MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED, ANDROID_11));
    }

    @Test
    public void letsATapBesideAWindowThroughOnceOverlaysAreHidden() {
        assertFalse(OverlayGuardPlugin.blocks(true, MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED, ANDROID_12));
    }

    @Test
    public void letsEveryTapThroughWhenTheSheetIsClosed() {
        assertFalse(OverlayGuardPlugin.blocks(false, MotionEvent.FLAG_WINDOW_IS_OBSCURED, ANDROID_11));
        assertFalse(OverlayGuardPlugin.blocks(false, MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED, ANDROID_11));
    }

    @Test
    public void letsAClearTapThrough() {
        assertFalse(OverlayGuardPlugin.blocks(true, 0, ANDROID_11));
    }
}
