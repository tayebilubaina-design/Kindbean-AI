package com.kindbean.everywhere

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.util.concurrent.TimeUnit

data class TransformSuccess(
    val transformedText: String,
    val tone: TransformationTone,
    val provider: String,
    val providerKey: String,
    val fallbackUsed: Boolean,
    val fallbackReason: String? = null,
    val explanation: String? = null
)

enum class AiErrorKind {
    OFFLINE,
    TIMEOUT,
    BACKEND_UNAVAILABLE,
    QUOTA_EXHAUSTED,
    INVALID_MESSAGE,
    SAFETY_BLOCKED,
    EMPTY_RESPONSE,
    AI_PROVIDER_UNAVAILABLE,
    UNKNOWN
}

sealed class TransformResult {
    data class Success(val data: TransformSuccess) : TransformResult()
    data class Error(
        val kind: AiErrorKind,
        val message: String,
        val provider: String? = null
    ) : TransformResult()
}

data class ConnectionHealth(
    val reachable: Boolean,
    val geminiReady: Boolean,
    val geminiConfigured: Boolean,
    val geminiModel: String,
    val statusHeadline: String,
    val statusDetail: String
)

/**
 * HTTPS client connecting KindBean Everywhere Android to the existing KindBean 3.0 backend.
 *
 * - Never embeds API keys in the APK.
 * - Never logs user message contents.
 * - Reports the exact provider returned by the backend (never fakes AI attribution).
 */
class AiClient(
    private val baseUrl: String = NetworkConfig.DEFAULT_BASE_URL,
    private val allowLoopbackHttpForTests: Boolean = false,
    private val httpClient: OkHttpClient = defaultHttpClient()
) {

    suspend fun checkConnectionStatus(): ConnectionHealth = withContext(Dispatchers.IO) {
        val url = try {
            NetworkConfig.buildHealthUrl(baseUrl, allowLoopbackHttpForTests)
        } catch (ex: IllegalArgumentException) {
            return@withContext ConnectionHealth(
                reachable = false,
                geminiReady = false,
                geminiConfigured = false,
                geminiModel = "",
                statusHeadline = "Invalid Server URL",
                statusDetail = ex.message ?: "HTTPS server URL required."
            )
        }

        val request = Request.Builder()
            .url(url)
            .get()
            .header("Accept", "application/json")
            .header("Cache-Control", "no-store")
            .build()

        try {
            httpClient.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    return@withContext ConnectionHealth(
                        reachable = false,
                        geminiReady = false,
                        geminiConfigured = false,
                        geminiModel = "",
                        statusHeadline = "KindBean Server Unavailable (${response.code})",
                        statusDetail = "Backend returned HTTP ${response.code}. Please try again shortly."
                    )
                }

                val rawBody = response.body?.string().orEmpty()
                val json = JSONObject(rawBody)
                val geminiConfigured = json.optBoolean("geminiAvailable", false)
                val geminiReady = json.optBoolean("geminiApiReady", false)
                val geminiModel = json.optString("geminiModel", "")
                val cooldownSec = json.optInt("geminiCooldownRemainingSec", 0)

                val (headline, detail) = when {
                    geminiReady ->
                        "Connected · Gemini Primary Ready" to
                            "Using KindBean Server (${geminiModel.ifBlank { "Gemini" }}) with Smart Rules backup."
                    geminiConfigured && cooldownSec > 0 ->
                        "Connected · Smart Rules Backup Active" to
                            "Gemini quota/rate cooldown active (${cooldownSec}s). Transformations use KindBean Smart Rules."
                    else ->
                        "Connected · Smart Rules Backup Active" to
                            "KindBean Server is online. Transformations currently use KindBean Smart Rules."
                }

                ConnectionHealth(
                    reachable = true,
                    geminiReady = geminiReady,
                    geminiConfigured = geminiConfigured,
                    geminiModel = geminiModel,
                    statusHeadline = headline,
                    statusDetail = detail
                )
            }
        } catch (ex: UnknownHostException) {
            ConnectionHealth(
                reachable = false,
                geminiReady = false,
                geminiConfigured = false,
                geminiModel = "",
                statusHeadline = "Offline · No Internet",
                statusDetail = "Connect to Wi-Fi or mobile data to reach KindBean."
            )
        } catch (ex: SocketTimeoutException) {
            ConnectionHealth(
                reachable = false,
                geminiReady = false,
                geminiConfigured = false,
                geminiModel = "",
                statusHeadline = "Connection Timed Out",
                statusDetail = "KindBean server is waking up or slow to respond. Tap Refresh in a moment."
            )
        } catch (ex: IOException) {
            ConnectionHealth(
                reachable = false,
                geminiReady = false,
                geminiConfigured = false,
                geminiModel = "",
                statusHeadline = "Backend Unreachable",
                statusDetail = "Could not connect to KindBean server right now."
            )
        } catch (ex: Exception) {
            ConnectionHealth(
                reachable = false,
                geminiReady = false,
                geminiConfigured = false,
                geminiModel = "",
                statusHeadline = "Status Check Failed",
                statusDetail = "Unexpected response from KindBean server."
            )
        }
    }

    suspend fun transformMessage(
        originalText: String,
        tone: TransformationTone
    ): TransformResult = withContext(Dispatchers.IO) {
        val validationError = PrivacyManager.validateMessageForTransform(originalText)
        if (validationError != null) {
            return@withContext TransformResult.Error(
                kind = AiErrorKind.INVALID_MESSAGE,
                message = validationError
            )
        }

        val url = try {
            NetworkConfig.buildTransformUrl(baseUrl, allowLoopbackHttpForTests)
        } catch (ex: IllegalArgumentException) {
            return@withContext TransformResult.Error(
                kind = AiErrorKind.BACKEND_UNAVAILABLE,
                message = ex.message ?: "Invalid HTTPS server configuration."
            )
        }

        val payload = JSONObject().apply {
            put("text", originalText.trim())
            put("tone", tone.apiValue)
            put("feature", NetworkConfig.FEATURE_NAME)
        }

        val request = Request.Builder()
            .url(url)
            .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
            .header("Accept", "application/json")
            .header("Cache-Control", "no-store")
            .build()

        try {
            httpClient.newCall(request).execute().use { response ->
                val rawBody = response.body?.string().orEmpty()
                val json = try {
                    if (rawBody.isNotBlank()) JSONObject(rawBody) else null
                } catch (_: Exception) {
                    null
                }

                if (!response.isSuccessful) {
                    val serverError = json?.optString("error")?.takeIf { it.isNotBlank() }
                    val errorCode = json?.optString("errorCode").orEmpty()
                    val kind = when {
                        response.code == 400 || errorCode == "INVALID_MESSAGE" || errorCode == "INVALID_TONE" ->
                            AiErrorKind.INVALID_MESSAGE
                        response.code == 429 || errorCode == "QUOTA_EXCEEDED" || errorCode == "RATE_LIMITED" ->
                            AiErrorKind.QUOTA_EXHAUSTED
                        response.code in 500..599 ->
                            AiErrorKind.BACKEND_UNAVAILABLE
                        else ->
                            AiErrorKind.AI_PROVIDER_UNAVAILABLE
                    }
                    val fallbackMsg = when (kind) {
                        AiErrorKind.QUOTA_EXHAUSTED ->
                            "AI quota is temporarily exhausted. Your original message was kept safe."
                        AiErrorKind.BACKEND_UNAVAILABLE ->
                            "KindBean server is temporarily unavailable (HTTP ${response.code}). Your original message was kept safe."
                        AiErrorKind.INVALID_MESSAGE ->
                            "The message could not be validated. Please check your text and try again."
                        else ->
                            "KindBean AI could not process your request right now (HTTP ${response.code})."
                    }
                    return@withContext TransformResult.Error(
                        kind = kind,
                        message = serverError ?: fallbackMsg
                    )
                }

                if (json == null) {
                    return@withContext TransformResult.Error(
                        kind = AiErrorKind.EMPTY_RESPONSE,
                        message = "KindBean returned an empty response. Your original message is unchanged."
                    )
                }

                val success = json.optBoolean("success", false)
                val safetyBlocked = json.optBoolean("safetyBlocked", false)
                if (!success || safetyBlocked) {
                    val errText = json.optString("error")
                        .ifBlank { "KindBean could not transform this message right now." }
                    val errKind = if (safetyBlocked || json.optString("errorCode") == "SAFETY_BLOCKED") {
                        AiErrorKind.SAFETY_BLOCKED
                    } else {
                        AiErrorKind.AI_PROVIDER_UNAVAILABLE
                    }
                    return@withContext TransformResult.Error(
                        kind = errKind,
                        message = errText,
                        provider = json.optString("provider").takeIf { it.isNotBlank() }
                    )
                }

                val transformedText = json.optString("transformedText", "").trim()
                if (transformedText.isEmpty()) {
                    return@withContext TransformResult.Error(
                        kind = AiErrorKind.EMPTY_RESPONSE,
                        message = "KindBean returned an empty transformation. Your original message is unchanged."
                    )
                }

                val provider = json.optString("provider", "Unknown Provider").trim()
                val providerKey = json.optString("providerKey", "unknown").trim()
                val fallbackUsed = json.optBoolean("fallbackUsed", false)
                val fallbackReason = json.optString("fallbackReason").takeIf { it.isNotBlank() }
                val explanation = json.optString("explanation").takeIf { it.isNotBlank() }
                val resolvedTone = TransformationTone.fromApiValue(json.optString("tone", tone.apiValue))

                TransformResult.Success(
                    TransformSuccess(
                        transformedText = transformedText,
                        tone = resolvedTone,
                        provider = provider,
                        providerKey = providerKey,
                        fallbackUsed = fallbackUsed,
                        fallbackReason = fallbackReason,
                        explanation = explanation
                    )
                )
            }
        } catch (_: UnknownHostException) {
            TransformResult.Error(
                kind = AiErrorKind.OFFLINE,
                message = "No internet connection. Connect to Wi-Fi or mobile data and try again — your original message is preserved."
            )
        } catch (_: ConnectException) {
            TransformResult.Error(
                kind = AiErrorKind.BACKEND_UNAVAILABLE,
                message = "Could not connect to KindBean server. Your original message is preserved."
            )
        } catch (_: SocketTimeoutException) {
            TransformResult.Error(
                kind = AiErrorKind.TIMEOUT,
                message = "The request timed out while waiting for KindBean. Please try again — your original message is preserved."
            )
        } catch (_: IOException) {
            TransformResult.Error(
                kind = AiErrorKind.BACKEND_UNAVAILABLE,
                message = "Network error while contacting KindBean. Your original message is preserved."
            )
        } catch (_: Exception) {
            TransformResult.Error(
                kind = AiErrorKind.UNKNOWN,
                message = "Something unexpected happened. Your original message is preserved."
            )
        }
    }

    companion object {
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

        fun defaultHttpClient(): OkHttpClient {
            return OkHttpClient.Builder()
                .connectTimeout(NetworkConfig.CONNECT_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                .readTimeout(NetworkConfig.READ_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                .writeTimeout(NetworkConfig.WRITE_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                .retryOnConnectionFailure(true)
                .build()
        }
    }
}
