// swift-tools-version: 6.2
// ScapeKit: the Apple app's model, HTTP client, offline store and sync engine.
// No UI and no third-party dependencies, so it is testable with `swift test`.
import PackageDescription

let package = Package(
    name: "ScapeKit",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [
        .library(name: "ScapeKit", targets: ["ScapeKit"]),
    ],
    targets: [
        .target(name: "ScapeKit"),
        .testTarget(name: "ScapeKitTests", dependencies: ["ScapeKit"]),
    ]
)
