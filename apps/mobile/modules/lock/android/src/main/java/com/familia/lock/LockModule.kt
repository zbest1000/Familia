package com.familia.lock

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

/** When something was, by a time that nobody can set. */
class Moment(
  @Field val boot: String? = null,
  @Field val ms: Double = 0.0,
) : Record

/** What modules/lock/index.ts can call. Each is explained there. */
class LockModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val cover = Cover()

  override fun definition() = ModuleDefinition {
    Name("FamiliaLock")

    Function("now") { Moment(bootCount(), SystemClock.elapsedRealtime().toDouble()) }

    // Both go to the main thread in the order of the calls, as the pages that JavaScript draws do.
    Function("setNeeded") { isNeeded: Boolean ->
      main.post {
        cover.isNeeded = isNeeded
        // It may have come to the front before this module was there.
        cover.watch(appContext.currentActivity)
      }
      Unit
    }
    Function("lift") {
      main.post { cover.lift() }
      Unit
    }

    OnActivityEntersBackground { cover.leaves(appContext.currentActivity) }
    OnActivityEntersForeground { cover.comesBack(appContext.currentActivity) }
    OnActivityDestroys { cover.forget() }
  }

  /** How often the phone was started. Null if it doesn't say. */
  private fun bootCount(): String? =
    appContext.reactContext?.contentResolver?.let {
      Settings.Global.getString(it, Settings.Global.BOOT_COUNT)
    }
}
