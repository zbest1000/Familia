package com.familia.lock

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inspector.WindowInspector
import android.widget.FrameLayout
import android.widget.ImageView
import java.lang.ref.WeakReference

/** So long it takes at most until the window of our own that took the focus has it. In milliseconds. */
private const val SETTLES_MS = 100L

/**
 * What lies over the app from when it leaves until JavaScript has drawn what belongs there: the lock
 * page, or the page from before. It looks as the app does while it starts. The picture in the list of
 * recent apps is kept away by plugins/with-cover.js. But someone who opens that list from the app sees
 * the app itself in it, still running: it has only lost the focus, and has not left. So the cover comes
 * then too, and goes by itself if the app never left. All of it runs on the main thread.
 */
class Cover {
  /** On the lock page there is nothing to hide, and it would flicker behind a question of the phone. */
  var isNeeded = true
  private var view: View? = null
  private var isInFront = true

  /** The app has left, so what belongs there now may be the lock page: only `lift` takes the cover away. */
  private var hasLeft = false
  private val main = Handler(Looper.getMainLooper())
  private var watched = WeakReference<Activity>(null)

  /** Goes up each time that the app leaves, so that an old `lift` never takes away a new cover. */
  private var turn = 0

  fun leaves(activity: Activity?) {
    turn++
    isInFront = false
    hasLeft = true
    putOver(activity)
  }

  fun comesBack(activity: Activity?) {
    isInFront = true
    watch(activity)
  }

  fun watch(activity: Activity?) {
    if (activity == null || watched.get() === activity) return
    watched = WeakReference(activity)
    activity.window.decorView.viewTreeObserver.addOnWindowFocusChangeListener { hasFocus ->
      if (!hasFocus) main.postDelayed({ losesFocus(activity) }, SETTLES_MS)
      else if (!hasLeft) remove()
    }
  }

  /** Not for a sheet of our own, nor beside another app, where people look at both. */
  private fun losesFocus(activity: Activity) {
    if (hasLeft || activity.isDestroyed || activity.isInMultiWindowMode || hasOwnFocus()) return
    putOver(activity)
    // If the sheet came only now.
    main.postDelayed({ if (!hasLeft && hasOwnFocus()) remove() }, 3 * SETTLES_MS)
  }

  /** Before Android 10 nobody can tell, and that list shows no running app there. */
  private fun hasOwnFocus(): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
      WindowInspector.getGlobalWindowViews().any { it.hasWindowFocus() }

  private fun putOver(activity: Activity?) {
    val window = activity?.window?.decorView as? ViewGroup
    if (!isNeeded || view != null || window == null) return
    view = make(activity).also { window.addView(it, fill()) }
  }

  fun lift() {
    // JavaScript calls it again when the app is in front.
    if (!isInFront || !hasLeft) return
    val cover = view
    if (cover == null) {
      hasLeft = false
      return
    }
    val mine = turn
    // What JavaScript has drawn just now comes to the screen with the next picture.
    cover.postOnAnimation { cover.postOnAnimation { if (mine == turn) remove() } }
  }

  /** The window is gone, and the cover with it. */
  fun forget() {
    view = null
    watched.clear()
  }

  private fun remove() {
    hasLeft = false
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
