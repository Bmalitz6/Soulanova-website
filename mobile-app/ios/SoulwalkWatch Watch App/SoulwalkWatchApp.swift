//
//  SoulwalkWatchApp.swift
//  SoulwalkWatch Watch App
//
//  Created by Bobby  on 10/30/26.
//

import SwiftUI

@main
struct SoulwalkWatch_Watch_AppApp: App {
    @WKApplicationDelegateAdaptor(SoulWalkApplicationDelegate.self) var delegate
    var body: some Scene {
        WindowGroup {
            SoulWalkWatchView()
        }
    }
}
