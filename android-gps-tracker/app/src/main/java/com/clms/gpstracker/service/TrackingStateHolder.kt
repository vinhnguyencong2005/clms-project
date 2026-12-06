package com.clms.gpstracker.service

import com.clms.gpstracker.model.GpsPoint
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** UI snapshot shared between [GpsTrackingService] and [com.clms.gpstracker.MainActivity]. */
data class TrackingUiState(
    val isTracking: Boolean = false,
    val statusText: String = "IDLE",
    val activeIntervalSec: Int = 10,
    val intervalModeText: String = "10s (Default)",
    val isNearEdge: Boolean = false,
    val latestPoint: GpsPoint? = null,
    val savedCount: Int = 0,
    val pendingUploadCount: Int = 0,
    val uploadStatus: String = "Server stream: Off (local CSV only)",
    val recentLogs: List<String> = emptyList()
)

/** Singleton state holder using StateFlow so UI survives configuration changes. */
object TrackingStateHolder {

    private const val MAX_LOG_LINES = 50
    private val _state = MutableStateFlow(TrackingUiState())
    val state: StateFlow<TrackingUiState> = _state.asStateFlow()

    fun setTrackingStarted(statusText: String = "TRACKING") {
        _state.update { it.copy(isTracking = true, statusText = statusText) }
    }

    fun setTrackingStopped(uploadStatus: String? = null) {
        _state.update {
            it.copy(
                isTracking = false,
                statusText = "IDLE",
                isNearEdge = false,
                activeIntervalSec = 10,
                intervalModeText = "10s (Default)",
                uploadStatus = uploadStatus ?: it.uploadStatus
            )
        }
    }

    fun updateIntervalPolicy(intervalSec: Int, modeText: String, isNearEdge: Boolean) {
        _state.update {
            it.copy(
                activeIntervalSec = intervalSec,
                intervalModeText = modeText,
                isNearEdge = isNearEdge
            )
        }
    }

    fun syncCounts(savedCount: Int, pendingUploadCount: Int) {
        _state.update {
            it.copy(savedCount = savedCount, pendingUploadCount = pendingUploadCount)
        }
    }

    fun clearLogs() {
        _state.update {
            it.copy(
                latestPoint = null,
                savedCount = 0,
                recentLogs = emptyList()
            )
        }
    }

    fun recordPoint(
        point: GpsPoint,
        savedCount: Int,
        pendingUploadCount: Int,
        uploadStatus: String,
        activeIntervalSec: Int,
        intervalModeText: String,
        isNearEdge: Boolean
    ) {
        _state.update { current ->
            val updatedLogs = (listOf(point.toLogLine()) + current.recentLogs).take(MAX_LOG_LINES)
            current.copy(
                isTracking = true,
                statusText = "TRACKING",
                activeIntervalSec = activeIntervalSec,
                intervalModeText = intervalModeText,
                isNearEdge = isNearEdge,
                latestPoint = point,
                savedCount = savedCount,
                pendingUploadCount = pendingUploadCount,
                uploadStatus = uploadStatus,
                recentLogs = updatedLogs
            )
        }
    }
}
