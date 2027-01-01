// What JavaScript can call. Each is explained in modules/lock/index.ts, and has the same name there.

import Darwin
import ExpoModulesCore

public final class LockModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FamiliaLock")

    OnCreate { DispatchQueue.main.async { Cover.shared.begin() } }

    Function("now") { () -> Moment in
      Moment(boot: PhoneStart.id, ms: PhoneStart.milliseconds())
    }
    // Both go to the main thread in the order of the calls, as the pages that JavaScript draws do.
    Function("setNeeded") { (isNeeded: Bool) in
      DispatchQueue.main.async { Cover.shared.isNeeded = isNeeded }
    }
    Function("lift") { () in
      DispatchQueue.main.async { Cover.shared.lift() }
    }
  }
}

struct Moment: Record {
  @Field var boot: String?
  @Field var ms: Double = 0

  init() {}
  init(boot: String?, ms: Double) {
    self.boot = boot
    self.ms = ms
  }
}

/// When the phone was started. Nobody can set it, unlike the clock.
enum PhoneStart {
  /// Another one after each start. Nil if iOS doesn't say. It never leaves the phone.
  static let id: String? = {
    var size = 0
    guard sysctlbyname("kern.bootsessionuuid", nil, &size, nil, 0) == 0, size > 1 else { return nil }
    var letters = [CChar](repeating: 0, count: size)
    guard sysctlbyname("kern.bootsessionuuid", &letters, &size, nil, 0) == 0 else { return nil }
    let text = String(cString: letters)
    return text.isEmpty ? nil : text
  }()

  /// Since the start, also while the phone sleeps.
  static func milliseconds() -> Double {
    var base = mach_timebase_info_data_t()
    mach_timebase_info(&base)
    let nanoseconds = Double(mach_continuous_time()) * Double(base.numer) / Double(base.denom)
    return (nanoseconds / 1_000_000).rounded(.down)
  }
}
