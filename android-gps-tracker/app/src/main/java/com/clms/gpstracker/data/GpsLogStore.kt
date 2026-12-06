package com.clms.gpstracker.data

import android.content.Context
import com.clms.gpstracker.model.GpsPoint
import java.io.File

/**
 * Thread-safe local persistence for collected GPS points:
 * 1) `gps_logs/gps_session.csv` for exportable session logs.
 * 2) `gps_logs/pending_upload.jsonl` for offline buffering when server streaming fails.
 */
class GpsLogStore(context: Context) {

    private val logsDir = File(context.filesDir, "gps_logs").apply { mkdirs() }
    private val csvFile = File(logsDir, "gps_session.csv")
    private val pendingFile = File(logsDir, "pending_upload.jsonl")
    private val lock = Any()

    /** Appends [point] to the CSV file, creating the header if needed. */
    fun appendPoint(point: GpsPoint): Int = synchronized(lock) {
        if (!csvFile.exists() || csvFile.length() == 0L) {
            csvFile.writeText(GpsPoint.CSV_HEADER + "\n")
        }
        csvFile.appendText(point.toCsvRow() + "\n")
        countCsvPointsLocked()
    }

    /** Returns the number of data rows currently stored in the CSV file. */
    fun getSavedCount(): Int = synchronized(lock) {
        countCsvPointsLocked()
    }

    /** Returns the most recent [limit] formatted log lines (newest first) or empty if none. */
    fun getRecentPreviewLines(limit: Int = 50): List<String> = synchronized(lock) {
        if (!csvFile.exists()) return emptyList()
        val lines = csvFile.readLines()
        if (lines.size <= 1) return emptyList()
        lines.drop(1).takeLast(limit).asReversed()
    }

    /** Clears the CSV session log and resets it with an empty header. */
    fun clearSessionLog() = synchronized(lock) {
        if (csvFile.exists()) {
            csvFile.delete()
        }
    }

    /** Returns the underlying CSV [File] for FileProvider export. */
    fun getCsvFile(): File = csvFile

    /** Enqueues a serialized JSON payload into the offline buffer, capped at [MAX_PENDING_LINES]. */
    fun enqueuePending(jsonPayload: String): Int = synchronized(lock) {
        val current = readPendingLocked()
        val updated = (current + jsonPayload).takeLast(MAX_PENDING_LINES)
        writePendingLocked(updated)
        updated.size
    }

    /** Returns all buffered JSON payloads in FIFO order. */
    fun peekAllPending(): List<String> = synchronized(lock) {
        readPendingLocked()
    }

    /** Replaces the pending buffer with [remaining] unsent payloads. */
    fun replacePending(remaining: List<String>): Int = synchronized(lock) {
        val trimmed = remaining.takeLast(MAX_PENDING_LINES)
        writePendingLocked(trimmed)
        trimmed.size
    }

    /** Returns the current number of buffered payloads waiting for upload. */
    fun getPendingCount(): Int = synchronized(lock) {
        readPendingLocked().size
    }

    private fun countCsvPointsLocked(): Int {
        if (!csvFile.exists()) return 0
        val lineCount = csvFile.readLines().count { it.isNotBlank() }
        return (lineCount - 1).coerceAtLeast(0)
    }

    private fun readPendingLocked(): List<String> {
        if (!pendingFile.exists()) return emptyList()
        return pendingFile.readLines().filter { it.isNotBlank() }
    }

    private fun writePendingLocked(lines: List<String>) {
        if (lines.isEmpty()) {
            if (pendingFile.exists()) pendingFile.delete()
        } else {
            pendingFile.writeText(lines.joinToString("\n") + "\n")
        }
    }

    companion object {
        private const val MAX_PENDING_LINES = 5000
    }
}
