package com.familia.glance

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.reactnativeandroidwidget.RNWidgetJsCommunication

/** The widgets on the home screen. The names are those in plugins/with-glance.js. */
object Drawing {
  /** Those that show a time or a day. */
  private val WITH_TIME = listOf("NextDose", "CheckIn")
  private val ALL = WITH_TIME + "EmergencyCard"

  /** When the phone is in another time zone. The emergency card has no time. */
  fun askThoseWithTime(context: Context) = ask(context, WITH_TIME)

  internal fun askAll(context: Context) = ask(context, ALL)

  /** Each draws itself in JavaScript: see src/widgets. Nothing starts for one that isn't there. */
  private fun ask(context: Context, names: List<String>) =
    names.forEach { RNWidgetJsCommunication.requestWidgetUpdate(context, it) }

  /**
   * Asks for all of them at this moment, or a little later: Android chooses when, so it needs no
   * permission. It doesn't wake a sleeping phone, whose screen nobody sees. There is only one such
   * moment, and a new one takes its place. Null: none at all.
   */
  internal fun askAt(context: Context, moment: Long?) {
    val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val intent =
      PendingIntent.getBroadcast(
        context,
        0,
        Intent(context, DrawAgainReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    if (moment == null) alarms.cancel(intent) else alarms.set(AlarmManager.RTC, moment, intent)
  }
}

/** The moment of `askAt` has come. Drawing sets the next one. */
class DrawAgainReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = Drawing.askAll(context)
}
