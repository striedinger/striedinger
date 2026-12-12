import AppKit
import CoreGraphics

final class HotkeyMonitor {
    static let triggerKeyCode: Int64 = 61
    static let triggerFlagMask: UInt64 = 0x40
    static let escapeKeyCode: Int64 = 53

    var onPress: ((_ shiftHeld: Bool) -> Void)?
    var onRelease: (() -> Void)?
    var onEscape: (() -> Bool)?

    private var tap: CFMachPort?
    private var isDown = false

    @discardableResult
    func start() -> Bool {
        guard tap == nil else { return true }
        let mask = (1 << CGEventType.flagsChanged.rawValue) | (1 << CGEventType.keyDown.rawValue)
        let callback: CGEventTapCallBack = { _, type, event, refcon in
            guard let refcon else { return Unmanaged.passUnretained(event) }
            let monitor = Unmanaged<HotkeyMonitor>.fromOpaque(refcon).takeUnretainedValue()
            return monitor.handle(type: type, event: event)
        }
        guard let tap = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .defaultTap,
            eventsOfInterest: CGEventMask(mask),
            callback: callback,
            userInfo: Unmanaged.passUnretained(self).toOpaque()
        ) else { return false }

        self.tap = tap
        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
        return true
    }

    private func handle(type: CGEventType, event: CGEvent) -> Unmanaged<CGEvent>? {
        switch type {
        case .tapDisabledByTimeout, .tapDisabledByUserInput:
            if let tap { CGEvent.tapEnable(tap: tap, enable: true) }

        case .flagsChanged:
            let code = event.getIntegerValueField(.keyboardEventKeycode)
            guard code == Self.triggerKeyCode else { break }
            let down = event.flags.rawValue & Self.triggerFlagMask != 0
            if down && !isDown {
                isDown = true
                let shift = event.flags.contains(.maskShift)
                DispatchQueue.main.async { self.onPress?(shift) }
            } else if !down && isDown {
                isDown = false
                DispatchQueue.main.async { self.onRelease?() }
            }

        case .keyDown:
            if event.getIntegerValueField(.keyboardEventKeycode) == Self.escapeKeyCode,
               onEscape?() == true {
                return nil
            }

        default:
            break
        }
        return Unmanaged.passUnretained(event)
    }
}
