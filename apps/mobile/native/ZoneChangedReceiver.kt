package com.familia.reminders

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.familia.glance.Drawing
import expo.modules.notifications.notifications.model.NotificationRequest
import expo.modules.notifications.notifications.triggers.DateTrigger
import expo.modules.notifications.service.delegates.ExpoSchedulingDelegate
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Android tells this when the phone is in another time zone, also while the app is closed. Then
 * the reminders move with the clock on the wall, as an iPhone does by itself. `withZoneChanges`
 * in app.config.js adds it to the app. It does what `follow` in src/lib/reminders/keep.ts does
 * when the app is opened, and leaves the same behind. The widgets draw themselves anew: a dose time
 * of the zone before is no longer shown.
 */
class ZoneChangedReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_TIMEZONE_CHANGED) return
    // First, so that a reminder that can't be moved doesn't leave an old time on the home screen.
    Drawing.askThoseWithTime(context)
    val zone = TimeZone.getDefault()
    val phone = ExpoSchedulingDelegate(context)
    for (request in phone.getAllScheduledNotifications()) {
      val trigger = request.trigger as? DateTrigger ?: continue
      // What `add` in src/lib/reminders/phone.ts keeps with each.
      val data = request.content.body ?: continue
      if (data.optString("zone") == zone.id) continue
      val at = momentOf(data.optString("local"), zone) ?: continue
      data.put("at", inUtc("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").format(at)).put("zone", zone.id)
      val moved = DateTrigger(trigger.channelId, at.time)
      // It takes the place of the one with the same name. One that is over there is removed.
      phone.scheduleNotification(NotificationRequest(request.identifier, request.content, moved))
    }
  }
}

private fun formatIn(zone: TimeZone, pattern: String) =
  SimpleDateFormat(pattern, Locale.US).apply { timeZone = zone }

private fun inUtc(pattern: String) = formatIn(TimeZone.getTimeZone("UTC"), pattern)

private const val HOUR = 3_600_000L

/**
 * When the clock there shows `local`, such as "2026-03-08T08:00". The same as `momentOf` in
 * @familia/domain: a time that the clocks skip comes as much later, and of one that comes twice
 * the first counts.
 */
internal fun momentOf(local: String, zone: TimeZone): Date? {
  val wall = inUtc("yyyy-MM-dd'T'HH:mm").runCatching { parse(local) }.getOrNull()?.time ?: return null
  // Every place is between 12 hours behind UTC and 14 ahead: one is before the day, one after.
  val before = wall - zone.getOffset(wall - 38 * HOUR)
  val after = wall - zone.getOffset(wall + 36 * HOUR)
  val shows = { at: Long -> at + zone.getOffset(at) == wall }
  return Date(listOf(before, after).filter(shows).minOrNull() ?: before)
}
