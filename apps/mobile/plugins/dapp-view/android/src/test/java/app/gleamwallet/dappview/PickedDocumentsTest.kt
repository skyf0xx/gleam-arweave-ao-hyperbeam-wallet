package app.gleamwallet.dappview

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PickedDocumentsTest {
    private val pkg = "app.gleamwallet"
    private val own = setOf("app.gleamwallet.fileprovider", "androidx-startup.gleam")

    private fun allowed(scheme: String?, authority: String?) = PickedDocuments.allowed(scheme, authority, pkg, own)

    @Test
    fun acceptsAnotherAppsDocument() {
        assertTrue(allowed("content", "com.android.externalstorage.documents"))
        assertTrue(allowed("content", "com.google.android.apps.docs.storage"))
    }

    @Test
    fun refusesFileUris() {
        assertFalse(allowed("file", null))
        assertFalse(allowed("file", ""))
    }

    @Test
    fun refusesGleamsOwnProviders() {
        assertFalse(allowed("content", "app.gleamwallet.fileprovider"))
        assertFalse(allowed("content", "androidx-startup.gleam"))
        assertFalse(allowed("content", "app.gleamwallet.anything"))
        assertFalse(allowed("CONTENT", "App.GleamWallet.FileProvider"))
    }

    @Test
    fun refusesGleamsOwnProvidersBehindAUserId() {
        assertFalse(allowed("content", "0@app.gleamwallet.fileprovider"))
        assertFalse(allowed("content", "10@androidx-startup.gleam"))
    }

    @Test
    fun refusesOtherSchemes() {
        assertFalse(allowed("https", "example.com"))
        assertFalse(allowed(null, "com.android.externalstorage.documents"))
    }
}
