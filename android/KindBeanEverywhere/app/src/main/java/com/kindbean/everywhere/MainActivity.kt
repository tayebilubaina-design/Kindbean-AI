package com.kindbean.everywhere

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.view.inputmethod.InputMethodManager
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.mutableStateOf

class MainActivity : ComponentActivity() {

    private lateinit var privacyManager: PrivacyManager
    private lateinit var aiClient: AiClient
    private val keyboardState = mutableStateOf(KeyboardSetupState())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        privacyManager = PrivacyManager(applicationContext)
        aiClient = AiClient()
        refreshKeyboardStatus()

        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = KindBeanTeal,
                    secondary = KindBeanPink,
                    background = KindBeanSkyBg,
                    surface = KindBeanMint
                )
            ) {
                TransformScreen(
                    initialMessage = "",
                    isShareMode = false,
                    privacyManager = privacyManager,
                    aiClient = aiClient,
                    keyboardSetupState = keyboardState.value,
                    onCopyResult = { text -> copyToClipboard(this, text) },
                    onShareToWhatsApp = { text -> ShareIntentHelper.shareToWhatsAppOrChooser(this, text) },
                    onShareSystemSheet = { text -> ShareIntentHelper.shareViaSystemSheet(this, text) },
                    onOpenKeyboardSettings = { openKeyboardSettings() },
                    onOpenKeyboardPicker = { openKeyboardPicker() }
                )
            }
        }
    }

    override fun onResume() {
        super.onResume()
        refreshKeyboardStatus()
    }

    private fun refreshKeyboardStatus() {
        val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
        val enabledList = imm?.enabledInputMethodList.orEmpty()
        val isEnabled = enabledList.any { it.packageName == packageName }

        val defaultIme = try {
            Settings.Secure.getString(contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD).orEmpty()
        } catch (_: Exception) {
            ""
        }
        val isSelected = defaultIme.startsWith("$packageName/")

        keyboardState.value = KeyboardSetupState(
            isEnabledInSystem = isEnabled,
            isCurrentlySelected = isSelected
        )
    }

    private fun openKeyboardSettings() {
        try {
            startActivity(Intent(Settings.ACTION_INPUT_METHOD_SETTINGS))
        } catch (_: Exception) {
            Toast.makeText(
                this,
                "Open Android Settings → System → Languages & input → On-screen keyboard to enable KindBean.",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    private fun openKeyboardPicker() {
        val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
        if (!keyboardState.value.isEnabledInSystem) {
            Toast.makeText(
                this,
                "Please enable KindBean Keyboard in Settings first.",
                Toast.LENGTH_SHORT
            ).show()
            openKeyboardSettings()
            return
        }
        try {
            imm?.showInputMethodPicker()
        } catch (_: Exception) {
            Toast.makeText(
                this,
                "Unable to open keyboard switcher automatically. Switch keyboards from the bottom bar while typing.",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    companion object {
        fun copyToClipboard(context: Context, text: String) {
            val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
            clipboard?.setPrimaryClip(ClipData.newPlainText("KindBean Message", text))
        }
    }
}
