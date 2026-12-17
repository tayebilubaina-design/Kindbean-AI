package com.kindbean.everywhere

/**
 * Abstraction over Android's InputConnection so KeyboardService logic is 100% testable
 * without requiring an Android emulator, while enforcing strict privacy and approval boundaries.
 */
interface DraftConnection {
    fun commitText(text: String)
    fun deleteBackward()
    fun sendEnter()
    fun readDraft(): ExtractedDraft?
    fun replaceDraft(target: ExtractedDraft, replacement: String): Boolean
}

data class ExtractedDraft(
    val text: String,
    val isSelectionOnly: Boolean,
    val totalLength: Int
)

enum class ShiftMode {
    OFF,
    SINGLE,
    CAPS_LOCK
}

sealed class KindBeanPanelState {
    data object Hidden : KindBeanPanelState()
    data class ConsentRequired(val draft: ExtractedDraft) : KindBeanPanelState()
    data class TonePicker(
        val draft: ExtractedDraft,
        val selectedTone: TransformationTone = TransformationTone.EMPATHETIC
    ) : KindBeanPanelState()

    data class Loading(
        val draft: ExtractedDraft,
        val tone: TransformationTone
    ) : KindBeanPanelState()

    data class Preview(
        val draft: ExtractedDraft,
        val result: TransformSuccess
    ) : KindBeanPanelState()

    data class ErrorNotice(
        val message: String,
        val draft: ExtractedDraft? = null
    ) : KindBeanPanelState()
}

/**
 * Coordinates keyboard state (Shift, Numbers, typing) and KindBean's deliberate
 * transform -> preview -> explicit approval workflow.
 *
 * Privacy & safety invariants:
 * - Typing NEVER buffers, logs, or sends keystrokes to any network or storage.
 * - Sensitive fields (passwords, PINs, OTPs) block reading and transformation completely.
 * - Draft replacement ONLY happens when approveReplacement() is explicitly invoked.
 * - Cancelling or encountering any AI/network error preserves the original draft verbatim.
 */
class KeyboardDraftController(
    private val privacyCheck: () -> Boolean,
    private val isSensitiveField: () -> Boolean,
    private val grantConsent: () -> Unit,
    private val transformFn: suspend (String, TransformationTone) -> TransformResult
) {
    var shiftMode: ShiftMode = ShiftMode.OFF
        private set

    var numbersMode: Boolean = false
        private set

    var panelState: KindBeanPanelState = KindBeanPanelState.Hidden
        private set

    fun onKeyCharacter(rawChar: String, connection: DraftConnection?) {
        if (connection == null) return
        val output = if (!numbersMode && shiftMode != ShiftMode.OFF) {
            rawChar.uppercase()
        } else {
            rawChar
        }
        connection.commitText(output)
        if (!numbersMode && shiftMode == ShiftMode.SINGLE) {
            shiftMode = ShiftMode.OFF
        }
    }

    fun onSpace(connection: DraftConnection?) {
        connection?.commitText(" ")
    }

    fun onBackspace(connection: DraftConnection?) {
        connection?.deleteBackward()
    }

    fun onEnter(connection: DraftConnection?) {
        connection?.sendEnter()
    }

    fun toggleShift() {
        shiftMode = when (shiftMode) {
            ShiftMode.OFF -> ShiftMode.SINGLE
            ShiftMode.SINGLE -> ShiftMode.CAPS_LOCK
            ShiftMode.CAPS_LOCK -> ShiftMode.OFF
        }
    }

    fun toggleNumbersMode() {
        numbersMode = !numbersMode
        if (numbersMode) {
            shiftMode = ShiftMode.OFF
        }
    }

    fun resetPanelForNewField() {
        panelState = KindBeanPanelState.Hidden
        shiftMode = ShiftMode.OFF
    }

    /**
     * Triggered ONLY when the user explicitly taps the KindBean button on the keyboard.
     */
    fun onKindBeanTapped(connection: DraftConnection?): KindBeanPanelState {
        if (isSensitiveField()) {
            panelState = KindBeanPanelState.ErrorNotice(
                message = "KindBean is disabled on password, PIN, or secure fields to protect your privacy."
            )
            return panelState
        }

        if (connection == null) {
            panelState = KindBeanPanelState.ErrorNotice(
                message = "This text field does not support draft inspection."
            )
            return panelState
        }

        val draft = connection.readDraft()
        val validationError = PrivacyManager.validateMessageForTransform(draft?.text)
        if (draft == null || validationError != null) {
            panelState = KindBeanPanelState.ErrorNotice(
                message = validationError ?: "Type a message first, then tap KindBean to transform it."
            )
            return panelState
        }

        panelState = if (!privacyCheck()) {
            KindBeanPanelState.ConsentRequired(draft)
        } else {
            KindBeanPanelState.TonePicker(draft)
        }
        return panelState
    }

    fun onConsentGranted(): KindBeanPanelState {
        val current = panelState
        grantConsent()
        if (current is KindBeanPanelState.ConsentRequired) {
            panelState = KindBeanPanelState.TonePicker(current.draft)
        }
        return panelState
    }

    suspend fun requestTransform(tone: TransformationTone): KindBeanPanelState {
        if (isSensitiveField()) {
            panelState = KindBeanPanelState.ErrorNotice(
                message = "Transformation blocked on sensitive/password input fields."
            )
            return panelState
        }

        val draft = when (val current = panelState) {
            is KindBeanPanelState.TonePicker -> current.draft
            is KindBeanPanelState.Preview -> current.draft
            is KindBeanPanelState.ErrorNotice -> current.draft
            else -> null
        }

        if (draft == null) {
            panelState = KindBeanPanelState.ErrorNotice(
                message = "No message draft is selected. Tap KindBean again to start."
            )
            return panelState
        }

        panelState = KindBeanPanelState.Loading(draft, tone)

        val result = transformFn(draft.text, tone)
        panelState = when (result) {
            is TransformResult.Success -> KindBeanPanelState.Preview(
                draft = draft,
                result = result.data
            )
            is TransformResult.Error -> KindBeanPanelState.ErrorNotice(
                message = result.message,
                draft = draft
            )
        }
        return panelState
    }

    /**
     * Replaces the draft in the host app ONLY after explicit user approval.
     * Never sends the message automatically.
     */
    fun approveReplacement(connection: DraftConnection?): Boolean {
        val current = panelState
        if (current !is KindBeanPanelState.Preview) return false
        if (isSensitiveField() || connection == null) {
            panelState = KindBeanPanelState.ErrorNotice(
                message = "Could not update this text field safely. Your original draft was kept."
            )
            return false
        }

        val replaced = connection.replaceDraft(current.draft, current.result.transformedText)
        panelState = if (replaced) {
            KindBeanPanelState.Hidden
        } else {
            KindBeanPanelState.ErrorNotice(
                message = "This app prevented replacing the draft automatically. Your original draft was kept.",
                draft = current.draft
            )
        }
        return replaced
    }

    /**
     * Cancels the KindBean preview/panel while keeping the user's original draft completely untouched.
     */
    fun cancelPanel() {
        panelState = KindBeanPanelState.Hidden
    }
}
