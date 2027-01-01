package com.nexora.mobile

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.wifi.WifiInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private val channelName = "nexora/device_telemetry"
    private var multicastLock: WifiManager.MulticastLock? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName).setMethodCallHandler { call, result ->
            when (call.method) {
                "getWifiTelemetry" -> result.success(readWifiTelemetry())
                "wakeScreenForIncomingCall" -> {
                    wakeScreenTemporarily()
                    result.success(true)
                }
                "getCallWakeCapabilities" -> result.success(readCallWakeCapabilities())
                "openFullScreenIntentSettings" -> {
                    openFullScreenIntentSettings()
                    result.success(true)
                }
                "openBatteryOptimizationSettings" -> {
                    openBatteryOptimizationSettings()
                    result.success(true)
                }
                "acquireMulticastLock" -> {
                    acquireMulticastLock()
                    result.success(true)
                }
                "releaseMulticastLock" -> {
                    releaseMulticastLock()
                    result.success(true)
                }
                else -> result.notImplemented()
            }
        }
    }

    override fun onDestroy() {
        releaseMulticastLock()
        super.onDestroy()
    }

    private fun acquireMulticastLock() {
        try {
            val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager ?: return
            if (multicastLock == null) {
                multicastLock = wm.createMulticastLock("nexora_udp_discovery").apply {
                    setReferenceCounted(false)
                }
            }
            if (multicastLock?.isHeld == false) {
                multicastLock?.acquire()
            }
        } catch (_: Exception) {}
    }

    private fun releaseMulticastLock() {
        try {
            if (multicastLock?.isHeld == true) {
                multicastLock?.release()
            }
        } catch (_: Exception) {}
    }

    private fun wakeScreenTemporarily() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                setShowWhenLocked(true)
                setTurnScreenOn(true)
            }
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
            @Suppress("DEPRECATION")
            val wl = pm.newWakeLock(
                PowerManager.FULL_WAKE_LOCK or
                    PowerManager.ACQUIRE_CAUSES_WAKEUP or
                    PowerManager.ON_AFTER_RELEASE,
                "nexora:incoming_call_wake"
            )
            wl.acquire(6000L)
        } catch (_: Exception) {}
    }

    private fun readCallWakeCapabilities(): Map<String, Any> {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        val canFullScreen = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            nm?.canUseFullScreenIntent() ?: false
        } else {
            true
        }
        val ignoringBattery = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pm?.isIgnoringBatteryOptimizations(packageName) ?: false
        } else {
            true
        }
        return mapOf(
            "canUseFullScreenIntent" to canFullScreen,
            "isIgnoringBatteryOptimizations" to ignoringBattery,
            "androidSdk" to Build.VERSION.SDK_INT
        )
    }

    private fun openFullScreenIntentSettings() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
                    data = Uri.parse("package:$packageName")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                startActivity(intent)
            }
        } catch (_: Exception) {}
    }

    private fun openBatteryOptimizationSettings() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val intent = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                startActivity(intent)
            }
        } catch (_: Exception) {}
    }

    private fun readWifiTelemetry(): Map<String, Any> {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager

        if (cm == null) {
            return mapOf("connected" to false, "rssi" to -127, "percent" to 0, "label" to "Disconnected")
        }

        val network = cm.activeNetwork
        val caps = if (network != null) cm.getNetworkCapabilities(network) else null
        val isWifi = caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true

        if (!isWifi) {
            return mapOf("connected" to false, "rssi" to -127, "percent" to 0, "label" to "Disconnected")
        }

        var rssi = -127
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val sig = caps?.signalStrength ?: Int.MIN_VALUE
            if (sig != Int.MIN_VALUE && sig != -127) {
                rssi = sig
            } else {
                val info = caps?.transportInfo as? WifiInfo
                if (info != null && info.rssi != -127) {
                    rssi = info.rssi
                }
            }
        }

        if (rssi == -127 && wm != null) {
            @Suppress("DEPRECATION")
            val info = wm.connectionInfo
            if (info != null) {
                rssi = info.rssi
            }
        }

        if (rssi <= -127) {
            return mapOf("connected" to true, "rssi" to -70, "percent" to 50, "label" to "Connected")
        }

        val level = WifiManager.calculateSignalLevel(rssi, 5) // 0..4
        val percent = ((rssi + 100).coerceIn(0, 50) * 2)
        val label = when {
            level >= 4 -> "Strong"
            level == 3 -> "Good"
            level == 2 -> "Fair"
            else -> "Weak"
        }

        return mapOf(
            "connected" to true,
            "rssi" to rssi,
            "percent" to percent,
            "label" to label
        )
    }
}
