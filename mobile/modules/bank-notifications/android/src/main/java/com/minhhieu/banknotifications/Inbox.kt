package com.minhhieu.banknotifications

import android.content.ContentValues
import android.content.Context
import android.content.pm.ApplicationInfo
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import java.io.File

/**
 * The notifications collected from the bank apps the user chose, kept until the app turns
 * them into transactions or the user discards them. The service writes here with the app
 * closed, so this is native storage, apart from the app's own data.
 *
 * The file is in the no-backup directory: what a bank wrote to its customer must not ride
 * along in Android's automatic backup.
 */
class Inbox private constructor(private val context: Context) :
  SQLiteOpenHelper(context, File(context.noBackupFilesDir, "bank-notifications.db").path, null, 1) {

  companion object {
    @Volatile private var instance: Inbox? = null

    /** One connection for the service and the module, which run in the same process. */
    fun of(context: Context): Inbox =
      instance ?: synchronized(this) { instance ?: Inbox(context.applicationContext).also { instance = it } }
  }

  private val prefs get() = context.getSharedPreferences("bank-notifications", Context.MODE_PRIVATE)

  override fun onCreate(db: SQLiteDatabase) {
    // A notification is its key plus the moment it was posted: seeing it again adds nothing.
    db.execSQL(
      "CREATE TABLE notifications (" +
        "id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, app TEXT NOT NULL, " +
        "title TEXT NOT NULL, text TEXT NOT NULL, posted_at INTEGER NOT NULL, " +
        "UNIQUE (key, posted_at))"
    )
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

  /** The packages whose notifications are kept. */
  var apps: Set<String>
    get() = prefs.getStringSet("apps", emptySet()) ?: emptySet()
    set(value) = prefs.edit().putStringSet("apps", value).apply()

  /** When a notification was last kept, in epoch milliseconds; 0 when none ever was. */
  val lastCapturedAt: Long get() = prefs.getLong("lastCapturedAt", 0)

  private val debuggable get() = context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0

  // A debug build also keeps what `adb shell cmd notification post` posts, to try the flow on an emulator.
  fun accepts(app: String) = app in apps || (debuggable && app == "com.android.shell")

  fun add(key: String, app: String, title: String, text: String, postedAt: Long) {
    val row = ContentValues().apply {
      put("key", key)
      put("app", app)
      put("title", title)
      put("text", text)
      put("posted_at", postedAt)
    }
    if (writableDatabase.insertWithOnConflict("notifications", null, row, SQLiteDatabase.CONFLICT_IGNORE) != -1L) {
      prefs.edit().putLong("lastCapturedAt", System.currentTimeMillis()).apply()
    }
  }

  /** Those posted from `from` to `to` (epoch milliseconds, both included), oldest first. */
  fun list(from: Long, to: Long): List<Map<String, Any>> {
    val rows = mutableListOf<Map<String, Any>>()
    readableDatabase.rawQuery(
      "SELECT id, app, title, text, posted_at FROM notifications WHERE posted_at BETWEEN ? AND ? ORDER BY posted_at",
      arrayOf(from.toString(), to.toString())
    ).use { cursor ->
      while (cursor.moveToNext()) {
        rows.add(
          mapOf(
            "id" to cursor.getLong(0).toDouble(),
            "app" to cursor.getString(1),
            "title" to cursor.getString(2),
            "text" to cursor.getString(3),
            "postedAt" to cursor.getLong(4).toDouble()
          )
        )
      }
    }
    return rows
  }

  fun remove(ids: List<Long>) {
    val db = writableDatabase
    db.beginTransaction()
    try {
      for (id in ids) db.delete("notifications", "id = ?", arrayOf(id.toString()))
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }
}
