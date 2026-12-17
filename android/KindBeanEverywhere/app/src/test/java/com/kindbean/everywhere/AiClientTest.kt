package com.kindbean.everywhere

import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.util.concurrent.TimeUnit

class AiClientTest {

    private lateinit var server: MockWebServer
    private lateinit var client: AiClient

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        val okHttp = OkHttpClient.Builder()
            .connectTimeout(2, TimeUnit.SECONDS)
            .readTimeout(2, TimeUnit.SECONDS)
            .writeTimeout(2, TimeUnit.SECONDS)
            .build()
        client = AiClient(
            baseUrl = server.url("/").toString().trimEnd('/'),
            allowLoopbackHttpForTests = true,
            httpClient = okHttp
        )
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun transformAllFiveTonesSendsExactContractAndParsesProvider() = runTest {
        for (tone in TransformationTone.entries) {
            val responseJson = JSONObject().apply {
                put("success", true)
                put("transformedText", "Kinder version (${tone.label})")
                put("tone", tone.apiValue)
                put("provider", "Google Gemini (gemini-4-hydrogen)")
                put("providerKey", "gemini")
                put("fallbackUsed", false)
                put("explanation", "Softened tone while preserving meaning.")
            }
            server.enqueue(
                MockResponse()
                    .setResponseCode(200)
                    .setHeader("Content-Type", "application/json")
                    .setBody(responseJson.toString())
            )

            val result = client.transformMessage("Why haven't you finished your slides?!", tone)
            assertTrue("Expected success for ${tone.label}", result is TransformResult.Success)
            val data = (result as TransformResult.Success).data
            assertEquals("Kinder version (${tone.label})", data.transformedText)
            assertEquals(tone, data.tone)
            assertEquals("Google Gemini (gemini-4-hydrogen)", data.provider)
            assertFalse(data.fallbackUsed)

            val recorded = server.takeRequest()
            assertEquals("/api/mobile/transform", recorded.path)
            assertEquals("POST", recorded.method)
            val sentBody = JSONObject(recorded.body.readUtf8())
            assertEquals("Why haven't you finished your slides?!", sentBody.getString("text"))
            assertEquals(tone.apiValue, sentBody.getString("tone"))
            assertEquals("kindbean_message_transform", sentBody.getString("feature"))
        }
    }

    @Test
    fun reportsSmartRulesFallbackHonestlyWhenGeminiUnavailable() = runTest {
        val responseJson = JSONObject().apply {
            put("success", true)
            put("transformedText", "Hey, could we check in on our slides together?")
            put("tone", "calm")
            put("provider", "KindBean Smart Rules (Fallback)")
            put("providerKey", "smart_rules")
            put("fallbackUsed", true)
            put("fallbackReason", "Gemini quota exhausted.")
        }
        server.enqueue(MockResponse().setResponseCode(200).setBody(responseJson.toString()))

        val result = client.transformMessage("Do your slides now!!", TransformationTone.CALM)
        assertTrue(result is TransformResult.Success)
        val data = (result as TransformResult.Success).data
        assertEquals("KindBean Smart Rules (Fallback)", data.provider)
        assertTrue(data.fallbackUsed)
        assertEquals("Gemini quota exhausted.", data.fallbackReason)
    }

    @Test
    fun handlesQuotaExhausted429Gracefully() = runTest {
        server.enqueue(
            MockResponse()
                .setResponseCode(429)
                .setBody("""{"success":false,"errorCode":"QUOTA_EXCEEDED","error":"Gemini quota exhausted."}""")
        )

        val result = client.transformMessage("Stop ignoring me!", TransformationTone.RESPECTFUL)
        assertTrue(result is TransformResult.Error)
        val error = result as TransformResult.Error
        assertEquals(AiErrorKind.QUOTA_EXHAUSTED, error.kind)
    }

    @Test
    fun handlesBackendUnavailable503Gracefully() = runTest {
        server.enqueue(MockResponse().setResponseCode(503).setBody("""{"error":"Server busy"}"""))

        val result = client.transformMessage("You never listen.", TransformationTone.EMPATHETIC)
        assertTrue(result is TransformResult.Error)
        assertEquals(AiErrorKind.BACKEND_UNAVAILABLE, (result as TransformResult.Error).kind)
    }

    @Test
    fun handlesEmptyResponseGracefully() = runTest {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"success":true,"transformedText":"   ","provider":"Google Gemini"}""")
        )

        val result = client.transformMessage("That was rude.", TransformationTone.FRIENDLY)
        assertTrue(result is TransformResult.Error)
        assertEquals(AiErrorKind.EMPTY_RESPONSE, (result as TransformResult.Error).kind)
    }

    @Test
    fun handlesTimeoutWithoutCrashing() = runTest {
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))

        val result = client.transformMessage("Why are you late?", TransformationTone.CALM)
        assertTrue(result is TransformResult.Error)
        assertEquals(AiErrorKind.TIMEOUT, (result as TransformResult.Error).kind)
    }

    @Test
    fun handlesOfflineUnreachableHost() = runTest {
        val offlineClient = AiClient(
            baseUrl = "https://nonexistent.kindbean.invalid",
            allowLoopbackHttpForTests = false
        )
        val result = offlineClient.transformMessage("Hello there", TransformationTone.FRIENDLY)
        assertTrue(result is TransformResult.Error)
        val kind = (result as TransformResult.Error).kind
        assertTrue(kind == AiErrorKind.OFFLINE || kind == AiErrorKind.BACKEND_UNAVAILABLE)
    }

    @Test
    fun rejectsEmptyMessageBeforeNetworkCall() = runTest {
        val result = client.transformMessage("   ", TransformationTone.EMPATHETIC)
        assertTrue(result is TransformResult.Error)
        assertEquals(AiErrorKind.INVALID_MESSAGE, (result as TransformResult.Error).kind)
        assertEquals(0, server.requestCount)
    }

    @Test
    fun handlesSafetyBlockedResponse() = runTest {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"success":false,"safetyBlocked":true,"errorCode":"SAFETY_BLOCKED","provider":"KindSafety Engine","error":"Please talk with a trusted adult."}""")
        )
        val result = client.transformMessage("Sensitive test input", TransformationTone.CALM)
        assertTrue(result is TransformResult.Error)
        assertEquals(AiErrorKind.SAFETY_BLOCKED, (result as TransformResult.Error).kind)
    }

    @Test
    fun healthCheckReportsReachableStatus() = runTest {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"status":"ok","geminiAvailable":true,"geminiApiReady":false,"geminiModel":"gemini-4-hydrogen","geminiCooldownRemainingSec":120}""")
        )
        val health = client.checkConnectionStatus()
        assertTrue(health.reachable)
        assertTrue(health.geminiConfigured)
        assertFalse(health.geminiReady)
        assertTrue(health.statusHeadline.contains("Smart Rules"))
    }
}
