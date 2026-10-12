package com.minhhieu.banknotifications

import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** What the app can do with the inbox the service fills: read it, empty it, choose the apps. */
class BankNotificationsModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val inbox by lazy { Inbox(context.applicationContext) }

  override fun definition() = ModuleDefinition {
    Name("BankNotifications")

    /** Whether the user has granted notification access to this app. */
    Function("isEnabled") {
      context.packageName in NotificationManagerCompat.getEnabledListenerPackages(context)
    }

    /** Opens the system screen where notification access is granted. */
    Function("openSettings") {
      context.startActivity(
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }

    Function("getApps") { inbox.apps.toList() }

    Function("setApps") { apps: List<String> -> inbox.apps = apps.toSet() }

    Function("lastCapturedAt") { inbox.lastCapturedAt.toDouble() }

    AsyncFunction("list") { from: Double, to: Double -> inbox.list(from.toLong(), to.toLong()) }

    AsyncFunction("remove") { ids: List<Double> -> inbox.remove(ids.map { it.toLong() }) }
  }
}
