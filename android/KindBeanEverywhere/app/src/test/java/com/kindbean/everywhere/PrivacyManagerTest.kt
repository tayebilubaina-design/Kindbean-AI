package com.kindbean.everywhere

import android.text.InputType
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PrivacyManagerTest {

    @Test
    fun blocksAllPasswordAndSensitiveInputTypes() {
        val blockedTypes = listOf(
            InputType.TYPE_NULL,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI,
            InputType.TYPE_CLASS_NUMBER,
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_PHONE,
            InputType.TYPE_CLASS_DATETIME
        )

        for (type in blockedTypes) {
            assertTrue(
                "Expected inputType $type to be blocked as sensitive",
                PrivacyManager.isSensitiveInputType(type)
            )
        }
    }

    @Test
    fun allowsNormalChatAndMultiLineTextFields() {
        val allowedTypes = listOf(
            InputType.TYPE_CLASS_TEXT,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES or InputType.TYPE_TEXT_FLAG_MULTI_LINE,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_SHORT_MESSAGE
        )

        for (type in allowedTypes) {
            assertFalse(
                "Expected chat inputType $type to be allowed",
                PrivacyManager.isSensitiveInputType(type)
            )
        }
    }

    @Test
    fun enforcesHttpsForProductionBackendUrls() {
        val valid = NetworkConfig.normalizeAndValidateBaseUrl("https://kindbean-ai-1.onrender.com/")
        assertEquals("https://kindbean-ai-1.onrender.com", valid)

        var threwOnHttp = false
        try {
            NetworkConfig.normalizeAndValidateBaseUrl("http://kindbean-ai-1.onrender.com")
        } catch (_: IllegalArgumentException) {
            threwOnHttp = true
        }
        assertTrue("Expected cleartext HTTP backend URL to be rejected", threwOnHttp)
    }

    @Test
    fun validatesEmptyAndOversizedMessages() {
        assertNotNull(PrivacyManager.validateMessageForTransform(null))
        assertNotNull(PrivacyManager.validateMessageForTransform(""))
        assertNotNull(PrivacyManager.validateMessageForTransform("   "))
        assertNotNull(PrivacyManager.validateMessageForTransform("a".repeat(2001)))
        assertNull(PrivacyManager.validateMessageForTransform("Hey, can we talk calmly later?"))
    }

    @Test
    fun cloudConsentDefaultsToFalseUntilUserApproves() {
        val manager = PrivacyManager(context = null)
        assertFalse(manager.hasCloudProcessingConsent())
        manager.setCloudProcessingConsent(true)
        assertTrue(manager.hasCloudProcessingConsent())
        manager.setCloudProcessingConsent(false)
        assertFalse(manager.hasCloudProcessingConsent())
    }
}
