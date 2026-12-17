package com.kindbean.everywhere

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.inputmethodservice.InputMethodService
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.ExtractedTextRequest
import android.view.inputmethod.InputConnection
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.TextView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Native Android InputMethodService providing a full usable QWERTY/Numbers keyboard
 * with an on-demand KindBean button.
 *
 * Strict privacy guarantees:
 * - Never logs, persists, or transmits keystrokes while typing.
 * - Respects password, PIN, OTP, and secure EditorInfo fields.
 * - Reads the draft ONLY when the user explicitly taps the KindBean button.
 * - Displays a preview and replaces the draft ONLY after explicit user approval.
 * - Never automatically sends messages.
 */
class KeyboardService : InputMethodService() {

    private lateinit var privacyManager: PrivacyManager
    private lateinit var aiClient: AiClient
    private lateinit var controller: KeyboardDraftController

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var activeTransformJob: Job? = null

    private var rootContainer: LinearLayout? = null
    private var panelContainer: LinearLayout? = null
    private var keysContainer: LinearLayout? = null
    private var kindBeanButton: Button? = null

    override fun onCreate() {
        super.onCreate()
        privacyManager = PrivacyManager(applicationContext)
        aiClient = AiClient()
        controller = KeyboardDraftController(
            privacyCheck = { privacyManager.hasCloudProcessingConsent() },
            isSensitiveField = { PrivacyManager.isSensitiveEditor(currentInputEditorInfo) },
            grantConsent = { privacyManager.setCloudProcessingConsent(true) },
            transformFn = { text, tone -> aiClient.transformMessage(text, tone) }
        )
    }

    override fun onDestroy() {
        activeTransformJob?.cancel()
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onCreateInputView(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#DFF7FA"))
            setPadding(dp(6), dp(6), dp(6), dp(10))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }

        // Top toolbar with KindBean action button and keyboard switcher
        val toolbar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(2), dp(2), dp(2), dp(6))
        }

        val kbBtn = createStyledButton(
            label = "KindBean Transform",
            bgHex = "#13A89E",
            textHex = "#FFFFFF",
            cornerDp = 14,
            bold = true
        ).apply {
            setOnClickListener {
                activeTransformJob?.cancel()
                controller.onKindBeanTapped(buildDraftConnection())
                renderPanel()
            }
        }
        kindBeanButton = kbBtn

        val switchImeBtn = createStyledButton(
            label = "Switch",
            bgHex = "#FFFFFF",
            textHex = "#5F7180",
            cornerDp = 12,
            bold = false
        ).apply {
            setOnClickListener {
                val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as? InputMethodManager
                imm?.showInputMethodPicker()
            }
        }

        toolbar.addView(
            kbBtn,
            LinearLayout.LayoutParams(0, dp(38), 1f).apply { marginEnd = dp(8) }
        )
        toolbar.addView(
            switchImeBtn,
            LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(38))
        )

        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            visibility = View.GONE
        }

        val keys = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        root.addView(toolbar)
        root.addView(panel)
        root.addView(keys)

        rootContainer = root
        panelContainer = panel
        keysContainer = keys

        renderKeys()
        renderPanel()
        return root
    }

    override fun onStartInputView(info: EditorInfo?, restarting: Boolean) {
        super.onStartInputView(info, restarting)
        activeTransformJob?.cancel()
        controller.resetPanelForNewField()
        updateKindBeanButtonForField(info)
        renderPanel()
        renderKeys()
    }

    override fun onFinishInputView(finishingInput: Boolean) {
        activeTransformJob?.cancel()
        controller.cancelPanel()
        super.onFinishInputView(finishingInput)
    }

    private fun updateKindBeanButtonForField(info: EditorInfo?) {
        val sensitive = PrivacyManager.isSensitiveEditor(info)
        kindBeanButton?.apply {
            if (sensitive) {
                text = "KindBean Paused (Secure Field)"
                background = roundedDrawable("#E2E8F0", 14)
                setTextColor(Color.parseColor("#5F7180"))
            } else {
                val accent = if (privacyManager.isPinkThemeEnabled()) "#E85D9C" else "#13A89E"
                text = "KindBean Transform"
                background = roundedDrawable(accent, 14)
                setTextColor(Color.WHITE)
            }
        }
    }

    private fun renderPanel() {
        val container = panelContainer ?: return
        container.removeAllViews()

        when (val state = controller.panelState) {
            is KindBeanPanelState.Hidden -> {
                container.visibility = View.GONE
            }

            is KindBeanPanelState.ConsentRequired -> {
                container.visibility = View.VISIBLE
                val card = createCardContainer("#EDFFFB", "#13A89E")
                card.addView(createLabel("Cloud Processing Permission", 13f, true, "#1B2A35"))
                card.addView(
                    createLabel(
                        "Only this draft will be sent over HTTPS to KindBean's server. Keystrokes are never logged and nothing is sent automatically.",
                        11.5f,
                        false,
                        "#5F7180"
                    )
                )
                val actions = horizontalRow(topMarginDp = 8)
                val allowBtn = createStyledButton("Allow & Continue", "#13A89E", "#FFFFFF", 10, true).apply {
                    setOnClickListener {
                        controller.onConsentGranted()
                        renderPanel()
                    }
                }
                val cancelBtn = createStyledButton("Cancel", "#FFFFFF", "#5F7180", 10, false).apply {
                    setOnClickListener {
                        controller.cancelPanel()
                        renderPanel()
                    }
                }
                actions.addView(allowBtn, weightedParams(1f, endDp = 6))
                actions.addView(cancelBtn, weightedParams(0.7f))
                card.addView(actions)
                container.addView(card)
            }

            is KindBeanPanelState.TonePicker -> {
                container.visibility = View.VISIBLE
                val card = createCardContainer("#FFFFFF", "#13A89E")
                val scopeLabel = if (state.draft.isSelectionOnly) "Selected text" else "Current draft"
                card.addView(createLabel("$scopeLabel — pick a tone:", 12.5f, true, "#1B2A35"))

                val scroll = HorizontalScrollView(this).apply {
                    isHorizontalScrollBarEnabled = false
                    setPadding(0, dp(6), 0, dp(6))
                }
                val toneRow = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                }
                val toneBg = if (privacyManager.isPinkThemeEnabled()) "#FCE7F3" else "#EDFFFB"
                val toneFg = if (privacyManager.isPinkThemeEnabled()) "#B83272" else "#0E837B"

                TransformationTone.entries.forEach { tone ->
                    val btn = createStyledButton(tone.label, toneBg, toneFg, 12, true).apply {
                        setOnClickListener { startToneTransform(tone) }
                    }
                    toneRow.addView(
                        btn,
                        LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(34)).apply {
                            marginEnd = dp(6)
                        }
                    )
                }
                scroll.addView(toneRow)
                card.addView(scroll)

                val cancelBtn = createStyledButton("Cancel", "#F1F5F9", "#5F7180", 10, false).apply {
                    setOnClickListener {
                        controller.cancelPanel()
                        renderPanel()
                    }
                }
                card.addView(
                    cancelBtn,
                    LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(32))
                )
                container.addView(card)
            }

            is KindBeanPanelState.Loading -> {
                container.visibility = View.VISIBLE
                val card = createCardContainer("#EDFFFB", "#13A89E")
                card.addView(
                    createLabel(
                        "Transforming into ${state.tone.label} tone over HTTPS...",
                        12.5f,
                        true,
                        "#0E837B"
                    )
                )
                val cancelBtn = createStyledButton("Cancel", "#FFFFFF", "#5F7180", 10, false).apply {
                    setOnClickListener {
                        activeTransformJob?.cancel()
                        controller.cancelPanel()
                        renderPanel()
                    }
                }
                card.addView(
                    cancelBtn,
                    LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(32)).apply {
                        topMargin = dp(6)
                    }
                )
                container.addView(card)
            }

            is KindBeanPanelState.Preview -> {
                container.visibility = View.VISIBLE
                val card = createCardContainer("#EDFFFB", "#13A89E")
                card.addView(
                    createLabel(
                        "Preview (${state.result.tone.label}) · ${state.result.provider}",
                        11.5f,
                        true,
                        "#0E837B"
                    )
                )
                card.addView(
                    createLabel(state.result.transformedText, 13.5f, false, "#1B2A35").apply {
                        setPadding(0, dp(4), 0, dp(6))
                    }
                )

                val actions = horizontalRow(topMarginDp = 4)
                val approveBtn = createStyledButton("Approve & Replace", "#13A89E", "#FFFFFF", 12, true).apply {
                    setOnClickListener {
                        controller.approveReplacement(buildDraftConnection())
                        renderPanel()
                    }
                }
                val cancelBtn = createStyledButton("Keep Original", "#FFFFFF", "#5F7180", 12, false).apply {
                    setOnClickListener {
                        controller.cancelPanel()
                        renderPanel()
                    }
                }
                actions.addView(approveBtn, weightedParams(1.25f, endDp = 6))
                actions.addView(cancelBtn, weightedParams(1f))
                card.addView(actions)
                container.addView(card)
            }

            is KindBeanPanelState.ErrorNotice -> {
                container.visibility = View.VISIBLE
                val card = createCardContainer("#FFF1F2", "#D93848")
                card.addView(createLabel(state.message, 12f, false, "#9F1239"))
                val row = horizontalRow(topMarginDp = 6)
                if (state.draft != null) {
                    val retryBtn = createStyledButton("Try Another Tone", "#FFFFFF", "#13A89E", 10, true).apply {
                        setOnClickListener {
                            controller.onKindBeanTapped(buildDraftConnection())
                            renderPanel()
                        }
                    }
                    row.addView(retryBtn, weightedParams(1f, endDp = 6))
                }
                val closeBtn = createStyledButton("Dismiss", "#FFFFFF", "#5F7180", 10, false).apply {
                    setOnClickListener {
                        controller.cancelPanel()
                        renderPanel()
                    }
                }
                row.addView(closeBtn, weightedParams(0.8f))
                card.addView(row)
                container.addView(card)
            }
        }
    }

    private fun startToneTransform(tone: TransformationTone) {
        activeTransformJob?.cancel()
        activeTransformJob = serviceScope.launch {
            controller.requestTransform(tone)
            renderPanel()
        }
        renderPanel()
    }

    private fun renderKeys() {
        val container = keysContainer ?: return
        container.removeAllViews()

        val rows: List<List<String>> = if (controller.numbersMode) {
            listOf(
                listOf("1", "2", "3", "4", "5", "6", "7", "8", "9", "0"),
                listOf("@", "#", "$", "%", "&", "-", "+", "(", ")"),
                listOf("*", "\"", "'", ":", ";", "!", "?")
            )
        } else {
            val isUpper = controller.shiftMode != ShiftMode.OFF
            val baseRows = listOf(
                listOf("q", "w", "e", "r", "t", "y", "u", "i", "o", "p"),
                listOf("a", "s", "d", "f", "g", "h", "j", "k", "l"),
                listOf("z", "x", "c", "v", "b", "n", "m")
            )
            if (isUpper) baseRows.map { r -> r.map { it.uppercase() } } else baseRows
        }

        // Row 1
        container.addView(buildCharRow(rows[0]))

        // Row 2
        container.addView(buildCharRow(rows[1], horizontalPaddingDp = 12))

        // Row 3: Shift + letters/symbols + Backspace
        val row3 = horizontalRow(topMarginDp = 4)
        val shiftLabel = when {
            controller.numbersMode -> "#+="
            controller.shiftMode == ShiftMode.CAPS_LOCK -> "CAPS"
            controller.shiftMode == ShiftMode.SINGLE -> "SHIFT"
            else -> "Shift"
        }
        val shiftBg = if (!controller.numbersMode && controller.shiftMode != ShiftMode.OFF) {
            "#13A89E"
        } else {
            "#CBEAF0"
        }
        val shiftFg = if (!controller.numbersMode && controller.shiftMode != ShiftMode.OFF) {
            "#FFFFFF"
        } else {
            "#1B2A35"
        }
        val shiftBtn = createKeyButton(shiftLabel, shiftBg, shiftFg, bold = true).apply {
            setOnClickListener {
                if (!controller.numbersMode) {
                    controller.toggleShift()
                    renderKeys()
                }
            }
        }
        row3.addView(shiftBtn, keyParams(weight = 1.45f))

        rows[2].forEach { ch ->
            val btn = createKeyButton(ch, "#FFFFFF", "#1B2A35").apply {
                setOnClickListener {
                    controller.onKeyCharacter(ch, buildDraftConnection())
                    if (controller.shiftMode == ShiftMode.OFF) {
                        renderKeys()
                    }
                }
            }
            row3.addView(btn, keyParams(weight = 1f))
        }

        val backspaceBtn = createKeyButton("Del", "#FCE7F3", "#B83272", bold = true).apply {
            setOnClickListener { controller.onBackspace(buildDraftConnection()) }
        }
        row3.addView(backspaceBtn, keyParams(weight = 1.45f))
        container.addView(row3)

        // Row 4: 123/ABC + comma + Space + period + Enter
        val row4 = horizontalRow(topMarginDp = 5)

        val modeBtn = createKeyButton(
            if (controller.numbersMode) "ABC" else "123",
            "#CBEAF0",
            "#1B2A35",
            bold = true
        ).apply {
            setOnClickListener {
                controller.toggleNumbersMode()
                renderKeys()
            }
        }
        row4.addView(modeBtn, keyParams(weight = 1.5f))

        val commaBtn = createKeyButton(",", "#FFFFFF", "#1B2A35").apply {
            setOnClickListener { controller.onKeyCharacter(",", buildDraftConnection()) }
        }
        row4.addView(commaBtn, keyParams(weight = 0.9f))

        val spaceBtn = createKeyButton("space", "#FFFFFF", "#5F7180").apply {
            setOnClickListener { controller.onSpace(buildDraftConnection()) }
        }
        row4.addView(spaceBtn, keyParams(weight = 4.2f))

        val periodBtn = createKeyButton(".", "#FFFFFF", "#1B2A35").apply {
            setOnClickListener { controller.onKeyCharacter(".", buildDraftConnection()) }
        }
        row4.addView(periodBtn, keyParams(weight = 0.9f))

        val enterBtn = createKeyButton("Enter", "#13A89E", "#FFFFFF", bold = true).apply {
            setOnClickListener { controller.onEnter(buildDraftConnection()) }
        }
        row4.addView(enterBtn, keyParams(weight = 1.7f))

        container.addView(row4)
    }

    private fun buildCharRow(keys: List<String>, horizontalPaddingDp: Int = 0): LinearLayout {
        val row = horizontalRow(topMarginDp = 4)
        if (horizontalPaddingDp > 0) {
            row.setPadding(dp(horizontalPaddingDp), 0, dp(horizontalPaddingDp), 0)
        }
        keys.forEach { ch ->
            val btn = createKeyButton(ch, "#FFFFFF", "#1B2A35").apply {
                setOnClickListener {
                    val wasSingleShift = controller.shiftMode == ShiftMode.SINGLE
                    controller.onKeyCharacter(ch, buildDraftConnection())
                    if (wasSingleShift) {
                        renderKeys()
                    }
                }
            }
            row.addView(btn, keyParams(weight = 1f))
        }
        return row
    }

    private fun buildDraftConnection(): DraftConnection? {
        val ic = currentInputConnection ?: return null
        val editorInfo = currentInputEditorInfo
        return AndroidDraftConnection(ic, editorInfo)
    }

    private class AndroidDraftConnection(
        private val ic: InputConnection,
        private val editorInfo: EditorInfo?
    ) : DraftConnection {

        override fun commitText(text: String) {
            ic.commitText(text, 1)
        }

        override fun deleteBackward() {
            val selected = ic.getSelectedText(0)
            if (!selected.isNullOrEmpty()) {
                ic.commitText("", 1)
            } else {
                ic.deleteSurroundingText(1, 0)
            }
        }

        override fun sendEnter() {
            val isMultiLine = ((editorInfo?.inputType ?: 0) and InputType.TYPE_TEXT_FLAG_MULTI_LINE) != 0
            val action = (editorInfo?.imeOptions ?: 0) and EditorInfo.IME_MASK_ACTION
            if (!isMultiLine && action != EditorInfo.IME_ACTION_NONE && action != EditorInfo.IME_ACTION_UNSPECIFIED) {
                ic.performEditorAction(action)
            } else {
                ic.commitText("\n", 1)
            }
        }

        override fun readDraft(): ExtractedDraft? {
            val selected = ic.getSelectedText(0)?.toString()
            if (!selected.isNullOrBlank()) {
                return ExtractedDraft(
                    text = selected,
                    isSelectionOnly = true,
                    totalLength = selected.length
                )
            }

            val extracted = ic.getExtractedText(ExtractedTextRequest(), 0)?.text?.toString()
            if (!extracted.isNullOrBlank()) {
                return ExtractedDraft(
                    text = extracted,
                    isSelectionOnly = false,
                    totalLength = extracted.length
                )
            }

            val before = ic.getTextBeforeCursor(NetworkConfig.MAX_MESSAGE_LENGTH, 0)?.toString().orEmpty()
            val after = ic.getTextAfterCursor(NetworkConfig.MAX_MESSAGE_LENGTH, 0)?.toString().orEmpty()
            val combined = before + after
            if (combined.isBlank()) return null

            return ExtractedDraft(
                text = combined,
                isSelectionOnly = false,
                totalLength = combined.length
            )
        }

        override fun replaceDraft(target: ExtractedDraft, replacement: String): Boolean {
            return try {
                ic.beginBatchEdit()
                if (target.isSelectionOnly) {
                    ic.commitText(replacement, 1)
                } else {
                    val currentExtracted = ic.getExtractedText(ExtractedTextRequest(), 0)?.text
                    val currentLength = currentExtracted?.length ?: target.totalLength
                    val selected = ic.setSelection(0, currentLength)
                    if (selected) {
                        ic.commitText(replacement, 1)
                    } else {
                        val beforeLen = ic.getTextBeforeCursor(NetworkConfig.MAX_MESSAGE_LENGTH, 0)?.length ?: 0
                        val afterLen = ic.getTextAfterCursor(NetworkConfig.MAX_MESSAGE_LENGTH, 0)?.length ?: 0
                        ic.deleteSurroundingText(beforeLen, afterLen)
                        ic.commitText(replacement, 1)
                    }
                }
                ic.endBatchEdit()
                true
            } catch (_: Exception) {
                try {
                    ic.endBatchEdit()
                } catch (_: Exception) {
                    // Ignore batch cleanup errors
                }
                false
            }
        }
    }

    private fun createCardContainer(bgHex: String, borderHex: String): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply {
                setColor(Color.parseColor(bgHex))
                setStroke(dp(1), Color.parseColor(borderHex))
                cornerRadius = dp(14).toFloat()
            }
            setPadding(dp(10), dp(8), dp(10), dp(8))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                bottomMargin = dp(6)
            }
        }
    }

    private fun createLabel(text: String, sp: Float, bold: Boolean, colorHex: String): TextView {
        return TextView(this).apply {
            this.text = text
            setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
            setTextColor(Color.parseColor(colorHex))
            if (bold) setTypeface(typeface, Typeface.BOLD)
        }
    }

    private fun createStyledButton(
        label: String,
        bgHex: String,
        textHex: String,
        cornerDp: Int,
        bold: Boolean
    ): Button {
        return Button(this).apply {
            text = label
            isAllCaps = false
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            setTextColor(Color.parseColor(textHex))
            if (bold) setTypeface(typeface, Typeface.BOLD)
            background = roundedDrawable(bgHex, cornerDp)
            setPadding(dp(10), dp(2), dp(10), dp(2))
            minHeight = 0
            minimumHeight = 0
            minWidth = 0
            minimumWidth = 0
        }
    }

    private fun createKeyButton(
        label: String,
        bgHex: String,
        textHex: String,
        bold: Boolean = false
    ): Button {
        return Button(this).apply {
            text = label
            isAllCaps = false
            setTextSize(TypedValue.COMPLEX_UNIT_SP, if (label.length > 2) 12f else 16f)
            setTextColor(Color.parseColor(textHex))
            if (bold) setTypeface(typeface, Typeface.BOLD)
            background = roundedDrawable(bgHex, 8)
            setPadding(0, 0, 0, 0)
            minHeight = 0
            minimumHeight = 0
            minWidth = 0
            minimumWidth = 0
        }
    }

    private fun roundedDrawable(bgHex: String, cornerDp: Int): GradientDrawable {
        return GradientDrawable().apply {
            setColor(Color.parseColor(bgHex))
            cornerRadius = dp(cornerDp).toFloat()
        }
    }

    private fun horizontalRow(topMarginDp: Int = 0): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(topMarginDp)
            }
        }
    }

    private fun keyParams(weight: Float): LinearLayout.LayoutParams {
        return LinearLayout.LayoutParams(0, dp(44), weight).apply {
            marginStart = dp(2)
            marginEnd = dp(2)
        }
    }

    private fun weightedParams(weight: Float, endDp: Int = 0): LinearLayout.LayoutParams {
        return LinearLayout.LayoutParams(0, dp(36), weight).apply {
            marginEnd = dp(endDp)
        }
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }
}
