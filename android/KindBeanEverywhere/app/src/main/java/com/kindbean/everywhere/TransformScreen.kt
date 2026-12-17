package com.kindbean.everywhere

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Keyboard
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

// KindBean Official Brand Palette
val KindBeanSkyBg = Color(0xFFDFF7FA)
val KindBeanTeal = Color(0xFF13A89E)
val KindBeanMint = Color(0xFFEDFFFB)
val KindBeanSlate = Color(0xFF5F7180)
val KindBeanInk = Color(0xFF1B2A35)
val KindBeanPink = Color(0xFFE85D9C)
val KindBeanPinkSoft = Color(0xFFFCE7F3)
val KindBeanBlueSoft = Color(0xFFE0F7FA)

data class KeyboardSetupState(
    val isEnabledInSystem: Boolean = false,
    val isCurrentlySelected: Boolean = false
)

@Composable
fun TransformScreen(
    initialMessage: String,
    initialNotice: String? = null,
    isShareMode: Boolean = false,
    privacyManager: PrivacyManager,
    aiClient: AiClient,
    keyboardSetupState: KeyboardSetupState? = null,
    onCopyResult: (String) -> Unit,
    onShareToWhatsApp: (String) -> Unit,
    onShareSystemSheet: (String) -> Unit,
    onOpenKeyboardSettings: (() -> Unit)? = null,
    onOpenKeyboardPicker: (() -> Unit)? = null,
    onCloseShare: (() -> Unit)? = null
) {
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    var isPinkTheme by rememberSaveable { mutableStateOf(privacyManager.isPinkThemeEnabled()) }
    var originalMessage by rememberSaveable(initialMessage) { mutableStateOf(initialMessage) }
    var selectedTone by rememberSaveable { mutableStateOf(TransformationTone.EMPATHETIC) }

    var isTransforming by remember { mutableStateOf(false) }
    var transformSuccess by remember { mutableStateOf<TransformSuccess?>(null) }
    var errorMessage by remember { mutableStateOf(initialNotice) }

    var connectionHealth by remember { mutableStateOf<ConnectionHealth?>(null) }
    var isCheckingHealth by remember { mutableStateOf(false) }

    var hasConsent by remember { mutableStateOf(privacyManager.hasCloudProcessingConsent()) }
    var showConsentDialog by remember { mutableStateOf(false) }
    var pendingTransformAfterConsent by remember { mutableStateOf(false) }
    var showPrivacyDetailsDialog by remember { mutableStateOf(false) }

    val primaryAccent = if (isPinkTheme) KindBeanPink else KindBeanTeal
    val softAccent = if (isPinkTheme) KindBeanPinkSoft else KindBeanMint
    val headerGradient = if (isPinkTheme) {
        Brush.horizontalGradient(listOf(Color(0xFF13A89E), Color(0xFFE85D9C)))
    } else {
        Brush.horizontalGradient(listOf(Color(0xFF13A89E), Color(0xFF1E88E5)))
    }
    val mascotRes = if (isPinkTheme) R.drawable.kindbean_mascot_pink else R.drawable.kindbean_mascot_blue

    fun refreshConnectionStatus() {
        scope.launch {
            isCheckingHealth = true
            connectionHealth = aiClient.checkConnectionStatus()
            isCheckingHealth = false
        }
    }

    fun executeTransform() {
        val validationError = PrivacyManager.validateMessageForTransform(originalMessage)
        if (validationError != null) {
            errorMessage = validationError
            return
        }
        if (!hasConsent) {
            pendingTransformAfterConsent = true
            showConsentDialog = true
            return
        }
        scope.launch {
            isTransforming = true
            errorMessage = null
            when (val result = aiClient.transformMessage(originalMessage, selectedTone)) {
                is TransformResult.Success -> {
                    transformSuccess = result.data
                }
                is TransformResult.Error -> {
                    // Never overwrite or discard the user's original message on error.
                    errorMessage = result.message
                }
            }
            isTransforming = false
        }
    }

    LaunchedEffect(Unit) {
        refreshConnectionStatus()
    }

    Scaffold(
        containerColor = KindBeanSkyBg,
        snackbarHost = { SnackbarHost(snackbarHostState) }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Brand Header Card with Mascot & Blue/Pink Theme Switch
            Card(
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = Color.Transparent),
                elevation = CardDefaults.cardElevation(defaultElevation = 3.dp)
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(headerGradient)
                        .padding(18.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.weight(1f)
                        ) {
                            Image(
                                painter = painterResource(id = mascotRes),
                                contentDescription = "KindBean Mascot",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(56.dp)
                                    .clip(CircleShape)
                                    .border(2.dp, Color.White, CircleShape)
                            )
                            Spacer(modifier = Modifier.width(12.dp))
                            Column {
                                Text(
                                    text = if (isShareMode) "KindBean Share" else "KindBean Everywhere",
                                    fontSize = 20.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = Color.White
                                )
                                Text(
                                    text = if (isShareMode) {
                                        "Review & soften before sharing back to WhatsApp"
                                    } else {
                                        "Kinder, calmer WhatsApp messages — always in your control"
                                    },
                                    fontSize = 12.sp,
                                    color = Color(0xFFEDFFFB),
                                    lineHeight = 16.sp
                                )
                            }
                        }

                        IconButton(
                            onClick = {
                                isPinkTheme = !isPinkTheme
                                privacyManager.setPinkThemeEnabled(isPinkTheme)
                            }
                        ) {
                            Icon(
                                imageVector = Icons.Default.Palette,
                                contentDescription = "Switch Blue and Pink theme",
                                tint = Color.White
                            )
                        }
                    }
                }
            }

            // AI Connection Status Strip
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = Color.White,
                border = BorderStroke(1.dp, Color(0xFFCDE7EA))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.weight(1f)
                    ) {
                        val health = connectionHealth
                        val dotColor = when {
                            isCheckingHealth -> KindBeanSlate
                            health?.reachable == true && health.geminiReady -> KindBeanTeal
                            health?.reachable == true -> Color(0xFFD97706)
                            else -> Color(0xFFD93848)
                        }
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .clip(CircleShape)
                                .background(dotColor)
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Column {
                            Text(
                                text = if (isCheckingHealth) {
                                    "Checking KindBean AI connection..."
                                } else {
                                    health?.statusHeadline ?: "Connection not checked"
                                },
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = KindBeanInk
                            )
                            Text(
                                text = health?.statusDetail
                                    ?: "Connects over HTTPS to KindBean 3.0 backend.",
                                fontSize = 11.sp,
                                color = KindBeanSlate,
                                lineHeight = 15.sp
                            )
                        }
                    }
                    IconButton(
                        onClick = { refreshConnectionStatus() },
                        enabled = !isCheckingHealth
                    ) {
                        Icon(
                            imageVector = Icons.Default.Refresh,
                            contentDescription = "Refresh AI connection status",
                            tint = primaryAccent
                        )
                    }
                }
            }

            // Original Message Input + Tone Selector + Transform CTA
            Card(
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = Color.White),
                elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "Original Message",
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = KindBeanInk
                        )
                        Text(
                            text = "${originalMessage.trim().length}/${NetworkConfig.MAX_MESSAGE_LENGTH}",
                            fontSize = 11.sp,
                            color = KindBeanSlate
                        )
                    }

                    OutlinedTextField(
                        value = originalMessage,
                        onValueChange = {
                            originalMessage = it
                            if (errorMessage != null) errorMessage = null
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(126.dp),
                        placeholder = {
                            Text(
                                text = "Paste, share from WhatsApp, or type a message you'd like to soften...",
                                color = KindBeanSlate,
                                fontSize = 13.sp
                            )
                        },
                        shape = RoundedCornerShape(16.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = primaryAccent,
                            unfocusedBorderColor = Color(0xFFCDE7EA),
                            focusedContainerColor = KindBeanMint,
                            unfocusedContainerColor = Color(0xFFF7FCFD),
                            focusedTextColor = KindBeanInk,
                            unfocusedTextColor = KindBeanInk
                        )
                    )

                    ToneSelector(
                        selectedTone = selectedTone,
                        onToneSelected = { selectedTone = it },
                        accentColor = primaryAccent,
                        accentSoftColor = softAccent
                    )

                    Button(
                        onClick = { executeTransform() },
                        enabled = !isTransforming,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                        shape = RoundedCornerShape(16.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = primaryAccent,
                            contentColor = Color.White
                        )
                    ) {
                        if (isTransforming) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(20.dp),
                                color = Color.White,
                                strokeWidth = 2.5.dp
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = "Transforming kindly...",
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Default.AutoAwesome,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "Transform Message",
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp
                            )
                        }
                    }

                    if (!errorMessage.isNullOrBlank()) {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = Color(0xFFFFF1F2),
                            border = BorderStroke(1.dp, Color(0xFFFECDD3))
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(12.dp),
                                verticalAlignment = Alignment.Top
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Warning,
                                    contentDescription = null,
                                    tint = Color(0xFFD93848),
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(modifier = Modifier.width(8.dp))
                                Text(
                                    text = errorMessage.orEmpty(),
                                    fontSize = 12.sp,
                                    color = Color(0xFF9F1239),
                                    lineHeight = 17.sp
                                )
                            }
                        }
                    }
                }
            }

            // Transformation Result Card (User always reviews before copying or sharing)
            transformSuccess?.let { result ->
                Card(
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = KindBeanMint),
                    border = BorderStroke(1.5.dp, primaryAccent.copy(alpha = 0.55f)),
                    elevation = CardDefaults.cardElevation(defaultElevation = 2.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(
                                    imageVector = Icons.Default.CheckCircle,
                                    contentDescription = null,
                                    tint = KindBeanTeal,
                                    modifier = Modifier.size(18.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = "Kinder Version (${result.tone.label})",
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = KindBeanInk
                                )
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = Color.White,
                            border = BorderStroke(1.dp, Color(0xFFCDE7EA))
                        ) {
                            Text(
                                text = result.transformedText,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp),
                                fontSize = 15.sp,
                                color = KindBeanInk,
                                lineHeight = 22.sp
                            )
                        }

                        // Honest AI Provider Attribution Badge
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = if (result.fallbackUsed) Color(0xFFFFF7E6) else KindBeanBlueSoft
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalArrangement = Arrangement.spacedBy(3.dp)
                            ) {
                                Text(
                                    text = "Generated by: ${result.provider}",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (result.fallbackUsed) Color(0xFF8A5300) else KindBeanInk
                                )
                                if (!result.explanation.isNullOrBlank()) {
                                    Text(
                                        text = result.explanation,
                                        fontSize = 11.sp,
                                        color = KindBeanSlate,
                                        lineHeight = 15.sp
                                    )
                                }
                                if (result.fallbackUsed && !result.fallbackReason.isNullOrBlank()) {
                                    Text(
                                        text = "Note: ${result.fallbackReason}",
                                        fontSize = 11.sp,
                                        color = Color(0xFF8A5300),
                                        lineHeight = 15.sp
                                    )
                                }
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            OutlinedButton(
                                onClick = {
                                    onCopyResult(result.transformedText)
                                    scope.launch {
                                        snackbarHostState.showSnackbar("Copied kinder message to clipboard")
                                    }
                                },
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                border = BorderStroke(1.2.dp, primaryAccent)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.ContentCopy,
                                    contentDescription = null,
                                    tint = primaryAccent,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = "Copy",
                                    color = primaryAccent,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }

                            Button(
                                onClick = { onShareToWhatsApp(result.transformedText) },
                                modifier = Modifier.weight(1.4f),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = KindBeanTeal,
                                    contentColor = Color.White
                                )
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Share,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = "Share to WhatsApp",
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }

                        OutlinedButton(
                            onClick = { onShareSystemSheet(result.transformedText) },
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            border = BorderStroke(1.dp, Color(0xFFB5D6DA))
                        ) {
                            Text(
                                text = "Share via Another App",
                                color = KindBeanSlate,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Medium
                            )
                        }

                        Text(
                            text = "KindBean never sends messages automatically — you choose the chat and tap Send yourself.",
                            fontSize = 11.sp,
                            color = KindBeanSlate,
                            lineHeight = 15.sp
                        )
                    }
                }
            }

            // Keyboard Setup Card (shown in MainActivity)
            if (keyboardSetupState != null && onOpenKeyboardSettings != null && onOpenKeyboardPicker != null) {
                Card(
                    shape = RoundedCornerShape(22.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Default.Keyboard,
                                contentDescription = null,
                                tint = primaryAccent,
                                modifier = Modifier.size(20.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(
                                text = "KindBean Keyboard",
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold,
                                color = KindBeanInk
                            )
                        }

                        val statusText = when {
                            keyboardSetupState.isCurrentlySelected ->
                                "Active! Type in WhatsApp and tap the KindBean button on the keyboard whenever you want a preview."
                            keyboardSetupState.isEnabledInSystem ->
                                "Enabled in Android Settings. Tap Switch Keyboard below to start using KindBean Keyboard."
                            else ->
                                "Enable KindBean Keyboard in Android Settings to transform drafts inline — only when you tap KindBean and approve."
                        }
                        Text(
                            text = statusText,
                            fontSize = 12.sp,
                            color = KindBeanSlate,
                            lineHeight = 17.sp
                        )

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            OutlinedButton(
                                onClick = onOpenKeyboardSettings,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                border = BorderStroke(1.dp, primaryAccent)
                            ) {
                                Text(
                                    text = if (keyboardSetupState.isEnabledInSystem) "Keyboard Settings" else "1. Enable Keyboard",
                                    color = primaryAccent,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                            }

                            Button(
                                onClick = onOpenKeyboardPicker,
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(14.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = if (isPinkTheme) KindBeanPink else KindBeanTeal,
                                    contentColor = Color.White
                                )
                            ) {
                                Text(
                                    text = "2. Switch Keyboard",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }

            // Privacy Promise Card
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = Color.White,
                border = BorderStroke(1.dp, Color(0xFFCDE7EA))
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Default.Lock,
                                contentDescription = null,
                                tint = KindBeanTeal,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(
                                text = "Privacy-First Guarantee",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = KindBeanInk
                            )
                        }
                        TextButton(onClick = { showPrivacyDetailsDialog = true }) {
                            Text(
                                text = "Details",
                                color = primaryAccent,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold
                            )
                        }
                    }
                    Text(
                        text = "HTTPS only · No chat monitoring · No keystroke logging · No permanent message storage · Approval required before replacing drafts.",
                        fontSize = 11.sp,
                        color = KindBeanSlate,
                        lineHeight = 16.sp
                    )
                }
            }

            if (isShareMode && onCloseShare != null) {
                TextButton(
                    onClick = onCloseShare,
                    modifier = Modifier.align(Alignment.CenterHorizontally)
                ) {
                    Text(
                        text = "Done",
                        color = KindBeanSlate,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))
        }
    }

    if (showConsentDialog) {
        AlertDialog(
            onDismissRequest = {
                showConsentDialog = false
                pendingTransformAfterConsent = false
            },
            title = {
                Text(
                    text = PrivacyManager.CLOUD_DISCLOSURE_TITLE,
                    fontWeight = FontWeight.Bold,
                    color = KindBeanInk
                )
            },
            text = {
                Text(
                    text = PrivacyManager.CLOUD_DISCLOSURE_BODY,
                    fontSize = 13.sp,
                    color = KindBeanSlate,
                    lineHeight = 19.sp
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        privacyManager.setCloudProcessingConsent(true)
                        hasConsent = true
                        showConsentDialog = false
                        if (pendingTransformAfterConsent) {
                            pendingTransformAfterConsent = false
                            executeTransform()
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = KindBeanTeal)
                ) {
                    Text("I Understand & Allow")
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        showConsentDialog = false
                        pendingTransformAfterConsent = false
                    }
                ) {
                    Text("Not Now", color = KindBeanSlate)
                }
            }
        )
    }

    if (showPrivacyDetailsDialog) {
        AlertDialog(
            onDismissRequest = { showPrivacyDetailsDialog = false },
            title = {
                Text(
                    text = PrivacyManager.CLOUD_DISCLOSURE_TITLE,
                    fontWeight = FontWeight.Bold,
                    color = KindBeanInk
                )
            },
            text = {
                Text(
                    text = "${PrivacyManager.CLOUD_DISCLOSURE_BODY}\n\n" +
                        "Cloud processing consent: ${if (hasConsent) "Enabled" else "Not granted yet"}\n" +
                        "Backend endpoint: ${NetworkConfig.DEFAULT_BASE_URL}",
                    fontSize = 13.sp,
                    color = KindBeanSlate,
                    lineHeight = 19.sp
                )
            },
            confirmButton = {
                Button(
                    onClick = { showPrivacyDetailsDialog = false },
                    colors = ButtonDefaults.buttonColors(containerColor = KindBeanTeal)
                ) {
                    Text("Close")
                }
            },
            dismissButton = {
                if (hasConsent) {
                    TextButton(
                        onClick = {
                            privacyManager.setCloudProcessingConsent(false)
                            hasConsent = false
                            showPrivacyDetailsDialog = false
                        }
                    ) {
                        Text("Revoke Consent", color = Color(0xFFD93848))
                    }
                }
            }
        )
    }
}
