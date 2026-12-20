package app.tauri.transport

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Raises the app process priority while a user-established hardware connection
 * is active. The BLE GATT owner remains the existing blec plugin in this process.
 *
 * This service does not issue Proxmark commands, reconnect devices, or replay
 * operations. It is deliberately non-sticky: after process death the app must
 * reopen and verify the hardware session instead of pretending it survived.
 */
class ConnectionForegroundService : Service() {
    companion object {
        private const val CHANNEL_ID = "proxmark_connection"
        private const val NOTIFICATION_ID = 7315
        private const val ACTION_STOP = "app.tauri.transport.STOP_CONNECTION_FOREGROUND"

        // The notification action disables the service for this connection
        // session. Returning to the app must not silently re-enable it.
        @Volatile private var disabledForSession = false

        fun disableForSession() {
            disabledForSession = true
        }

        fun resetDisabledForSession() {
            disabledForSession = false
        }

        fun isDisabledForSession(): Boolean = disabledForSession
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            disableForSession()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf(startId)
            return START_NOT_STICKY
        }

        createNotificationChannel()
        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)
        val contentIntent = launchIntent?.let {
            PendingIntent.getActivity(
                this,
                0,
                it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        }
        val stopIntent = Intent(this, ConnectionForegroundService::class.java).apply {
            action = ACTION_STOP
        }
        val stopPendingIntent = PendingIntent.getService(
            this,
            1,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
            .setContentTitle("Proxmark Studio")
            .setContentText("Udržuje bezdrátové spojení s Proxmarkem")
            .setCategory(Notification.CATEGORY_SERVICE)
            .setPriority(Notification.PRIORITY_LOW)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(contentIntent)
            .addAction(0, "Vypnout ochranu na pozadí", stopPendingIntent)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE,
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Proxmark connection",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Ongoing hardware connection status"
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }
}
