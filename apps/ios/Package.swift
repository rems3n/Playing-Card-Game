// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "TableCore", platforms: [.macOS(.v13), .iOS(.v17)], targets: [
    .target(name: "TableCore", path: "Core"),
    .testTarget(name: "TableCoreTests", dependencies: ["TableCore"], path: "Tests")
])
