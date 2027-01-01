package com.familia.lock

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView

/**
 * What lies over the app from when it leaves until JavaScript has drawn what belongs there: the lock
 * page, or the page from before. It looks as the app does while it starts. The picture in the list of
 * recent apps is kept away by plugins/with-cover.js. All of it runs on the main thread.
 */
class Cover {
  /** On the lock page there is nothing to hide, and it would flicker behind a question of the phone. */
  var isNeeded = true
  private var view: View? = null
  private var isInFront = true

  /** Goes up each time that the app leaves, so that an old `lift` never takes away a new cover. */
  private var turn = 0

  fun leaves(activity: Activity?) {
    turn++
    isInFront = false
    val window = activity?.window?.decorView as? ViewGroup
    if (!isNeeded || view != null || window == null) return
    view = make(activity).also { window.addView(it, fill()) }
  }

  fun comesBack() {
    isInFront = true
  }

  fun lift() {
    // JavaScript calls it again when the app is in front.
    val cover = view?.takeIf { isInFront } ?: return
    val mine = turn
    // What JavaScript has drawn just now comes to the screen with the next picture.
    cover.postOnAnimation { cover.postOnAnimation { if (mine == turn) remove() } }
  }

  /** The window is gone, and the cover with it. */
  fun forget() {
    view = null
  }

  private fun remove() {
    view?.let { (it.parent as? ViewGroup)?.removeView(it) }
    view = null
  }

  private fun fill() =
    FrameLayout.LayoutParams(
      FrameLayout.LayoutParams.MATCH_PARENT,
      FrameLayout.LayoutParams.MATCH_PARENT,
      Gravity.CENTER,
    )

  // The picture is made by expo-splash-screen, so it has no name that this module could know.
  @SuppressLint("DiscouragedApi")
  private fun make(activity: Activity): View {
    val picture =
      activity.resources.getIdentifier("splashscreen_logo", "drawable", activity.packageName)
    return ImageView(activity).apply {
      if (picture != 0) setImageResource(picture)
      scaleType = ImageView.ScaleType.CENTER
      setBackgroundColor(Color.WHITE)
      // No press goes through it, and a screen reader has nothing to say about it.
      isClickable = true
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }
  }
}
