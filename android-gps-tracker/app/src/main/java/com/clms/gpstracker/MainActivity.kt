package com.clms.gpstracker

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.clms.gpstracker.data.GpsLogStore
import com.clms.gpstracker.databinding.ActivityMainBinding
import com.clms.gpstracker.service.GpsTrackingService
import com.clms.gpstracker.service.TrackingStateHolder
import com.clms.gpstracker.service.TrackingUiState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

/**
 * Single-screen UI for starting/stopping live GPS collection, viewing telemetry,
 * toggling optional HTTP streaming, and exporting the recorded CSV dataset.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var logStore: GpsLogStore

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ ->
        if (hasLocationPermission()) {
            startTrackingService()
        } else {
            Toast.makeText(
                this,
                "Location permission is required to collect live GPS data.",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        logStore = GpsLogStore(applicationContext)
        syncInitialCounts()
        setupClickListeners()
        observeTrackingState()
    }

    private fun syncInitialCounts() {
        lifecycleScope.launch {
            val (saved, pending) = withContext(Dispatchers.IO) {
                logStore.getSavedCount() to logStore.getPendingCount()
            }
            TrackingStateHolder.syncCounts(saved, pending)
        }
    }

    private fun setupClickListeners() {
        binding.btnToggleTracking.setOnClickListener {
            if (TrackingStateHolder.state.value.isTracking) {
                stopTrackingService()
            } else {
                ensurePermissionsAndStart()
            }
        }

        binding.btnExportCsv.setOnClickListener {
            exportCsvLog()
        }

        binding.btnClearLog.setOnClickListener {
            lifecycleScope.launch {
                withContext(Dispatchers.IO) {
                    logStore.clearSessionLog()
                }
                TrackingStateHolder.clearLogs()
                Toast.makeText(this@MainActivity, "CSV log cleared.", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun observeTrackingState() {
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                TrackingStateHolder.state.collect { ui ->
                    renderUi(ui)
                }
            }
        }
    }

    private fun renderUi(ui: TrackingUiState) {
        binding.tvStatusBadge.text = ui.statusText
        if (ui.isTracking) {
            binding.tvStatusBadge.setTextColor(ContextCompat.getColor(this, R.color.status_active))
            binding.tvStatusBadge.setBackgroundColor(
                ContextCompat.getColor(this, R.color.status_active_bg)
            )
            binding.btnToggleTracking.setText(R.string.btn_stop_tracking)
        } else {
            binding.tvStatusBadge.setTextColor(ContextCompat.getColor(this, R.color.status_idle))
            binding.tvStatusBadge.setBackgroundColor(
                ContextCompat.getColor(this, R.color.status_idle_bg)
            )
            binding.btnToggleTracking.setText(R.string.btn_start_tracking)
        }

        // Lock configuration inputs while tracking is active
        binding.etDeviceId.isEnabled = !ui.isTracking
        binding.etServerUrl.isEnabled = !ui.isTracking
        binding.switchStream.isEnabled = !ui.isTracking

        binding.tvIntervalMode.text = ui.intervalModeText
        binding.tvIntervalMode.setTextColor(
            ContextCompat.getColor(
                this,
                if (ui.isNearEdge) R.color.status_warn else R.color.text_primary
            )
        )

        val point = ui.latestPoint
        if (point != null) {
            binding.tvLatitude.text = String.format(Locale.US, "%.6f", point.latitude)
            binding.tvLongitude.text = String.format(Locale.US, "%.6f", point.longitude)
            binding.tvAccuracy.text = String.format(Locale.US, "%.1f m", point.accuracyMeters)
            binding.tvProvider.text = point.provider
            binding.tvSpeed.text = String.format(Locale.US, "%.2f m/s", point.speedMps)
            binding.tvBattery.text = when {
                point.batteryPercent < 0 -> getString(R.string.placeholder_dash)
                point.batteryPercent < 10 -> "${point.batteryPercent}% (Power Save)"
                point.batteryPercent < 20 -> "${point.batteryPercent}% (Low <20%)"
                else -> "${point.batteryPercent}%"
            }
            binding.tvSequence.text = "#${point.sequenceNumber}"
            binding.tvLastUpdate.text = point.timestampUtc
        } else {
            binding.tvLatitude.setText(R.string.placeholder_dash)
            binding.tvLongitude.setText(R.string.placeholder_dash)
            binding.tvAccuracy.setText(R.string.placeholder_dash)
            binding.tvProvider.setText(R.string.placeholder_dash)
            binding.tvSpeed.setText(R.string.placeholder_dash)
            binding.tvBattery.setText(R.string.placeholder_dash)
            binding.tvSequence.setText(R.string.placeholder_dash)
            binding.tvLastUpdate.setText(R.string.placeholder_dash)
        }

        binding.tvUploadStatus.text = ui.uploadStatus
        binding.tvSummary.text =
            "Saved: ${ui.savedCount} points | Pending upload: ${ui.pendingUploadCount}"
        binding.tvLogs.text = if (ui.recentLogs.isEmpty()) {
            getString(R.string.placeholder_logs)
        } else {
            ui.recentLogs.joinToString("\n")
        }
    }

    private fun ensurePermissionsAndStart() {
        val needed = mutableListOf<String>()
        if (!hasLocationPermission()) {
            needed += Manifest.permission.ACCESS_FINE_LOCATION
            needed += Manifest.permission.ACCESS_COARSE_LOCATION
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val notifGranted = ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!notifGranted) {
                needed += Manifest.permission.POST_NOTIFICATIONS
            }
        }

        if (needed.isEmpty()) {
            startTrackingService()
        } else {
            permissionLauncher.launch(needed.toTypedArray())
        }
    }

    private fun hasLocationPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    private fun startTrackingService() {
        val deviceId = binding.etDeviceId.text?.toString()?.trim().orEmpty()
            .ifEmpty { getString(R.string.default_device_id) }
        val serverUrl = binding.etServerUrl.text?.toString()?.trim().orEmpty()
        val streamEnabled = binding.switchStream.isChecked

        val intent = Intent(this, GpsTrackingService::class.java).apply {
            action = GpsTrackingService.ACTION_START
            putExtra(GpsTrackingService.EXTRA_DEVICE_ID, deviceId)
            putExtra(GpsTrackingService.EXTRA_SERVER_URL, serverUrl)
            putExtra(GpsTrackingService.EXTRA_STREAM_ENABLED, streamEnabled)
        }
        ContextCompat.startForegroundService(this, intent)
    }

    private fun stopTrackingService() {
        val intent = Intent(this, GpsTrackingService::class.java).apply {
            action = GpsTrackingService.ACTION_STOP
        }
        startService(intent)
    }

    private fun exportCsvLog() {
        lifecycleScope.launch {
            val (count, csvFile) = withContext(Dispatchers.IO) {
                logStore.getSavedCount() to logStore.getCsvFile()
            }
            if (count == 0 || !csvFile.exists()) {
                Toast.makeText(
                    this@MainActivity,
                    "No GPS points recorded yet.",
                    Toast.LENGTH_SHORT
                ).show()
                return@launch
            }

            val uri = FileProvider.getUriForFile(
                this@MainActivity,
                "$packageName.fileprovider",
                csvFile
            )
            val shareIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/csv"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, "CLMS GPS Session Data")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            startActivity(Intent.createChooser(shareIntent, "Export GPS CSV"))
        }
    }
}
