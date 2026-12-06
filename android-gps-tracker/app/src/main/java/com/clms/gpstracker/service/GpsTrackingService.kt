package com.clms.gpstracker.service

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.clms.gpstracker.MainActivity
import com.clms.gpstracker.R
import com.clms.gpstracker.data.GpsLogStore
import com.clms.gpstracker.data.LocationUploader
import com.clms.gpstracker.model.GpsPoint
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.time.Instant
import java.util.Locale
import java.util.concurrent.atomic.AtomicLong

/**
 * Foreground location service that collects live GPS updates using CLMS automatic interval policy:
 *  1) 2s  - Non-negotiable when the server flags the device as near the geofence edge.
 *  2) 30s - Power-saving mode when battery < 10% (SR1).
 *  3) 10s - Default monitoring interval (Question 6).
 */
class GpsTrackingService : Service() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val mainHandler = Handler(Looper.getMainLooper())
    private lateinit var logStore: GpsLogStore
    private lateinit var fusedClient: FusedLocationProviderClient
    private lateinit var locationManager: LocationManager

    private var deviceId: String = "child-device-01"
    private var serverUrl: String = ""
    private var streamEnabled: Boolean = false
    private val sequenceCounter = AtomicLong(0L)

    @Volatile
    private var isTrackingActive: Boolean = false

    @Volatile
    private var currentIntervalMs: Long = INTERVAL_DEFAULT_MS

    @Volatile
    private var isNearEdgeByServer: Boolean = false

    @Volatile
    private var serverOverrideIntervalSec: Int? = null

    @Volatile
    private var currentBatteryPercent: Int = -1

    private var fusedCallback: LocationCallback? = null
    private var platformListener: LocationListener? = null

    private val batteryReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != Intent.ACTION_BATTERY_CHANGED) return
            val pct = extractBatteryPercent(intent)
            if (pct >= 0 && pct != currentBatteryPercent) {
                currentBatteryPercent = pct
                recomputeAndApplyInterval()
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        logStore = GpsLogStore(applicationContext)
        fusedClient = LocationServices.getFusedLocationProviderClient(this)
        locationManager = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        createNotificationChannel()
        currentBatteryPercent = readBatteryPercent()
        registerReceiver(batteryReceiver, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopTrackingAndSelf()
            return START_NOT_STICKY
        }

        if (!hasLocationPermission()) {
            TrackingStateHolder.setTrackingStopped("Location permission missing")
            stopSelf()
            return START_NOT_STICKY
        }

        deviceId = intent?.getStringExtra(EXTRA_DEVICE_ID)?.ifBlank { "child-device-01" }
            ?: "child-device-01"
        serverUrl = intent?.getStringExtra(EXTRA_SERVER_URL) ?: ""
        streamEnabled = intent?.getBooleanExtra(EXTRA_STREAM_ENABLED, false) ?: false

        isTrackingActive = true
        isNearEdgeByServer = false
        serverOverrideIntervalSec = null
        currentBatteryPercent = readBatteryPercent()

        val fgType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
        } else {
            0
        }
        ServiceCompat.startForeground(
            this,
            NOTIFICATION_ID,
            buildNotification("Waiting for GPS fix..."),
            fgType
        )

        TrackingStateHolder.setTrackingStarted("TRACKING")
        recomputeAndApplyInterval(forceRestart = true)
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        isTrackingActive = false
        mainHandler.removeCallbacksAndMessages(null)
        runCatching { unregisterReceiver(batteryReceiver) }
        stopLocationUpdates()
        serviceScope.cancel()
        TrackingStateHolder.setTrackingStopped()
        super.onDestroy()
    }

    private fun stopTrackingAndSelf() {
        isTrackingActive = false
        mainHandler.removeCallbacksAndMessages(null)
        stopLocationUpdates()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        TrackingStateHolder.setTrackingStopped()
        stopSelf()
    }

    /**
     * Evaluates the CLMS interval policy:
     * Near-edge (server) 2s > Low battery (<10%) 30s > Parent manual interval > Default 10s.
     */
    private fun computeTargetInterval(
        nearEdge: Boolean,
        batteryPct: Int,
        serverOverrideSec: Int?
    ): Pair<Long, String> {
        return when {
            nearEdge -> INTERVAL_NEAR_EDGE_MS to MODE_NEAR_EDGE
            batteryPct in 0 until LOW_BATTERY_POWER_SAVE_THRESHOLD ->
                INTERVAL_LOW_BATTERY_MS to MODE_LOW_BATTERY
            serverOverrideSec != null && serverOverrideSec in 2..60 && serverOverrideSec != 10 ->
                (serverOverrideSec * 1000L) to "${serverOverrideSec}s (Parent Setting)"
            else -> INTERVAL_DEFAULT_MS to MODE_DEFAULT
        }
    }

    private fun recomputeAndApplyInterval(forceRestart: Boolean = false) {
        mainHandler.post {
            if (!isTrackingActive) return@post
            val nearEdge = isNearEdgeByServer
            val (targetMs, modeText) = computeTargetInterval(
                nearEdge,
                currentBatteryPercent,
                serverOverrideIntervalSec
            )
            val changed = targetMs != currentIntervalMs

            currentIntervalMs = targetMs
            TrackingStateHolder.updateIntervalPolicy(
                intervalSec = (targetMs / 1000L).toInt(),
                modeText = modeText,
                isNearEdge = nearEdge
            )

            if (forceRestart || changed) {
                startLocationUpdates()
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun startLocationUpdates() {
        stopLocationUpdates()
        val intervalMs = currentIntervalMs

        val playServicesStatus =
            GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(this)

        if (playServicesStatus == ConnectionResult.SUCCESS) {
            val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, intervalMs)
                .setMinUpdateIntervalMillis((intervalMs / 2).coerceAtLeast(1000L))
                .build()

            val callback = object : LocationCallback() {
                override fun onLocationResult(result: LocationResult) {
                    result.lastLocation?.let { handleLocation(it) }
                }
            }
            fusedCallback = callback
            fusedClient.requestLocationUpdates(request, callback, Looper.getMainLooper())
        } else {
            // Fallback to Android LocationManager (GPS + Network) when Play Services is unavailable
            val listener = LocationListener { location -> handleLocation(location) }
            platformListener = listener
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER,
                    intervalMs,
                    0f,
                    listener,
                    Looper.getMainLooper()
                )
            }
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.NETWORK_PROVIDER,
                    intervalMs,
                    0f,
                    listener,
                    Looper.getMainLooper()
                )
            }
        }
    }

    private fun stopLocationUpdates() {
        fusedCallback?.let {
            fusedClient.removeLocationUpdates(it)
            fusedCallback = null
        }
        platformListener?.let {
            locationManager.removeUpdates(it)
            platformListener = null
        }
    }

    private fun handleLocation(location: Location) {
        val seq = sequenceCounter.incrementAndGet()
        val timestampUtc = Instant.ofEpochMilli(location.time).toString()
        val batteryPct = readBatteryPercent()
        if (batteryPct >= 0) {
            currentBatteryPercent = batteryPct
        }

        val (targetMs, _) = computeTargetInterval(
            isNearEdgeByServer,
            currentBatteryPercent,
            serverOverrideIntervalSec
        )
        val intervalSec = (targetMs / 1000L).toInt()
        if (targetMs != currentIntervalMs) {
            recomputeAndApplyInterval()
        }

        val point = GpsPoint(
            deviceId = deviceId,
            sequenceNumber = seq,
            latitude = location.latitude,
            longitude = location.longitude,
            accuracyMeters = if (location.hasAccuracy()) location.accuracy else 0f,
            altitudeMeters = if (location.hasAltitude()) location.altitude else 0.0,
            speedMps = if (location.hasSpeed()) location.speed else 0f,
            provider = location.provider ?: "unknown",
            batteryPercent = currentBatteryPercent,
            samplingIntervalSec = intervalSec,
            timestampUtc = timestampUtc
        )

        val notifText = String.format(
            Locale.US,
            "[%ds] %.5f, %.5f (±%.1fm) • %d%%",
            intervalSec,
            point.latitude,
            point.longitude,
            point.accuracyMeters,
            point.batteryPercent
        )
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(NOTIFICATION_ID, buildNotification(notifText))

        serviceScope.launch {
            val savedCount = logStore.appendPoint(point)
            val uploadOutcome = if (streamEnabled) {
                LocationUploader.sendOrBuffer(point, serverUrl, logStore)
            } else {
                LocationUploader.UploadOutcome(
                    pendingCount = logStore.getPendingCount(),
                    statusMessage = "Server stream: Off (local CSV only)"
                )
            }

            var shouldRecompute = false
            if (uploadOutcome.serverNearEdge != null &&
                uploadOutcome.serverNearEdge != isNearEdgeByServer
            ) {
                isNearEdgeByServer = uploadOutcome.serverNearEdge
                shouldRecompute = true
            }
            if (!isNearEdgeByServer &&
                uploadOutcome.serverIntervalSec != null &&
                uploadOutcome.serverIntervalSec != serverOverrideIntervalSec
            ) {
                serverOverrideIntervalSec = uploadOutcome.serverIntervalSec
                shouldRecompute = true
            }
            if (shouldRecompute) {
                recomputeAndApplyInterval()
            }

            val effectiveNearEdge = isNearEdgeByServer
            val (effectiveMs, effectiveMode) = computeTargetInterval(
                effectiveNearEdge,
                currentBatteryPercent,
                serverOverrideIntervalSec
            )

            TrackingStateHolder.recordPoint(
                point = point,
                savedCount = savedCount,
                pendingUploadCount = uploadOutcome.pendingCount,
                uploadStatus = uploadOutcome.statusMessage,
                activeIntervalSec = (effectiveMs / 1000L).toInt(),
                intervalModeText = effectiveMode,
                isNearEdge = effectiveNearEdge
            )
        }
    }

    private fun readBatteryPercent(): Int {
        val batteryIntent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            ?: return -1
        return extractBatteryPercent(batteryIntent)
    }

    private fun extractBatteryPercent(intent: Intent): Int {
        val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
        if (level < 0 || scale <= 0) return -1
        return ((level * 100f) / scale).toInt()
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

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            CHANNEL_ID,
            "CLMS GPS Tracking",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Keeps live GPS collection active in the background"
        }
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(contentText: String): Notification {
        val openAppIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, GpsTrackingService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_location)
            .setContentTitle("CLMS Live GPS Collector")
            .setContentText(contentText)
            .setOngoing(true)
            .setContentIntent(openAppIntent)
            .addAction(0, "Stop", stopIntent)
            .build()
    }

    companion object {
        const val ACTION_START = "com.clms.gpstracker.action.START"
        const val ACTION_STOP = "com.clms.gpstracker.action.STOP"
        const val EXTRA_DEVICE_ID = "extra_device_id"
        const val EXTRA_SERVER_URL = "extra_server_url"
        const val EXTRA_STREAM_ENABLED = "extra_stream_enabled"

        const val INTERVAL_DEFAULT_MS = 10_000L
        const val INTERVAL_LOW_BATTERY_MS = 30_000L
        const val INTERVAL_NEAR_EDGE_MS = 2_000L
        private const val LOW_BATTERY_POWER_SAVE_THRESHOLD = 10

        private const val MODE_DEFAULT = "10s (Default)"
        private const val MODE_LOW_BATTERY = "30s (Low Battery <10%)"
        private const val MODE_NEAR_EDGE = "2s (Near Edge — Server)"

        private const val CHANNEL_ID = "clms_gps_tracking"
        private const val NOTIFICATION_ID = 1001
    }
}
