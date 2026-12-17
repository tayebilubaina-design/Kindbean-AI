package com.kindbean.everywhere

import android.content.Context
import android.text.InputType
import android.view.inputmethod.EditorInfo

/**
 * Enforces KindBean Everywhere's privacy and responsible-use rules:
 * 1. Never stores user drafts, transformed text, or conversation history on disk.
 * 2. Requires explicit user acknowledgment of cloud HTTPS processing before transforming.
 * 3. Detects password, PIN, OTP, and sensitive input fields so the custom keyboard
 *    refuses to read or transform protected text.
 * 4. Validates message text before network submission.
 */
class PrivacyManager(context: Context? = null) {

    private val prefs = context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private var inMemoryConsent: Boolean = prefs?.getBoolean(KEY_CLOUD_CONSENT, false) ?: false
    private var inMemoryPinkTheme: Boolean = prefs?.getBoolean(KEY_PINK_THEME, false) ?: false

    fun hasCloudProcessingConsent(): Boolean {
        return prefs?.getBoolean(KEY_CLOUD_CONSENT, inMemoryConsent) ?: inMemoryConsent
    }

    fun setCloudProcessingConsent(granted: Boolean) {
        inMemoryConsent = granted
        prefs?.edit()?.putBoolean(KEY_CLOUD_CONSENT, granted)?.apply()
    }

    fun isPinkThemeEnabled(): Boolean {
        return prefs?.getBoolean(KEY_PINK_THEME, inMemoryPinkTheme) ?: inMemoryPinkTheme
    }

    fun setPinkThemeEnabled(enabled: Boolean) {
        inMemoryPinkTheme = enabled
        prefs?.edit()?.putBoolean(KEY_PINK_THEME, enabled)?.apply()
    }

    companion object {
        private const val PREFS_NAME = "kindbean_everywhere_prefs"
        private const val KEY_CLOUD_CONSENT = "cloud_processing_consent_v1"
        private const val KEY_PINK_THEME = "pink_hero_theme_enabled"

        const val CLOUD_DISCLOSURE_TITLE: String = "How KindBean Protects Your Privacy"
        const val CLOUD_DISCLOSURE_BODY: String =
            "Only the exact message you deliberately submit is sent over encrypted HTTPS to KindBean's server " +
                "to generate a kinder version.\n\n" +
                "• KindBean never monitors WhatsApp or reads your chats.\n" +
                "• KindBean Keyboard never logs or transmits keystrokes.\n" +
                "• Password, PIN, and OTP fields are automatically blocked.\n" +
                "• Messages are not permanently stored, and nothing is ever sent automatically."

        /**
         * Returns an error message if the submitted text is empty or invalid, or null if valid.
         */
        fun validateMessageForTransform(rawText: String?): String? {
            if (rawText == null) {
                return "No message text was received. Paste or share a message first."
            }
            val cleaned = rawText.trim()
            if (cleaned.isEmpty()) {
                return "Your message is empty. Type or paste a message before tapping Transform."
            }
            if (cleaned.length > NetworkConfig.MAX_MESSAGE_LENGTH) {
                return "Message is too long (${cleaned.length} characters). Please shorten it under ${NetworkConfig.MAX_MESSAGE_LENGTH} characters."
            }
            return null
        }

        /**
         * Inspects Android's EditorInfo inputType flags to block sensitive/secure fields
         * (passwords, PINs, OTP codes, visible passwords, web passwords, and non-text fields).
         */
        fun isSensitiveInputType(inputType: Int): Boolean {
            if (inputType == InputType.TYPE_NULL) return true

            val inputClass = inputType and InputType.TYPE_MASK_CLASS
            val variation = inputType and InputType.TYPE_MASK_VARIATION

            if (inputClass == InputType.TYPE_CLASS_TEXT) {
                if (variation == InputType.TYPE_TEXT_VARIATION_PASSWORD ||
                    variation == InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD ||
                    variation == InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD ||
                    variation == InputType.TYPE_TEXT_VARIATION_URI ||
                    variation == InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS ||
                    variation == InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS
                ) {
                    return true
                }
            }

            if (inputClass == InputType.TYPE_CLASS_NUMBER) {
                if (variation == InputType.TYPE_NUMBER_VARIATION_PASSWORD) {
                    return true
                }
                // Pure numeric fields (PINs, OTPs, card numbers) should not be sent for rewriting.
                return true
            }

            if (inputClass == InputType.TYPE_CLASS_PHONE ||
                inputClass == InputType.TYPE_CLASS_DATETIME
            ) {
                return true
            }

            return false
        }

        fun isSensitiveEditor(editorInfo: EditorInfo?): Boolean {
            if (editorInfo == null) return true
            if (isSensitiveInputType(editorInfo.inputType)) return true

            val hintLower = editorInfo.hintText?.toString()?.lowercase().orEmpty()
            val sensitiveKeywords = listOf(
                "password",
                "passcode",
                "pin",
                "otp",
                "verification code",
                "security code",
                "cvv",
                "card number",
                "bank"
            )
            return sensitiveKeywords.any { hintLower.contains(it) }
        }
    }
}
