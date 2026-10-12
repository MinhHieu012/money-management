package com.minhhieu.banknotifications

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Keeps the notifications of the chosen bank apps. The system runs it once the user has
 * granted notification access, whether the app is open or not, so nothing here reaches
 * into JavaScript: it only writes to the inbox.
 */
class BankNotificationService : NotificationListenerService() {
  private val inbox by lazy { Inbox.of(this) }

  // Only what is posted while the service is connected. Reading what is already showing when
  // it connects would bring back, at every restart, the ones the user has saved or discarded.
  override fun onNotificationPosted(sbn: StatusBarNotification) = keep(sbn)

  private fun keep(sbn: StatusBarNotification) {
    if (!inbox.accepts(sbn.packageName)) return
    val notification = sbn.notification
    // The summary of a group repeats what its children say.
    if (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
    val extras = notification.extras
    val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
    // The expanded text when there is one: the short line can cut the amount off.
    val text = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))
      ?.toString().orEmpty()
    if (title.isEmpty() && text.isEmpty()) return
    // A full disk or a locked file loses this one notification; it must not take the app down.
    runCatching { inbox.add(sbn.key, sbn.packageName, title, text, sbn.postTime) }
  }
}
