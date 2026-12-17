package com.kindbean.everywhere

import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class KeyboardDraftControllerTest {

    private class FakeDraftConnection(
        initialText: String = "",
        var selectedRange: IntRange? = null,
        var failReplace: Boolean = false
    ) : DraftConnection {
        val buffer = StringBuilder(initialText)
        var enterCount = 0

        override fun commitText(text: String) {
            buffer.append(text)
        }

        override fun deleteBackward() {
            if (buffer.isNotEmpty()) {
                buffer.deleteCharAt(buffer.length - 1)
            }
        }

        override fun sendEnter() {
            enterCount++
            buffer.append('\n')
        }

        override fun readDraft(): ExtractedDraft? {
            val range = selectedRange
            if (range != null && !range.isEmpty()) {
                val slice = buffer.substring(range.first, range.last + 1)
                return ExtractedDraft(slice, isSelectionOnly = true, totalLength = slice.length)
            }
            if (buffer.isBlank()) return null
            return ExtractedDraft(
                text = buffer.toString(),
                isSelectionOnly = false,
                totalLength = buffer.length
            )
        }

        override fun replaceDraft(target: ExtractedDraft, replacement: String): Boolean {
            if (failReplace) return false
            val range = selectedRange
            if (target.isSelectionOnly && range != null) {
                buffer.replace(range.first, range.last + 1, replacement)
                selectedRange = null
                return true
            }
            buffer.clear()
            buffer.append(replacement)
            return true
        }
    }

    @Test
    fun typingLettersShiftNumbersSpaceBackspaceAndEnterWorksWithoutNetworkCalls() {
        var transformCalls = 0
        val controller = KeyboardDraftController(
            privacyCheck = { true },
            isSensitiveField = { false },
            grantConsent = {},
            transformFn = { _, _ ->
                transformCalls++
                TransformResult.Error(AiErrorKind.UNKNOWN, "Should not be called while typing")
            }
        )
        val conn = FakeDraftConnection()

        controller.toggleShift() // SINGLE shift
        controller.onKeyCharacter("h", conn)
        controller.onKeyCharacter("i", conn) // auto-released back to lowercase
        controller.onSpace(conn)
        controller.toggleNumbersMode()
        controller.onKeyCharacter("5", conn)
        controller.onKeyCharacter("!", conn)
        controller.onBackspace(conn)
        controller.onEnter(conn)

        assertEquals("Hi 5\n", conn.buffer.toString())
        assertEquals(1, conn.enterCount)
        assertEquals(0, transformCalls) // Typing never sends keystrokes to backend
    }

    @Test
    fun fullDraftTransformRequiresPreviewAndExplicitApprovalBeforeReplacement() = runTest {
        var consented = false
        val conn = FakeDraftConnection("You never help on our group project!!")
        val controller = KeyboardDraftController(
            privacyCheck = { consented },
            isSensitiveField = { false },
            grantConsent = { consented = true },
            transformFn = { _, tone ->
                TransformResult.Success(
                    TransformSuccess(
                        transformedText = "Hey, could we divide the remaining project tasks together?",
                        tone = tone,
                        provider = "Google Gemini (gemini-4-hydrogen)",
                        providerKey = "gemini",
                        fallbackUsed = false
                    )
                )
            }
        )

        // 1. First tap asks for cloud processing consent
        val state1 = controller.onKindBeanTapped(conn)
        assertTrue(state1 is KindBeanPanelState.ConsentRequired)
        assertEquals("You never help on our group project!!", conn.buffer.toString())

        // 2. Grant consent moves to TonePicker
        val state2 = controller.onConsentGranted()
        assertTrue(state2 is KindBeanPanelState.TonePicker)

        // 3. Selecting a tone generates Preview WITHOUT modifying draft yet
        val state3 = controller.requestTransform(TransformationTone.EMPATHETIC)
        assertTrue(state3 is KindBeanPanelState.Preview)
        assertEquals("You never help on our group project!!", conn.buffer.toString())

        // 4. Only after explicit Approve is the draft replaced
        val approved = controller.approveReplacement(conn)
        assertTrue(approved)
        assertEquals("Hey, could we divide the remaining project tasks together?", conn.buffer.toString())
        assertEquals(KindBeanPanelState.Hidden, controller.panelState)
    }

    @Test
    fun selectedDraftReplacesOnlySelectedRangeOnApproval() = runTest {
        val conn = FakeDraftConnection(
            initialText = "Hi Sam, you are so annoying right now.",
            selectedRange = 8..36
        )
        val controller = KeyboardDraftController(
            privacyCheck = { true },
            isSensitiveField = { false },
            grantConsent = {},
            transformFn = { text, tone ->
                assertEquals("you are so annoying right now", text)
                TransformResult.Success(
                    TransformSuccess(
                        transformedText = "I need a quick quiet break",
                        tone = tone,
                        provider = "KindBean Smart Rules (Fallback)",
                        providerKey = "smart_rules",
                        fallbackUsed = true
                    )
                )
            }
        )

        controller.onKindBeanTapped(conn)
        controller.requestTransform(TransformationTone.CALM)
        assertTrue(controller.approveReplacement(conn))
        assertEquals("Hi Sam, I need a quick quiet break.", conn.buffer.toString())
    }

    @Test
    fun cancellingPreviewPreservesOriginalDraftUnchanged() = runTest {
        val original = "Stop texting me right now!"
        val conn = FakeDraftConnection(original)
        val controller = KeyboardDraftController(
            privacyCheck = { true },
            isSensitiveField = { false },
            grantConsent = {},
            transformFn = { _, tone ->
                TransformResult.Success(
                    TransformSuccess(
                        transformedText = "I need some quiet time right now—let's catch up later.",
                        tone = tone,
                        provider = "KindBean Smart Rules (Fallback)",
                        providerKey = "smart_rules",
                        fallbackUsed = true
                    )
                )
            }
        )

        controller.onKindBeanTapped(conn)
        controller.requestTransform(TransformationTone.RESPECTFUL)
        controller.cancelPanel()

        assertEquals(KindBeanPanelState.Hidden, controller.panelState)
        assertEquals(original, conn.buffer.toString())
    }

    @Test
    fun offlineOrAiErrorPreservesOriginalDraftUnchanged() = runTest {
        val original = "Why didn't you send the notes?"
        val conn = FakeDraftConnection(original)
        val controller = KeyboardDraftController(
            privacyCheck = { true },
            isSensitiveField = { false },
            grantConsent = {},
            transformFn = { _, _ ->
                TransformResult.Error(
                    kind = AiErrorKind.OFFLINE,
                    message = "No internet connection. Your original message is preserved."
                )
            }
        )

        controller.onKindBeanTapped(conn)
        val resultState = controller.requestTransform(TransformationTone.FRIENDLY)

        assertTrue(resultState is KindBeanPanelState.ErrorNotice)
        assertEquals(original, conn.buffer.toString())
        assertFalse(controller.approveReplacement(conn))
    }

    @Test
    fun passwordOrSensitiveFieldBlocksKindBeanCompletely() = runTest {
        var transformCalled = false
        val conn = FakeDraftConnection("SuperSecretPassword123")
        val controller = KeyboardDraftController(
            privacyCheck = { true },
            isSensitiveField = { true },
            grantConsent = {},
            transformFn = { _, _ ->
                transformCalled = true
                TransformResult.Error(AiErrorKind.UNKNOWN, "Must never be called")
            }
        )

        val state = controller.onKindBeanTapped(conn)
        assertTrue(state is KindBeanPanelState.ErrorNotice)
        assertFalse(transformCalled)
        assertEquals("SuperSecretPassword123", conn.buffer.toString())
    }
}
