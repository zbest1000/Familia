package com.familia.lock

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Choreographer
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.inspector.WindowInspector
import android.widget.FrameLayout
import android.widget.ImageView
import java.lang.ref.WeakReference
import java.util.WeakHashMap

/** So long it takes at most until the window of our own that took the focus has it. In milliseconds. */
private const val SETTLES_MS = 100L

/**
 * What lies over the app from when it leaves until JavaScript has drawn what belongs there: the lock
 * page, or the page from before. It looks as the app does while it starts. The picture in the list of
 * recent apps is kept away by plugins/with-cover.js. But someone who opens that list from the app sees
 * the app itself in it, still running: it has only lost the focus, and has not left. So the cover comes
 * then too, and goes by itself if the app never left.
 *
 * A sheet, or a photo over the whole screen, is a window of its own above that of the app. So each window
 * gets a cover. Before Android 10 nobody can list them, and only that of the app has one. All of it runs
 * on the main thread.
 */
class Cover {
  /**
   * On the lock page there is nothing to hide, and it would flicker behind a question of the phone. If it is
   * needed again while the app is not in front, it comes at once: the moment of leaving is over.
   */
  var isNeeded = true
    set(value) {
      field = value
      if (!value) return
      if (isInFront) main.postDelayed({ losesFocus() }, SETTLES_MS) else putOver()
    }
  private val covers = mutableListOf<View>()
  private var isInFront = true

  /** The app has left, so what belongs there now may be the lock page: only `lift` takes the cover away. */
  private var hasLeft = false
  private val main = Handler(Looper.getMainLooper())
  private var activity = WeakReference<Activity>(null)
  private val watched = WeakHashMap<View, Unit>()

  /** Goes up each time that the app leaves, so that an old `lift` never takes away a new cover. */
  private var turn = 0

  fun leaves(activity: Activity?) {
    turn++
    isInFront = false
    hasLeft = true
    watch(activity)
    putOver()
  }

  fun comesBack(activity: Activity?) {
    isInFront = true
    watch(activity)
  }

  fun watch(now: Activity?) {
    if (now == null) return
    activity = WeakReference(now)
    watch(now.window.decorView)
  }

  private fun watch(window: View) {
    if (watched.put(window, Unit) != null) return
    window.viewTreeObserver.addOnWindowFocusChangeListener { hasFocus ->
      if (!hasFocus) main.postDelayed({ losesFocus() }, SETTLES_MS) else if (!hasLeft) remove()
    }
  }

  /** Not for a sheet of our own, nor beside another app, where people look at both. */
  private fun losesFocus() {
    val now = activity.get() ?: return
    if (hasLeft || now.isDestroyed || now.isInMultiWindowMode) return
    if (hasOwnFocus()) {
      // The sheet has it. When that loses it, the window of the app doesn't hear of it.
      windows().forEach { watch(it) }
      return
    }
    putOver()
    // If the sheet came only now.
    main.postDelayed({ if (!hasLeft && hasOwnFocus()) remove() }, 3 * SETTLES_MS)
  }

  /** Before Android 10 nobody can tell, and that list shows no running app there. */
  private fun hasOwnFocus(): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || windows().any { it.hasWindowFocus() }

  /** That of the app, and those of its sheets. */
  private fun windows(): List<View> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) WindowInspector.getGlobalWindowViews()
    else listOfNotNull(activity.get()?.window?.decorView)

  private fun putOver() {
    val now = activity.get() ?: return
    if (!isNeeded) return
    // One can have come since, or Android has made the window anew.
    covers.removeAll { !it.isAttachedToWindow }
    windows()
      .filterIsInstance<FrameLayout>()
      .filter { window -> covers.none { it.parent === window } }
      .forEach { window -> covers += make(now).also { window.addView(it, fill()) } }
  }

  fun lift() {
    // JavaScript calls it again when the app is in front.
    if (!isInFront || !hasLeft) return
    val mine = turn
    // What JavaScript has drawn just now comes to the screen with the next picture. Not asked of a cover:
    // the sheet below it may be gone by then, and would never answer.
    val frames = Choreographer.getInstance()
    frames.postFrameCallback { frames.postFrameCallback { if (mine == turn) remove() } }
  }

  private fun remove() {
    hasLeft = false
    covers.forEach { (it.parent as? ViewGroup)?.removeView(it) }
    covers.clear()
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
