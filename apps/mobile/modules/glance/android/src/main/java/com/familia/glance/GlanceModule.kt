package com.familia.glance

import android.content.Intent
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** What modules/glance/index.ts can call on Android. */
class GlanceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FamiliaGlance")

    // In milliseconds, as JavaScript has it.
    AsyncFunction("drawAgainAt") { moment: Double? ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      Drawing.askAt(context.applicationContext, moment?.toLong())
    }

    // The address that the app was opened with, once: whoever asks next gets null, until another one
    // comes. plugins/with-glance.js keeps it in the intent of the window. On the main thread, so that
    // a window that is being made is done first, and two can't take the same one.
    AsyncFunction<String?>("takeAddress") {
      val activity = appContext.currentActivity
      val pressed = activity?.intent
      val address = pressed?.takeIf { it.action == Intent.ACTION_VIEW }?.dataString
      // Only the address goes: expo-notifications reads the rest of it.
      if (address != null) activity.intent = Intent(pressed).setData(null)
      address
    }.runOnQueue(Queues.MAIN)
  }
}
