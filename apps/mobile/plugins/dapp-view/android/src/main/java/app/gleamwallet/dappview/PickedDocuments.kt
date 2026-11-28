package app.gleamwallet.dappview

/**
 * Which file picker results a page may read. WebView reads each result as
 * Gleam, so a picker that answers with a file: URI or one of Gleam's own
 * content providers would hand the page Gleam's private files. Only content
 * URIs from other apps' providers pass.
 */
internal object PickedDocuments {
    fun allowed(scheme: String?, authority: String?, ownPackage: String, ownAuthorities: Set<String>): Boolean {
        if (!scheme.equals("content", ignoreCase = true) || authority.isNullOrEmpty()) return false
        // A user id prefix ("10@authority") reaches the same provider.
        val provider = authority.substringAfterLast('@').lowercase()
        val pkg = ownPackage.lowercase()
        return provider != pkg && !provider.startsWith("$pkg.") && ownAuthorities.none { it.lowercase() == provider }
    }
}
