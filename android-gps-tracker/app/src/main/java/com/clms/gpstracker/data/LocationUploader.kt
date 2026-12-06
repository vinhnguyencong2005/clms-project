package com.clms.gpstracker.data

import com.clms.gpstracker.model.GpsPoint
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

/**
 * Sends GPS telemetry JSON payloads to a configured CLMS HTTP endpoint.
 * Buffers unsent items via [GpsLogStore] when the server is unreachable, and parses
 * optional server edge-proximity directives from HTTP 2xx JSON responses.
 */
object LocationUploader {

    private const val TIMEOUT_MS = 5000

    data class UploadOutcome(
        val pendingCount: Int,
        val statusMessage: String,
        val serverNearEdge: Boolean? = null,
        val serverIntervalSec: Int? = null
    )

    private data class PostResult(
        val success: Boolean,
        val detail: String,
        val serverNearEdge: Boolean? = null,
        val serverIntervalSec: Int? = null
    )

    /**
     * Attempts to flush any previously buffered payloads followed by [point].
     * Any payloads that fail to send remain in the local queue.
     */
    fun sendOrBuffer(
        point: GpsPoint,
        serverUrl: String,
        logStore: GpsLogStore
    ): UploadOutcome {
        val trimmedUrl = serverUrl.trim()
        if (trimmedUrl.isEmpty()) {
            return UploadOutcome(
                pendingCount = logStore.getPendingCount(),
                statusMessage = "Server stream: URL is empty"
            )
        }

        val queued = logStore.peekAllPending()
        val currentJson = point.toJsonString()
        val batch = queued + currentJson
        var latestNearEdge: Boolean? = null
        var latestIntervalSec: Int? = null

        for (index in batch.indices) {
            val payload = batch[index]
            val result = postJson(trimmedUrl, point.deviceId, payload)
            if (!result.success) {
                val remaining = batch.drop(index)
                val pending = logStore.replacePending(remaining)
                return UploadOutcome(
                    pendingCount = pending,
                    statusMessage = "Offline - buffered ($pending pending): ${result.detail}",
                    serverNearEdge = latestNearEdge,
                    serverIntervalSec = latestIntervalSec
                )
            }
            if (result.serverNearEdge != null) {
                latestNearEdge = result.serverNearEdge
            }
            if (result.serverIntervalSec != null) {
                latestIntervalSec = result.serverIntervalSec
            }
        }

        val pending = logStore.replacePending(emptyList())
        val edgeSuffix = when {
            latestNearEdge == true -> " • Server: Near Edge (2s)"
            latestIntervalSec != null -> " • Server: ${latestIntervalSec}s"
            else -> ""
        }
        return UploadOutcome(
            pendingCount = pending,
            statusMessage = "Streamed #${point.sequenceNumber} (HTTP 2xx OK)$edgeSuffix",
            serverNearEdge = latestNearEdge,
            serverIntervalSec = latestIntervalSec
        )
    }

    private fun postJson(
        serverUrl: String,
        deviceId: String,
        jsonPayload: String
    ): PostResult {
        var connection: HttpURLConnection? = null
        return try {
            val url = URL(serverUrl)
            connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = TIMEOUT_MS
                readTimeout = TIMEOUT_MS
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("X-Device-Id", deviceId)
            }

            OutputStreamWriter(connection.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(jsonPayload)
                writer.flush()
            }

            val code = connection.responseCode
            if (code in 200..299) {
                val body = runCatching {
                    connection.inputStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
                }.getOrNull().orEmpty()
                val (nearEdge, intervalSec) = parseServerDirectives(body)
                PostResult(
                    success = true,
                    detail = "HTTP $code",
                    serverNearEdge = nearEdge,
                    serverIntervalSec = intervalSec
                )
            } else {
                PostResult(success = false, detail = "HTTP $code")
            }
        } catch (e: Exception) {
            PostResult(
                success = false,
                detail = e.javaClass.simpleName + ": " + (e.message ?: "network error")
            )
        } finally {
            connection?.disconnect()
        }
    }

    /**
     * Parses edge-proximity and parent-configured interval directives from an HTTP 2xx JSON body.
     */
    internal fun parseServerDirectives(body: String): Pair<Boolean?, Int?> {
        val trimmed = body.trim()
        if (!trimmed.startsWith("{")) return null to null
        return try {
            val json = JSONObject(trimmed)
            val intervalSec = if (json.has("samplingIntervalSec")) {
                json.optInt("samplingIntervalSec", -1).takeIf { it in 2..60 }
            } else {
                null
            }
            val nearEdge = when {
                json.has("nearEdge") -> json.optBoolean("nearEdge")
                json.has("zoneStatus") -> {
                    when (json.optString("zoneStatus").uppercase()) {
                        "NEAR_EDGE", "OUTSIDE" -> true
                        "SAFE", "INSIDE" -> false
                        else -> null
                    }
                }
                intervalSec != null -> intervalSec == 2
                else -> null
            }
            nearEdge to intervalSec
        } catch (_: Exception) {
            null to null
        }
    }
}
