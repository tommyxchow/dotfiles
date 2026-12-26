// The button. Opening this app turns Mac mode on, and it's in the menu bar for as long as that lasts: how long is left, and Turn
// Off. It decides nothing itself. `mac-mode hold` does (mac.mjs), tells it what to show one line of JSON at a time, and closes
// everything when this app ends in any way, since this app holds its stdin.
import AppKit

/// Does this on the main thread even while a box is open, which holds up what's sent to DispatchQueue.main from inside it. Otherwise
/// a box that asks to turn it on would stay there after it's been turned off somewhere else.
private func onMain(_ work: @escaping () -> Void) {
    RunLoop.main.perform(inModes: [.common], block: work)
    CFRunLoopWakeUp(CFRunLoopGetMain())
}

final class Button: NSObject, NSApplicationDelegate {
    private let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let menu = NSMenu()
    private let first = NSMenuItem(title: "Opening…", action: nil, keyEquivalent: "")
    private let second = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    private let battery = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    private let hold = Process()
    private let said = Pipe()
    private let told = Pipe()
    private var rest = Data()
    private var until: Date?
    private var over = false
    private var macIsLeaving = false
    private var clock: Timer?

    func applicationDidFinishLaunching(_: Notification) {
        // Without this macOS can open an app again by itself after a restart, and opening it is what turns the mode on.
        NSApp.disableRelaunchOnLogin()
        signal(SIGPIPE, SIG_IGN)
        item.button?.image = NSImage(systemSymbolName: "laptopcomputer.and.arrow.down", accessibilityDescription: "Mac Mode")
        item.button?.imagePosition = .imageLeading
        item.button?.title = "…"
        menu.autoenablesItems = false
        for each in [first, second, battery] {
            each.isEnabled = false
            menu.addItem(each)
        }
        second.isHidden = true
        battery.isHidden = true
        menu.addItem(.separator())
        let off = NSMenuItem(title: "Turn Off", action: #selector(turnOff), keyEquivalent: "")
        off.target = self
        menu.addItem(off)
        item.menu = menu

        NSWorkspace.shared.notificationCenter.addObserver(
            self, selector: #selector(leaving), name: NSWorkspace.willPowerOffNotification, object: nil)
        start()
    }

    /// Pressing the app again while it's on shows the menu, where Turn Off is.
    func applicationShouldHandleReopen(_: NSApplication, hasVisibleWindows _: Bool) -> Bool {
        item.button?.performClick(nil)
        return false
    }

    private func start() {
        guard let run = Bundle.main.object(forInfoDictionaryKey: "MacModeRun") as? String else {
            return end("Mac Mode couldn't start", "This app isn't whole. Run mac-mode setup again.")
        }
        hold.executableURL = URL(fileURLWithPath: run)
        hold.arguments = ["hold"]
        hold.standardInput = told
        hold.standardOutput = said
        let errors = Pipe()
        hold.standardError = errors
        said.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let data = handle.availableData
            if data.isEmpty { handle.readabilityHandler = nil }
            onMain { self?.hear(data) }
        }
        hold.terminationHandler = { [weak self] _ in
            let last = String(decoding: errors.fileHandleForReading.availableData, as: UTF8.self)
            onMain {
                // It says so itself when it closes, so one that ends without a word was stopped by something else.
                self?.end("Mac Mode is off", last.isEmpty ? "It stopped by itself, so nothing is open." : last)
            }
        }
        do { try hold.run() } catch { end("Mac Mode couldn't start", error.localizedDescription) }
    }

    private func hear(_ data: Data) {
        rest.append(data)
        while let newline = rest.firstIndex(of: 10) {
            let line = rest[rest.startIndex..<newline]
            rest = Data(rest[rest.index(after: newline)...])
            if let told = try? JSONSerialization.jsonObject(with: Data(line)) as? [String: Any] { show(told) }
        }
    }

    private func show(_ told: [String: Any]) {
        switch told["state"] as? String {
        case "ask":
            let yes = alert(told["title"] as? String ?? "", told["text"] as? String ?? "", told["button"] as? String ?? "Turn On", "Cancel")
            if !yes { over = true }
            tell(yes ? "yes" : "no")
            if !yes { NSApp.terminate(nil) }
        case "open":
            until = (told["until"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) }
            let pc = told["pc"] as? String ?? "The PC"
            second.title = told["connected"] as? Bool == true ? "\(pc) Is Connected" : "\(pc) Isn’t Connected"
            second.isHidden = false
            if let ms = told["batteryUntil"] as? Double {
                battery.title = "Unplugged, Turns Off at \(clockTime(Date(timeIntervalSince1970: ms / 1000)))"
                battery.isHidden = false
            } else {
                battery.isHidden = true
            }
            tick()
            if clock == nil {
                clock = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in self?.tick() }
            }
        case "closed":
            let why = told["why"] as? String ?? ""
            if told["byHand"] as? Bool == true { over = true; NSApp.terminate(nil) } else { end("Mac Mode is off", why.prefix(1).uppercased() + why.dropFirst() + ".") }
        default:
            break
        }
    }

    private func tick() {
        guard let until else { return }
        let minutes = max(0, Int((until.timeIntervalSinceNow / 60).rounded(.up)))
        item.button?.title = minutes > 60 ? "\(Int((Double(minutes) / 60).rounded()))h" : "\(minutes)m"
        let today = Calendar.current.isDateInToday(until)
        first.title = "On Until \(clockTime(until))\(today ? "" : " Tomorrow")"
    }

    private func clockTime(_ date: Date) -> String {
        date.formatted(date: .omitted, time: .shortened)
    }

    private func tell(_ line: String) {
        try? told.fileHandleForWriting.write(contentsOf: Data("\(line)\n".utf8))
    }

    @objc private func turnOff() {
        first.title = "Turning Off…"
        item.button?.title = "…"
        tell("off")
        // It answers within a moment. Without an answer, killing it leaves nothing to get in by.
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [self] in
            if hold.isRunning { kill(hold.processIdentifier, SIGKILL) }
            over = true
            NSApp.terminate(nil)
        }
    }

    @objc private func leaving() {
        over = true
        macIsLeaving = true
        tell("leaving")
    }

    func applicationShouldTerminate(_: NSApplication) -> NSApplication.TerminateReply {
        if !over, hold.isRunning { tell("off") }
        return .terminateNow
    }

    private func end(_ title: String, _ text: String) {
        if over {
            // Another app can still stop a restart, and then this mustn't go on saying it's on.
            if macIsLeaving { NSApp.terminate(nil) }
            return
        }
        over = true
        item.button?.title = "Off"
        first.title = "Off"
        second.isHidden = true
        battery.isHidden = true
        _ = alert(title, text.trimmingCharacters(in: .whitespacesAndNewlines), "OK", nil)
        NSApp.terminate(nil)
    }

    private func alert(_ title: String, _ text: String, _ button: String, _ other: String?) -> Bool {
        let box = NSAlert()
        box.messageText = title
        box.informativeText = text
        box.addButton(withTitle: button)
        if let other { box.addButton(withTitle: other) }
        // One that nobody has read mustn't keep the Mac from restarting.
        box.window.preventsApplicationTerminationWhenModal = false
        NSApp.activate(ignoringOtherApps: true)
        return box.runModal() == .alertFirstButtonReturn
    }
}

/// The app's own picture, drawn from Apple's symbols, so there's no image to keep.
func drawIcon(into folder: String) throws {
    try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
    for (points, scale) in [(16, 1), (16, 2), (32, 1), (32, 2), (128, 1), (128, 2), (256, 1), (256, 2), (512, 1), (512, 2)] {
        let side = CGFloat(points * scale)
        let bitmap = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: Int(side), pixelsHigh: Int(side), bitsPerSample: 8, samplesPerPixel: 4,
            hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
        // macOS's own icons fill 824 of 1024.
        let box = NSRect(x: 0, y: 0, width: side, height: side).insetBy(dx: side * 0.0977, dy: side * 0.0977)
        NSGradient(starting: .systemGreen, ending: NSColor(red: 0.07, green: 0.45, blue: 0.25, alpha: 1))!
            .draw(in: NSBezierPath(roundedRect: box, xRadius: box.width * 0.225, yRadius: box.width * 0.225), angle: -90)
        let look = NSImage.SymbolConfiguration(pointSize: side * 0.36, weight: .medium).applying(.init(paletteColors: [.white]))
        if let symbol = NSImage(systemSymbolName: "laptopcomputer", accessibilityDescription: nil)?.withSymbolConfiguration(look) {
            symbol.draw(in: NSRect(
                x: (side - symbol.size.width) / 2, y: (side - symbol.size.height) / 2,
                width: symbol.size.width, height: symbol.size.height))
        }
        NSGraphicsContext.restoreGraphicsState()
        let name = "icon_\(points)x\(points)\(scale == 2 ? "@2x" : "").png"
        try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(folder)/\(name)"))
    }
}

if CommandLine.arguments.count == 3, CommandLine.arguments[1] == "--icon" {
    try drawIcon(into: CommandLine.arguments[2])
} else {
    let button = Button()
    NSApplication.shared.delegate = button
    NSApplication.shared.setActivationPolicy(.accessory)
    NSApplication.shared.run()
}
