# KindBean Everywhere — Android Edition

Native Kotlin Android integration for **KindBean 3.0** (`https://kindbean-ai-1.onrender.com`) that helps users soften WhatsApp messages via:
1. **Android Share Integration** (`ShareActivity`) — share any text from WhatsApp into KindBean, choose a tone, review, copy, and share back.
2. **KindBean Keyboard** (`KeyboardService`) — a full QWERTY/Numbers Android keyboard with a **KindBean Transform** button that previews a kinder rewrite and replaces the draft only after explicit approval.

---

## 1. Prerequisites & Android Studio Setup

- **Android Studio**: Ladybug (2024.2.1) or newer (Meerkat / Narwhal supported).
- **JDK**: Java 17 (bundled JetBrains Runtime in Android Studio works out of the box).
- **Android SDK**:
  - Compile SDK: **API 35 (Android 15)**
  - Target SDK: **API 35**
  - Min SDK: **API 24 (Android 7.0)**
- **Gradle**: `8.9` with Android Gradle Plugin `8.7.3` and Kotlin `2.0.21`.

### Opening the Project in Android Studio

1. Clone or pull the KindBean 3.0 repository (`https://github.com/tayebilubaina-design/Kindbean-AI`).
2. In Android Studio, choose **File → Open…** and select the subfolder:
   ```
   android/KindBeanEverywhere
   ```
3. Wait for Gradle Sync to download dependencies (`compose-bom`, `okhttp`, `kotlinx-coroutines`, `junit`, `mockwebserver`).
4. Verify **Settings → Build, Execution, Deployment → Build Tools → Gradle → Gradle JDK** is set to **JDK 17**.

> **Backend URL**: Configured in `app/build.gradle.kts` via `BuildConfig.KINDBEAN_BASE_URL = "https://kindbean-ai-1.onrender.com"`. No API keys or secrets are stored in the Android app.

---

## 2. Building the APK

### Option A — Inside Android Studio
- **Debug APK**: **Build → Build Bundle(s) / APK(s) → Build APK(s)**
  Output: `app/build/outputs/apk/debug/app-debug.apk`
- **Signed Release APK**: **Build → Generate Signed App Bundle / APK → APK** (create/select your upload keystore).

### Option B — Command Line (from `android/KindBeanEverywhere/`)
If Gradle is installed (or after generating the wrapper JAR in Android Studio via `gradle wrapper`):

```bash
# Run JVM unit tests
./gradlew testDebugUnitTest

# Build debug APK
./gradlew assembleDebug

# Run Android instrumentation tests on a connected device/emulator
./gradlew connectedDebugAndroidTest
```

---

## 3. Installing on an Android Device

1. Enable **Developer Options** and **USB Debugging** on your Android phone.
2. Connect via USB (or transfer `app-debug.apk` and allow installation from your file manager).
3. From Android Studio, click **Run ▶** targeting your device, or via `adb`:
   ```bash
   adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```

---

## 4. Using KindBean Everywhere with WhatsApp

### A. Share Integration (Zero Keyboard Setup Needed)
1. In WhatsApp, select/copy or long-press a message → tap **Share** (or highlight draft text → **KindBean Transform**).
2. Choose **Transform with KindBean**.
3. Review the original message, pick one of the 5 tones (**Friendly**, **Respectful**, **Empathetic**, **Calm**, **Professional**), and tap **Transform Message**.
4. Review the result and the honest AI provider badge.
5. Tap **Copy** or **Share to WhatsApp** (WhatsApp opens so you choose the chat and tap Send manually).

### B. KindBean Keyboard
1. Open **KindBean Everywhere** on your phone.
2. Tap **1. Enable Keyboard** → turn on **KindBean Keyboard** in Android Settings.
3. Tap **2. Switch Keyboard** → select **KindBean Keyboard**.
4. Open WhatsApp, type your draft normally, then tap **KindBean Transform** at the top of the keyboard.
5. Choose a tone → inspect the preview → tap **Approve & Replace** (or **Keep Original** to cancel).
6. Tap WhatsApp's send button yourself whenever you're ready.

---

## 5. Backend Contract (`POST /api/mobile/transform`)

Request:
```json
{
  "text": "Why haven't you finished your slides?!",
  "tone": "empathetic",
  "feature": "kindbean_message_transform"
}
```

Response:
```json
{
  "success": true,
  "transformedText": "Hey, I know things have been busy—could we check in on the slides together?",
  "tone": "empathetic",
  "provider": "Google Gemini (gemini-4-hydrogen)",
  "providerKey": "gemini",
  "fallbackUsed": false,
  "explanation": "Softened urgency while keeping your request clear."
}
```

When Gemini is unavailable or quota-exhausted, the backend automatically falls back to KindBean Smart Rules and truthfully sets `"provider": "KindBean Smart Rules (Fallback)"` and `"fallbackUsed": true`.

---

## 6. Included Test Suites

- `app/src/test/java/com/kindbean/everywhere/AiClientTest.kt` — All 5 tones, JSON contract, Gemini & Smart Rules honesty, 429 quota, 503 backend down, empty response, timeout, offline, invalid message, safety block, health status.
- `app/src/test/java/com/kindbean/everywhere/PrivacyManagerTest.kt` — Password/PIN/OTP/sensitive field blocking, HTTPS enforcement, consent gate, length validation.
- `app/src/test/java/com/kindbean/everywhere/KeyboardDraftControllerTest.kt` — Typing (letters/Shift/Numbers/Space/Backspace/Enter), zero network keystroke capture, full-draft & selection-only replacement only on approval, cancel preservation, error preservation, password-field blocking.
- `app/src/androidTest/java/com/kindbean/everywhere/KindBeanAndroidTest.kt` — App startup, Share intent reception, empty share safety, WhatsApp outbound share intent without auto-send.
