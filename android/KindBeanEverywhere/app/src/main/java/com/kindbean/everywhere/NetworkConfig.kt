package com.kindbean.everywhere

import java.net.URI

/**
 * Central HTTPS network configuration for KindBean Everywhere.
 *
 * Security guarantees:
 * - Zero API keys or provider secrets are ever stored in this client or APK.
 * - Production endpoints must strictly use HTTPS.
 * - Defaults to the existing KindBean 3.0 backend deployment.
 */
object NetworkConfig {
    const val DEFAULT_BASE_URL: String = BuildConfig.KINDBEAN_BASE_URL
    const val MOBILE_TRANSFORM_PATH: String = "/api/mobile/transform"
    const val HEALTH_PATH: String = "/api/health"
    const val FEATURE_NAME: String = "kindbean_message_transform"

    const val CONNECT_TIMEOUT_SECONDS: Long = 15L
    const val READ_TIMEOUT_SECONDS: Long = 25L
    const val WRITE_TIMEOUT_SECONDS: Long = 15L

    const val MAX_MESSAGE_LENGTH: Int = 2000

    /**
     * Validates that a backend base URL uses HTTPS (unless explicitly relaxed for local unit tests).
     */
    fun normalizeAndValidateBaseUrl(
        rawUrl: String,
        allowLoopbackHttpForTests: Boolean = false
    ): String {
        val trimmed = rawUrl.trim().trimEnd('/')
        require(trimmed.isNotEmpty()) { "Backend URL cannot be empty." }

        val uri = try {
            URI(trimmed)
        } catch (ex: Exception) {
            throw IllegalArgumentException("Invalid backend URL format.", ex)
        }

        val scheme = uri.scheme?.lowercase() ?: ""
        val host = uri.host?.lowercase() ?: ""
        require(host.isNotEmpty()) { "Backend URL must include a valid host." }

        val isLoopback = host == "localhost" || host == "127.0.0.1"
        if (scheme != "https") {
            if (!(allowLoopbackHttpForTests && scheme == "http" && isLoopback)) {
                throw IllegalArgumentException("KindBean Everywhere requires an HTTPS backend URL.")
            }
        }
        return trimmed
    }

    fun buildTransformUrl(
        baseUrl: String = DEFAULT_BASE_URL,
        allowLoopbackHttpForTests: Boolean = false
    ): String {
        val normalized = normalizeAndValidateBaseUrl(baseUrl, allowLoopbackHttpForTests)
        return "$normalized$MOBILE_TRANSFORM_PATH"
    }

    fun buildHealthUrl(
        baseUrl: String = DEFAULT_BASE_URL,
        allowLoopbackHttpForTests: Boolean = false
    ): String {
        val normalized = normalizeAndValidateBaseUrl(baseUrl, allowLoopbackHttpForTests)
        return "$normalized$HEALTH_PATH"
    }
}
