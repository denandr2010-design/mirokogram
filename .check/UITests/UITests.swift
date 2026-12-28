import XCTest

@MainActor final class UITests: XCTestCase {
    var app: XCUIApplication!
    var prefix = ""

    override func setUp() { continueAfterFailure = true }

    func note(_ text: String) {
        var request = URLRequest(url: URL(string: "http://localhost:8000/log")!)
        request.httpMethod = "POST"; request.httpBody = "STEP \(text)".data(using: .utf8)
        let done = expectation(description: "note"); URLSession.shared.dataTask(with: request) { _, _, _ in done.fulfill() }.resume(); wait(for: [done], timeout: 5)
    }
    func shot(_ name: String) {
        var request = URLRequest(url: URL(string: "http://localhost:8000/shot/\(prefix)-\(name)")!)
        request.httpMethod = "POST"; request.timeoutInterval = 60
        let done = expectation(description: "shot"); URLSession.shared.dataTask(with: request) { _, _, _ in done.fulfill() }.resume(); wait(for: [done], timeout: 60)
    }
    func pause(_ seconds: Double) { Thread.sleep(forTimeInterval: seconds) }
    func at(_ x: Double, _ y: Double) -> XCUICoordinate { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)) }
    var width: Double { app.frame.width }
    var height: Double { app.frame.height }
    func step(_ name: String, _ seconds: Double = 3, _ action: () -> Void) { note(name); action(); pause(seconds); shot(name) }
    // The page tells where the field is
    func buttons() -> Double { ask("buttons") }
    func field() -> Double { ask("field") }
    func ask(_ what: String) -> Double {
        var y = height - 55
        let done = expectation(description: "field")
        URLSession.shared.dataTask(with: URL(string: "http://localhost:8000/\(what)")!) { data, _, _ in if let data, let text = String(data: data, encoding: .utf8), let value = Double(text), value > 0 { y = value }; done.fulfill() }.resume()
        wait(for: [done], timeout: 5); return y
    }
    func type(_ text: String) {
        guard app.keyboards.firstMatch.waitForExistence(timeout: 12) else { note("NO KEYBOARD"); return }
        app.typeText(text)
    }
    func input() { at(170, field()).tap() }
    func openChat(_ name: String) { at(200, ["Анна": 255, "Коля": 400, "Боб": 465][name]!).tap() }
    func back() { at(30, 88).tap() }

    func testInApp() {
        app = XCUIApplication(); app.launch(); prefix = "app"
        walk()
    }

    func walk() {
        pause(30); shot("list")
        note("music"); pause(0.1)
        for index in 0..<4 { shot("bar\(index)") }
        pause(4); shot("wave")
        step("station", 6) {}
        step("next", 3) { at(260, 380).press(forDuration: 0.02, thenDragTo: at(60, 384), withVelocity: .fast, thenHoldForDuration: 0) }
        step("next2", 3) { at(260, 380).press(forDuration: 0.02, thenDragTo: at(60, 384), withVelocity: .fast, thenHoldForDuration: 0) }
        step("stations", 2) { at(330, height - 170).press(forDuration: 0.02, thenDragTo: at(60, height - 172), withVelocity: .fast, thenHoldForDuration: 0) }
        step("stationsback", 2) { at(120, height - 170).press(forDuration: 0.02, thenDragTo: at(380, height - 172), withVelocity: .fast, thenHoldForDuration: 0) }
        step("liked", 4) {}
        step("player", 4) {}
        step("home", 3) { XCUIDevice.shared.press(.home) }
        step("return", 4) { app.activate() }
        step("wave2", 4) {}
        step("exit", 4) {}
    }
}
