package com.kindbean.everywhere

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.mutableStateOf

data class ParsedSharePayload(
    val text: String,
    val errorNotice: String?
)

/**
 * Pure helper for parsing incoming Android Share / Process Text intents and constructing
 * outbound WhatsApp / Android Sharesheet intents. Never auto-sends any message.
 */
object ShareIntentHelper {
    const val WHATSAPP_PACKAGE = "com.whatsapp"
    const val WHATSAPP_BUSINESS_PACKAGE = "com.whatsapp.w4b"

    fun parseIncomingIntent(intent: Intent?): ParsedSharePayload {
        if (intent == null) {
            return ParsedSharePayload(
                text = "",
                errorNotice = "No message was shared. Paste or type a message below to transform it."
            )
        }

        val action = intent.action
        val mimeType = intent.type
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_PROCESS_TEXT) {
            return ParsedSharePayload(
                text = "",
                errorNotice = "Unsupported share action. You can still type or paste a message below."
            )
        }

        if (mimeType != null && !mimeType.startsWith("text/plain")) {
            return ParsedSharePayload(
                text = "",
                errorNotice = "KindBean only transforms plain text messages (received $mimeType)."
            )
        }

        val rawText = when (action) {
            Intent.ACTION_PROCESS_TEXT ->
                intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)?.toString()
            else ->
                intent.getStringExtra(Intent.EXTRA_TEXT)
                    ?: intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
        }

        val cleaned = rawText?.trim().orEmpty()
        if (cleaned.isEmpty()) {
            return ParsedSharePayload(
                text = "",
                errorNotice = "The shared message was empty. Paste or type your message below."
            )
        }

        if (cleaned.length > NetworkConfig.MAX_MESSAGE_LENGTH) {
            return ParsedSharePayload(
                text = cleaned.take(NetworkConfig.MAX_MESSAGE_LENGTH),
                errorNotice = "The shared text exceeded ${NetworkConfig.MAX_MESSAGE_LENGTH} characters and was trimmed for review."
            )
        }

        return ParsedSharePayload(text = cleaned, errorNotice = null)
    }

    fun buildPlainTextShareIntent(text: String, targetPackage: String? = null): Intent {
        return Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
            if (!targetPackage.isNullOrBlank()) {
                setPackage(targetPackage)
            }
        }
    }

    private fun isPackageInstalled(context: Context, pkg: String): Boolean {
        return try {
            context.packageManager.getPackageInfo(pkg, 0)
            true
        } catch (_: PackageManager.NameNotFoundException) {
            false
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Opens WhatsApp's chat picker pre-filled with the user's reviewed message.
     * The user manually chooses the recipient and taps Send in WhatsApp.
     * Falls back cleanly to the Android Sharesheet if WhatsApp is not installed.
     */
    fun shareToWhatsAppOrChooser(context: Context, text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return

        val whatsappPkg = when {
            isPackageInstalled(context, WHATSAPP_PACKAGE) -> WHATSAPP_PACKAGE
            isPackageInstalled(context, WHATSAPP_BUSINESS_PACKAGE) -> WHATSAPP_BUSINESS_PACKAGE
            else -> null
        }

        if (whatsappPkg != null) {
            try {
                context.startActivity(buildPlainTextShareIntent(clean, whatsappPkg))
                return
            } catch (_: Exception) {
                // Fall back to standard system chooser
            }
        } else {
            Toast.makeText(
                context,
                "WhatsApp not found — opening Android Share menu instead.",
                Toast.LENGTH_SHORT
            ).show()
        }

        shareViaSystemSheet(context, clean)
    }

    fun shareViaSystemSheet(context: Context, text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        val chooser = Intent.createChooser(
            buildPlainTextShareIntent(clean),
            "Share kinder message"
        )
        context.startActivity(chooser)
    }
}

/**
 * Receives shared text from WhatsApp (ACTION_SEND / ACTION_PROCESS_TEXT, text/plain).
 * Lets the user review, pick a tone, transform, copy, and explicitly share back.
 * Never sends messages automatically.
 */
class ShareActivity : ComponentActivity() {

    private lateinit var privacyManager: PrivacyManager
    private lateinit var aiClient: AiClient
    private val sharedPayload = mutableStateOf(ParsedSharePayload("", null))

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        privacyManager = PrivacyManager(applicationContext)
        aiClient = AiClient()
        sharedPayload.value = ShareIntentHelper.parseIncomingIntent(intent)

        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = KindBeanTeal,
                    secondary = KindBeanPink,
                    background = KindBeanSkyBg,
                    surface = KindBeanMint
                )
            ) {
                val payload = sharedPayload.value
                TransformScreen(
                    initialMessage = payload.text,
                    initialNotice = payload.errorNotice,
                    isShareMode = true,
                    privacyManager = privacyManager,
                    aiClient = aiClient,
                    onCopyResult = { text -> MainActivity.copyToClipboard(this, text) },
                    onShareToWhatsApp = { text -> ShareIntentHelper.shareToWhatsAppOrChooser(this, text) },
                    onShareSystemSheet = { text -> ShareIntentHelper.shareViaSystemSheet(this, text) },
                    onCloseShare = { finish() }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        sharedPayload.value = ShareIntentHelper.parseIncomingIntent(intent)
    }
}
