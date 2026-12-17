package com.kindbean.everywhere

import android.content.Intent
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class KindBeanAndroidTest {

    @Test
    fun mainActivityStartsCleanly() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                assertNotNull(activity)
            }
        }
    }

    @Test
    fun shareActivityReceivesPlainTextIntentFromWhatsApp() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val shareIntent = Intent(context, ShareActivity::class.java).apply {
            action = Intent.ACTION_SEND
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "Why are you always late for practice?!")
        }

        val parsed = ShareIntentHelper.parseIncomingIntent(shareIntent)
        assertEquals("Why are you always late for practice?!", parsed.text)
        assertNull(parsed.errorNotice)

        ActivityScenario.launch<ShareActivity>(shareIntent).use { scenario ->
            scenario.onActivity { activity ->
                assertNotNull(activity)
            }
        }
    }

    @Test
    fun shareIntentHandlesEmptyOrMissingTextSafely() {
        val emptyIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "   ")
        }
        val parsed = ShareIntentHelper.parseIncomingIntent(emptyIntent)
        assertEquals("", parsed.text)
        assertNotNull(parsed.errorNotice)

        val missingParsed = ShareIntentHelper.parseIncomingIntent(null)
        assertEquals("", missingParsed.text)
        assertNotNull(missingParsed.errorNotice)
    }

    @Test
    fun buildsWhatsAppShareIntentWithoutAutoSending() {
        val outIntent = ShareIntentHelper.buildPlainTextShareIntent(
            text = "Hey, could we try starting on time tomorrow?",
            targetPackage = ShareIntentHelper.WHATSAPP_PACKAGE
        )
        assertEquals(Intent.ACTION_SEND, outIntent.action)
        assertEquals("text/plain", outIntent.type)
        assertEquals(
            "Hey, could we try starting on time tomorrow?",
            outIntent.getStringExtra(Intent.EXTRA_TEXT)
        )
        assertEquals(ShareIntentHelper.WHATSAPP_PACKAGE, outIntent.`package`)
        assertTrue("Share intent only opens chooser/picker, never sends automatically", outIntent.data == null)
    }
}
