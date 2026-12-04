package com.example

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.JavascriptInterface
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.IOException

class MainActivity : Activity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var backCallback: OnBackInvokedCallback? = null
    private val activityScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val credentialManager by lazy { CredentialManager.create(this) }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        rootContainer = FrameLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#104832"))
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            rootContainer.setOnApplyWindowInsetsListener { view, insets ->
                val sysBars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime())
                view.setPadding(sysBars.left, sysBars.top, sysBars.right, sysBars.bottom)
                insets
            }
        }
        applySystemBarTheme(false)

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = false
                allowContentAccess = true
                useWideViewPort = true
                loadWithOverviewMode = true
                cacheMode = WebSettings.LOAD_NO_CACHE
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            }
            clearCache(true)

            ServiceWorkerController.getInstance().setServiceWorkerClient(
                object : ServiceWorkerClient() {
                    override fun shouldInterceptRequest(
                        request: WebResourceRequest
                    ): WebResourceResponse? {
                        val uri = request.url
                        if (uri.host != ASSET_HOST) return null
                        return serveBundledAsset(uri.path)
                    }
                }
            )

            addJavascriptInterface(AndroidAuthBridge(), "AndroidAuthBridge")

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    val uri = request.url
                    if (uri.host != ASSET_HOST) return null
                    return serveBundledAsset(uri.path)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    return false
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(
                    webView: WebView,
                    filePathCallback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams
                ): Boolean {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    this@MainActivity.filePathCallback = filePathCallback

                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    return try {
                        @Suppress("DEPRECATION")
                        startActivityForResult(intent, FILE_CHOOSER_REQUEST_CODE)
                        true
                    } catch (_: Exception) {
                        this@MainActivity.filePathCallback = null
                        false
                    }
                }
            }
        }

        rootContainer.addView(webView)
        setContentView(rootContainer)

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            webView.loadUrl("https://$ASSET_HOST/index.html")
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val callback = OnBackInvokedCallback {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
            backCallback = callback
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                callback
            )
        }
    }

    inner class AndroidAuthBridge {
        @JavascriptInterface
        fun requestGoogleSignIn(serverClientId: String) {
            activityScope.launch {
                val currentUrl = webView.url ?: ""
                if (!currentUrl.startsWith("https://$ASSET_HOST/")) {
                    resolveAndroidSignIn(null, "Google sign-in is only allowed from app origin.", false)
                    return@launch
                }
                if (serverClientId.isBlank()) {
                    resolveAndroidSignIn(null, "Missing OAuth client ID configuration.", false)
                    return@launch
                }

                try {
                    val googleIdOption = GetGoogleIdOption.Builder()
                        .setFilterByAuthorizedAccounts(false)
                        .setServerClientId(serverClientId.trim())
                        .setAutoSelectEnabled(false)
                        .build()

                    val request = GetCredentialRequest.Builder()
                        .addCredentialOption(googleIdOption)
                        .build()

                    val result = credentialManager.getCredential(
                        context = this@MainActivity,
                        request = request
                    )

                    val credential = result.credential
                    if (credential is CustomCredential &&
                        credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                    ) {
                        val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
                        resolveAndroidSignIn(googleCredential.idToken, null, false)
                    } else {
                        resolveAndroidSignIn(null, "Unexpected credential type returned by Google.", false)
                    }
                } catch (_: GetCredentialCancellationException) {
                    resolveAndroidSignIn(null, null, true)
                } catch (_: NoCredentialException) {
                    resolveAndroidSignIn(
                        null,
                        "No Google account available on this device, or this APK signing SHA-1 is not yet registered for package com.example in Firebase Console.",
                        false
                    )
                } catch (_: GoogleIdTokenParsingException) {
                    resolveAndroidSignIn(null, "Invalid Google ID token response.", false)
                } catch (e: GetCredentialException) {
                    resolveAndroidSignIn(
                        null,
                        e.errorMessage?.toString() ?: e.message ?: "Google sign-in failed.",
                        false
                    )
                } catch (e: Exception) {
                    resolveAndroidSignIn(null, e.message ?: "Google sign-in failed.", false)
                }
            }
        }

        @JavascriptInterface
        fun clearGoogleSignIn() {
            activityScope.launch {
                try {
                    credentialManager.clearCredentialState(ClearCredentialStateRequest())
                } catch (_: Exception) {
                    // Best-effort clear on sign-out
                }
            }
        }

        @JavascriptInterface
        fun setSystemBarTheme(isDark: Boolean) {
            activityScope.launch {
                applySystemBarTheme(isDark)
            }
        }
    }

    private fun applySystemBarTheme(isDark: Boolean) {
        val barColor = Color.parseColor(if (isDark) "#103C2D" else "#104832")
        if (::rootContainer.isInitialized) {
            rootContainer.setBackgroundColor(barColor)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.insetsController?.setSystemBarsAppearance(
                0,
                WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
                    WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
            )
        }
    }

    private fun resolveAndroidSignIn(idToken: String?, error: String?, cancelled: Boolean) {
        val tokenJs = idToken?.let { JSONObject.quote(it) } ?: "null"
        val errorJs = error?.let { JSONObject.quote(it) } ?: "null"
        val js = "window.__resolveAndroidGoogleSignIn && window.__resolveAndroidGoogleSignIn($tokenJs, $errorJs, $cancelled);"
        webView.evaluateJavascript(js, null)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == FILE_CHOOSER_REQUEST_CODE) {
            val uris = if (resultCode == RESULT_OK && data?.data != null) {
                arrayOf(data.data!!)
            } else {
                null
            }
            filePathCallback?.onReceiveValue(uris)
            filePathCallback = null
        }
    }

    @SuppressLint("GestureBackNavigation")
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            @Suppress("DEPRECATION")
            super.onBackPressed()
        }
    }

    override fun onDestroy() {
        activityScope.cancel()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backCallback?.let { onBackInvokedDispatcher.unregisterOnBackInvokedCallback(it) }
        }
        webView.destroy()
        super.onDestroy()
    }

    private fun serveBundledAsset(rawPath: String?): WebResourceResponse {
        val cleaned = (rawPath ?: "").trimStart('/')
        val target = if (cleaned.isEmpty()) "index.html" else cleaned

        val stream = try {
            assets.open(target)
        } catch (_: IOException) {
            if (!target.contains('.')) {
                assets.open("index.html")
            } else {
                return WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    404,
                    "Not Found",
                    emptyMap(),
                    null
                )
            }
        }

        val mimeType = mimeTypeFor(if (!target.contains('.')) "index.html" else target)
        val encoding = if (isTextMime(mimeType)) "UTF-8" else null
        return WebResourceResponse(
            mimeType,
            encoding,
            200,
            "OK",
            mapOf("Cache-Control" to "no-store"),
            stream
        )
    }

    private fun mimeTypeFor(path: String): String {
        return when (path.substringAfterLast('.', "").lowercase()) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "application/javascript"
            "css" -> "text/css"
            "json", "webmanifest" -> "application/json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "ico" -> "image/x-icon"
            "ttf" -> "font/ttf"
            "woff" -> "font/woff"
            "woff2" -> "font/woff2"
            else -> "application/octet-stream"
        }
    }

    private fun isTextMime(mimeType: String): Boolean {
        return mimeType.startsWith("text/") ||
            mimeType == "application/javascript" ||
            mimeType == "application/json" ||
            mimeType == "image/svg+xml"
    }

    companion object {
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val FILE_CHOOSER_REQUEST_CODE = 1001
    }
}
