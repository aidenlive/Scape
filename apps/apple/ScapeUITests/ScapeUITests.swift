import XCTest

/// End-to-end journeys against a running Scape server, with screenshots
/// attached to the result bundle (scripts/screenshots.sh collects them).
///
/// Needs a server seeded with the development accounts:
///   make build && make seed && make up
/// and, for a device other than the simulator host, SCAPE_TEST_SERVER.
final class ScapeUITests: XCTestCase {
    private var app: XCUIApplication!
    private var server: String { ProcessInfo.processInfo.environment["SCAPE_TEST_SERVER"] ?? "http://localhost:8080" }

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-uitest-reset"]
        app.launch()
    }

    func testSignInBrowseAndPlay() throws {
        shot("01-onboarding")
        let field = app.textFields["music.example.com"]
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText(server)
        app.buttons["Continue"].tap()

        let email = app.textFields["Email"]
        XCTAssertTrue(email.waitForExistence(timeout: 10), "Couldn't reach \(server)")
        email.tap()
        email.typeText("admin@scape.station.center")
        let password = app.secureTextFields["Password"]
        password.tap()
        password.typeText("demo-placeholder-password")
        shot("02-sign-in")
        app.buttons["Sign In"].tap()

        XCTAssertTrue(app.navigationBars["Home"].waitForExistence(timeout: 15))
        sleep(2)
        shot("03-home")

        app.tabBars.buttons["Library"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Library"].waitForExistence(timeout: 5))
        shot("04-library")

        let project = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Seed Sessions'")).firstMatch
        if project.waitForExistence(timeout: 5) {
            project.tap()
            sleep(1)
            shot("05-project")
            let play = app.buttons["Play"].firstMatch
            if play.exists { play.tap(); sleep(3) }
            shot("06-project-playing")
            let track = app.cells.firstMatch
            if track.exists {
                track.tap()
                sleep(1)
                shot("07-track")
            }
            app.buttons["Open Now Playing"].firstMatch.tap()
            if app.buttons["Close"].waitForExistence(timeout: 3) {
                shot("08-now-playing")
                XCUIDevice.shared.orientation = .landscapeLeft
                sleep(1)
                shot("09-now-playing-landscape")
                XCUIDevice.shared.orientation = .portrait
                app.buttons["Close"].tap()
            }
        }

        app.tabBars.buttons["Studio"].firstMatch.tap()
        shot("10-studio")
        app.tabBars.buttons["Activity"].firstMatch.tap()
        shot("11-activity")
        app.tabBars.buttons["Home"].firstMatch.tap()
        app.buttons["Account and settings"].tap()
        XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 5))
        shot("12-settings")
    }

    func testLaunchPerformance() throws {
        measure(metrics: [XCTApplicationLaunchMetric()]) { XCUIApplication().launch() }
    }

    private func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = "\(name)-\(UIDevice.current.name)-\(XCUIDevice.shared.orientation.isLandscape ? "landscape" : "portrait")"
        a.lifetime = .keepAlways
        add(a)
    }
}
