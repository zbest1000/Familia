package com.familia.glance

import expo.modules.kotlin.exception.Exceptions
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
  }
}
