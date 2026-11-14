"""Render exact stateless Watch SwiftUI source locally on macOS, never an iPhone/Watch build."""
from pathlib import Path
import subprocess, tempfile
root=Path(__file__).resolve().parents[2]
out=root/'docs/mobile-premium-ux-review-2026-11-14'
out.mkdir(parents=True,exist_ok=True)
current=(root/'watchos/SoulWalkWatchView.swift').read_text()
views=current.split('// BEGIN SOURCE-RENDERED WATCH PRESENTATION',1)[1].split('// END SOURCE-RENDERED WATCH PRESENTATION',1)[0]
old=subprocess.check_output(['git','show','46c4e2c:watchos/SoulWalkWatchView.swift'],cwd=root,text=True)
legacy=old[old.index('    private var golfDashboard: some View {'):old.index('\n\n\nextension SoulWalkWorkout:')]
# The old source's enclosing struct ends at the end of this slice.
stub='''
struct LegacyWorkout {
 enum State: String { case ready="Ready",completed="Completed",active="Active",paused="Paused",starting="Starting",recovering="Recovering",pausing="Pausing",resuming="Resuming",finishing="Finishing" }
 let state:State = .ready
 let seconds=0
 let miles:Double?=nil
 let steps:Int?=nil
 let heartRate:Double?=nil
 let activeCalories:Double?=nil
 let status="Ready to walk"
 let cleaningUp=false
 func start() async {} 
 func pause() {} 
 func resume() {} 
 func finish() {}
}
struct LegacyGolf {
 let golfSource:String
 let golfReachable=true
 let golfHole:Int?
 let golfDistance:Double?
 let golfUpdatedAt:Date?
 let golfExpiresAt:Date?
}
struct NowPlayingView:View { var body:some View { Text("Music") } }
struct LegacyWatchPreview:View {
 let golf:LegacyGolf
 let walking:Bool
 let workout=LegacyWorkout()
 @State var showingGolf=true
 @State var showingMusic=false
 let teal=Color(red:0.15,green:0.81,blue:0.69)
 var body:some View { if walking { walkingScreen } else { golfDashboard } }
'''
runner='''
@main struct WatchPreviewRunner {
 @MainActor static func main() {
  _ = NSApplication.shared
  let now=Date()
  let fresh=GolfWatchPresentation(hole:7,distance:100,source:"SYNTHETIC",reachable:true,observedAt:now,expiresAt:now.addingTimeInterval(30),now:now)
  let empty=GolfWatchPresentation(hole:nil,distance:nil,source:"",reachable:true,observedAt:nil,expiresAt:nil,now:now)
  let expired=GolfWatchPresentation(hole:7,distance:100,source:"SYNTHETIC",reachable:true,observedAt:now.addingTimeInterval(-31),expiresAt:now.addingTimeInterval(-1),now:now)
  let legacyFresh=LegacyGolf(golfSource:"SYNTHETIC",golfHole:7,golfDistance:100,golfUpdatedAt:now,golfExpiresAt:now.addingTimeInterval(30))
  let legacyEmpty=LegacyGolf(golfSource:"",golfHole:nil,golfDistance:nil,golfUpdatedAt:nil,golfExpiresAt:nil)
  func render<V:View>(_ view:V,_ name:String) {
   let host=NSHostingView(rootView:view.frame(width:211,height:257).environment(\\.colorScheme,.dark).background(Color.black))
   host.frame=NSRect(x:0,y:0,width:211,height:257)
   let window=NSWindow(contentRect:host.frame,styleMask:[.borderless],backing:.buffered,defer:false)
   window.contentView=host
   window.isReleasedWhenClosed=false
   window.setFrameOrigin(NSPoint(x:-10000,y:-10000))
   window.orderFront(nil)
   host.layoutSubtreeIfNeeded()
   window.display()
   RunLoop.main.run(until:Date().addingTimeInterval(0.2))
   guard let rep=host.bitmapImageRepForCachingDisplay(in:host.bounds) else { fatalError("SwiftUI bitmap failed") }
   host.cacheDisplay(in:host.bounds,to:rep)
   guard let data=rep.representation(using:.png,properties:[:]) else { fatalError("SwiftUI PNG failed") }
   try! data.write(to:URL(fileURLWithPath:CommandLine.arguments[1]).appendingPathComponent(name+".png"))
   window.orderOut(nil)
   window.close()
  }
  render(LegacyWatchPreview(golf:legacyFresh,walking:false),"before-watch-golf")
  render(LegacyWatchPreview(golf:legacyEmpty,walking:false),"before-watch-empty")
  render(LegacyWatchPreview(golf:legacyEmpty,walking:true),"before-watch-ready")
  render(GolfWatchDashboardContent(display:fresh,onSoulWalk:{},onDetails:{}),"after-watch-golf")
  render(GolfWatchDashboardContent(display:empty,onSoulWalk:{},onDetails:{}),"after-watch-empty")
  render(GolfWatchDashboardContent(display:expired,onSoulWalk:{},onDetails:{}),"after-watch-stale")
  render(SoulWalkReadyContent(onStart:{},onGolf:{},onMusic:{}),"after-watch-ready")
  print("7 local SwiftUI source-rendered Watch previews; 211x257pt via NSHostingView; macOS SwiftUI source rendering. Synthetic/missing-data fixtures only.")
 }
}
'''
with tempfile.TemporaryDirectory(prefix='soulanova-watch-ux-preview-') as temp:
 source=Path(temp)/'Preview.swift';source.write_text('import SwiftUI\nimport AppKit\n'+(root/'watchos/WorkoutTimeline.swift').read_text()+views+'\n'+stub+legacy+'\n'+runner)
 exe=Path(temp)/'preview'
 subprocess.run(['swiftc','-parse-as-library','-D','DEBUG',str(source),'-o',str(exe)],check=True)
 subprocess.run([str(exe),str(out)],check=True)
