// What lies over the app as soon as it is no longer in front, so that the picture in the list of recent
// apps shows nothing of it. It looks as the app does while it starts. Only JavaScript takes it away,
// after it has drawn what belongs there: the lock page, or the page from before.

import UIKit

final class Cover {
  static let shared = Cover()

  /// On the lock page there is nothing to hide, and it would flicker behind the question of Face ID.
  /// If it is needed again while the app is not in front, it comes at once: the moment of leaving is over.
  var isNeeded = true {
    didSet {
      if isNeeded, hasBegun, UIApplication.shared.applicationState != .active { putOver() }
    }
  }
  private var views: [UIView] = []
  /// Goes up each time that the app leaves, so that an old `lift` never takes away a new cover.
  private var turn = 0
  private var hasBegun = false

  func begin() {
    guard !hasBegun else { return }
    hasBegun = true
    NotificationCenter.default.addObserver(
      self, selector: #selector(leaves), name: UIApplication.willResignActiveNotification, object: nil)
  }

  @objc private func leaves() {
    turn += 1
    if isNeeded { putOver() }
  }

  private func putOver() {
    guard views.isEmpty else { return }
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .filter { !$0.isHidden }
    views = windows.map { window in
      let view = Cover.make()
      view.frame = window.bounds
      view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      // The last one, so also over a sheet.
      window.addSubview(view)
      return view
    }
  }

  func lift() {
    // It hears that it is in front again later, and then JavaScript calls this again.
    guard UIApplication.shared.applicationState == .active else { return }
    let mine = turn
    // What JavaScript has drawn just now comes to the screen with the next picture.
    DispatchQueue.main.async {
      DispatchQueue.main.async { [self] in
        guard mine == turn else { return }
        views.forEach { $0.removeFromSuperview() }
        views = []
      }
    }
  }

  private static func make() -> UIView {
    let view = splash() ?? UIView()
    view.backgroundColor = .white
    // VoiceOver doesn't read what is below it.
    view.accessibilityViewIsModal = true
    return view
  }

  private static func splash() -> UIView? {
    let info = Bundle.main.object(forInfoDictionaryKey: "UILaunchStoryboardName")
    // Without the file, UIKit would end the app.
    guard let name = info as? String,
      Bundle.main.path(forResource: name, ofType: "storyboardc") != nil
    else { return nil }
    return UIStoryboard(name: name, bundle: .main).instantiateInitialViewController()?.view
  }
}
