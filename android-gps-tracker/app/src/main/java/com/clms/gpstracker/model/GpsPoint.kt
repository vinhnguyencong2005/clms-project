package com.clms.gpstracker.model

import org.json.JSONObject
import java.util.Locale

/**
 * Represents a single GPS telemetry sample collected from the child's device.
 * Includes monotonic sequenceNumber (for S4 out-of-order protection), accuracy (SR2),
 * batteryPercent (SR1), and UTC timestamp (S1).
 */
data class GpsPoint(
    val deviceId: String,
    val sequenceNumber: Long,
    val latitude: Double,
    val longitude: Double,
    val accuracyMeters: Float,
    val altitudeMeters: Double,
    val speedMps: Float,
    val provider: String,
    val batteryPercent: Int,
    val samplingIntervalSec: Int,
    val timestampUtc: String
) {
    /** Formats this reading as a single CSV row matching [CSV_HEADER]. */
    fun toCsvRow(): String {
        val safeDevice = deviceId.replace(",", "_")
        val safeProvider = provider.replace(",", "_")
        return String.format(
            Locale.US,
            "%s,%d,%s,%.6f,%.6f,%.2f,%.2f,%.2f,%s,%d,%d",
            safeDevice,
            sequenceNumber,
            timestampUtc,
            latitude,
            longitude,
            accuracyMeters,
            altitudeMeters,
            speedMps,
            safeProvider,
            batteryPercent,
            samplingIntervalSec
        )
    }

    /** Serializes this reading as JSON for CLMS backend ingestion. */
    fun toJsonString(): String {
        return JSONObject().apply {
            put("deviceId", deviceId)
            put("sequenceNumber", sequenceNumber)
            put("timestampUtc", timestampUtc)
            put("latitude", latitude)
            put("longitude", longitude)
            put("accuracyMeters", accuracyMeters.toDouble())
            put("altitudeMeters", altitudeMeters)
            put("speedMps", speedMps.toDouble())
            put("provider", provider)
            put("batteryPercent", batteryPercent)
            put("lowBattery", batteryPercent in 0 until 20)
            put("samplingIntervalSec", samplingIntervalSec)
        }.toString()
    }

    /** Formats a compact one-line summary for the in-app live log view. */
    fun toLogLine(): String {
        val shortTime = timestampUtc.substringAfter('T').removeSuffix("Z").take(8)
        return String.format(
            Locale.US,
            "#%d [%s] %.5f, %.5f (±%.1fm, %s, %d%%, %ds)",
            sequenceNumber,
            shortTime,
            latitude,
            longitude,
            accuracyMeters,
            provider,
            batteryPercent,
            samplingIntervalSec
        )
    }

    companion object {
        const val CSV_HEADER =
            "device_id,sequence_number,timestamp_utc,latitude,longitude,accuracy_m,altitude_m,speed_mps,provider,battery_pct,interval_sec"
    }
}
