# KindBean Everywhere (Android) — Privacy & Security Policy

KindBean Everywhere is designed to help users write kinder, calmer WhatsApp messages while keeping every message strictly under the user's control.

## Core Privacy Guarantees

1. **Deliberate Submission Only**
   - Text is sent to KindBean's backend **only** when the user explicitly taps **Transform** (in the app or Share sheet) or taps **KindBean Transform → Tone** on KindBean Keyboard.
   - Regular typing on KindBean Keyboard is never buffered, logged, analyzed, or transmitted.

2. **No WhatsApp Monitoring or Chat History Collection**
   - KindBean Everywhere does **not** request `AccessibilityService`, `NotificationListenerService`, `READ_SMS`, `READ_CONTACTS`, or overlay permissions.
   - Only `INTERNET` and `ACCESS_NETWORK_STATE` permissions are declared in `AndroidManifest.xml`.

3. **Zero Permanent Storage of Messages**
   - Original messages and transformed results live strictly in volatile UI memory and are discarded when dismissed or closed.
   - `android:allowBackup="false"` prevents Android Auto Backup from copying app preferences.
   - `POST /api/mobile/transform` responds with `Cache-Control: no-store` and never writes user message contents to SQLite or server logs. Only anonymous aggregate latency/provider counts are recorded for reliability monitoring.

4. **Strict Approval Before Sending or Replacing**
   - **Share Integration**: Never auto-sends messages. Users review the transformed result, tap **Copy** or **Share to WhatsApp**, choose a chat manually, and tap Send themselves.
   - **KindBean Keyboard**: Displays a preview above the keys first. The host text field is updated **only** after the user explicitly taps **Approve & Replace**. Tapping **Keep Original** or encountering any error leaves the original draft untouched.

5. **Sensitive Input Protection**
   - `PrivacyManager.isSensitiveEditor()` automatically pauses KindBean on passwords, visible passwords, web passwords, PINs, numeric OTP/verification fields, phone numbers, email fields, and fields with sensitive hints (`password`, `pin`, `otp`, `cvv`, `card number`, `bank`).

6. **Transport Security & Zero Embedded Secrets**
   - All network requests use encrypted **HTTPS** (`android:usesCleartextTraffic="false"` and `network_security_config.xml` + `NetworkConfig` validation).
   - No Gemini API keys or server secrets are stored in the APK. All AI orchestration stays on KindBean's backend (`https://kindbean-ai-1.onrender.com`).

7. **Honest AI Attribution**
   - Every transformed message displays the exact engine that generated it (`Google Gemini` vs `KindBean Smart Rules (Fallback)`). KindBean never pretends a cloud LLM answered when Smart Rules was used.
