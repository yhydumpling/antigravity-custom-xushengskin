import Foundation
import CoreGraphics
import AppKit

struct WindowState {
    var found: Bool = false
    var processAlive: Bool = false
    var minimized: Bool = false
    var maximized: Bool = false
    var x: Int = 0
    var y: Int = 0
    var w: Int = 0
    var h: Int = 0
}

final class AtomicFlags {
    private let lock = NSLock()
    private var _running = true
    private var _syncOn = false
    private var _prepareReveal = false

    var running: Bool {
        get { lock.lock(); defer { lock.unlock() }; return _running }
        set { lock.lock(); defer { lock.unlock() }; _running = newValue }
    }

    var syncOn: Bool {
        get { lock.lock(); defer { lock.unlock() }; return _syncOn }
        set { lock.lock(); defer { lock.unlock() }; _syncOn = newValue }
    }

    func requestReveal() {
        lock.lock()
        _prepareReveal = true
        lock.unlock()
    }

    func consumeReveal() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        if _prepareReveal {
            _prepareReveal = false
            return true
        }
        return false
    }
}

func emitLine(_ text: String) {
    print(text)
    fflush(stdout)
}

func findTargetApps(named targetName: String, ownPid: pid_t) -> [NSRunningApplication] {
    let needle = targetName.lowercased()
    return NSWorkspace.shared.runningApplications.filter { app in
        if app.processIdentifier == ownPid { return false }
        let locName = (app.localizedName ?? "").lowercased()
        let exeName = (app.executableURL?.deletingPathExtension().lastPathComponent ?? "").lowercased()
        return locName == needle || exeName == needle
    }
}

func isLikelyFullOrMaximized(_ rect: CGRect) -> Bool {
    for screen in NSScreen.screens {
        let f = screen.frame
        let v = screen.visibleFrame
        let tol: CGFloat = 14.0
        if abs(rect.width - f.width) <= tol && abs(rect.height - f.height) <= tol {
            return true
        }
        if abs(rect.width - v.width) <= tol && abs(rect.height - v.height) <= tol {
            return true
        }
    }
    return false
}

func findTargetWindow(targetName: String, ownPid: pid_t) -> WindowState {
    var state = WindowState()
    let apps = findTargetApps(named: targetName, ownPid: ownPid)
    let pids = Set(apps.map { $0.processIdentifier })
    state.processAlive = !pids.isEmpty
    if !state.processAlive {
        return state
    }

    let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
    guard let list = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] else {
        return state
    }

    var bestArea: CGFloat = -1
    var bestRect: CGRect = .zero

    for info in list {
        guard let ownerPid = info[kCGWindowOwnerPID as String] as? pid_t,
              pids.contains(ownerPid) else {
            continue
        }
        let layer = info[kCGWindowLayer as String] as? Int ?? 0
        if layer != 0 { continue }

        let alpha = info[kCGWindowAlpha as String] as? Double ?? 1.0
        if alpha <= 0.01 { continue }

        guard let boundsDict = info[kCGWindowBounds as String] as? NSDictionary,
              let rect = CGRect(dictionaryRepresentation: boundsDict) else {
            continue
        }
        if rect.width < 350 || rect.height < 250 { continue }

        let area = rect.width * rect.height
        if area > bestArea {
            bestArea = area
            bestRect = rect
        }
    }

    if bestArea > 0 {
        state.found = true
        state.x = Int(round(bestRect.origin.x))
        state.y = Int(round(bestRect.origin.y))
        state.w = Int(round(bestRect.width))
        state.h = Int(round(bestRect.height))
        state.maximized = isLikelyFullOrMaximized(bestRect)
    } else if apps.contains(where: { $0.isHidden }) {
        state.minimized = true
    }

    return state
}

func activateTargetApp(targetName: String, ownPid: pid_t) -> Bool {
    let apps = findTargetApps(named: targetName, ownPid: ownPid)
    guard let target = apps.first else { return false }
    if target.isHidden {
        target.unhide()
    }
    if #available(macOS 14.0, *) {
        target.activate()
    } else {
        target.activate(options: [.activateIgnoringOtherApps])
    }
    return true
}

func formatFindJson(_ s: WindowState) -> String {
    return "{\"found\":\(s.found ? "true" : "false"),\"minimized\":\(s.minimized ? "true" : "false"),\"maximized\":\(s.maximized ? "true" : "false"),\"x\":\(s.x),\"y\":\(s.y),\"w\":\(s.w),\"h\":\(s.h)}"
}

func formatLoopJson(_ s: WindowState) -> String {
    return "{\"found\":\(s.found ? "true" : "false"),\"processAlive\":\(s.processAlive ? "true" : "false"),\"minimized\":\(s.minimized ? "true" : "false"),\"maximized\":\(s.maximized ? "true" : "false"),\"x\":\(s.x),\"y\":\(s.y),\"w\":\(s.w),\"h\":\(s.h)}"
}

let args = CommandLine.arguments
let ownPid = ProcessInfo.processInfo.processIdentifier

if args.count >= 2 && args[1] == "--check" {
    emitLine("OK")
    exit(0)
}

if args.count >= 3 && args[1] == "--find" {
    let state = findTargetWindow(targetName: args[2], ownPid: ownPid)
    emitLine(formatFindJson(state))
    exit(0)
}

if args.count < 2 {
    fputs("Usage: mac-tracker <targetProcessName> [splashHwndOrUnused]\n", stderr)
    exit(1)
}

let targetProcessName = args[1]
let flags = AtomicFlags()

DispatchQueue.global(qos: .userInitiated).async {
    while let line = readLine() {
        let cmd = line.trimmingCharacters(in: .whitespacesAndNewlines)
        if cmd == "QUIT" {
            flags.running = false
            break
        } else if cmd == "SYNC_ON" {
            flags.syncOn = true
        } else if cmd == "PREPARE_REVEAL" {
            flags.requestReveal()
        }
    }
    flags.running = false
}

var lastEmit = ""
while flags.running {
    if flags.consumeReveal() {
        let ok = activateTargetApp(targetName: targetProcessName, ownPid: ownPid)
        emitLine("{\"event\":\"revealReady\",\"found\":\(ok ? "true" : "false")}")
    }

    let state = findTargetWindow(targetName: targetProcessName, ownPid: ownPid)
    let json = formatLoopJson(state)
    if json != lastEmit {
        lastEmit = json
        emitLine(json)
    }

    usleep(50_000)
}
