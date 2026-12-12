"""Exact-source SwiftUI comparisons. Local unsigned macOS capture only, no device build/install."""
from pathlib import Path
import subprocess,tempfile,json
root=Path(__file__).resolve().parents[2]
out=root/'docs/mobile-visuals-stracka-readiness-2026-11-14';out.mkdir(parents=True,exist_ok=True)
old=subprocess.check_output(['git','show','2f1b1cf:watchos/SoulWalkWatchView.swift'],cwd=root,text=True)
new=(root/'watchos/SoulWalkWatchView.swift').read_text()
def views(source):return source.split('// BEGIN SOURCE-RENDERED WATCH PRESENTATION',1)[1].split('// END SOURCE-RENDERED WATCH PRESENTATION',1)[0]
before=views(old).replace('GolfWatchDashboardContent','BaselineGolfWatchDashboardContent').replace('SoulWalkReadyContent','BaselineSoulWalkReadyContent')
for kind in ['SoulWatchStyle','SoulWatchModePicker','SoulWatchModeButton','SoulWatchAction']:before=before.replace(kind,'Baseline'+kind)
def walking(source):return source[source.index('    private var walkingScreen: some View {'):source.index('\n\n\nextension SoulWalkWorkout:')]
stubs='''
struct PreviewWorkout {
 enum State:String {case ready="Ready",completed="Completed",active="Active",paused="Paused",starting="Starting",recovering="Recovering",pausing="Pausing",resuming="Resuming",finishing="Finishing"}
 let state:State
 let seconds=137
 let miles:Double?=nil
 let steps:Int?=nil
 let heartRate:Double?=nil
 let activeCalories:Double?=nil
 let status="Workout recording"
 let cleaningUp=false
 func start() async {}
 func pause() {}
 func resume() {}
 func finish() {}
}
struct NowPlayingView:View {var body:some View {Text("Music")}}
'''
def wrapper(name,source):return f'''struct {name}:View {{
 let workout=PreviewWorkout(state:.active)
 @State var showingGolf=false
 @State var showingMusic=false
 let teal=Color(red:0.15,green:0.81,blue:0.69)
 var body:some View {{walkingScreen}}
'''+walking(source)+'\n'
fixture=json.loads((out/'watch-miniature-fixture.json').read_text())
features=[]
for shape in fixture['features']:
 rings=','.join('['+','.join(f'.init(x:{p["x"]},y:{p["y"]})' for p in ring)+']' for ring in shape['rings'])
 features.append(f'.init(kind:"{shape["kind"]}",rings:[{rings}])')
miniature='GolfMiniature(fixtureID:"DEMO:NORTH:7",hole:7,width:'+str(fixture['width'])+',height:'+str(fixture['height'])+',features:['+','.join(features)+'],observedAt:now,expiresAt:now.addingTimeInterval(30))'
runner=r'''
@main struct PreviewRunner {
 @MainActor static func main() {
  _=NSApplication.shared
  let now=Date()
  let fresh=GolfWatchPresentation(hole:7,distance:100,source:"SYNTHETIC",reachable:true,observedAt:now,expiresAt:now.addingTimeInterval(30),now:now)
  let miniature=MINIATURE_LITERAL
  let offline=GolfWatchPresentation(hole:7,distance:100,source:"SYNTHETIC",reachable:false,observedAt:now,expiresAt:now.addingTimeInterval(30),now:now)
  let empty=GolfWatchPresentation(hole:nil,distance:nil,source:"",reachable:true,observedAt:nil,expiresAt:nil,now:now)
  let stale=GolfWatchPresentation(hole:7,distance:100,source:"SYNTHETIC",reachable:true,observedAt:now.addingTimeInterval(-31),expiresAt:now.addingTimeInterval(-1),now:now)
  func render<V:View>(_ view:V,_ name:String,_ height:CGFloat=257,_ bottom:Bool=false) {
   let host=NSHostingView(rootView:view.frame(width:211,height:height).environment(\.colorScheme,.dark).background(Color.black))
   host.frame=NSRect(x:0,y:0,width:211,height:height)
   let window=NSWindow(contentRect:host.frame,styleMask:[.borderless],backing:.buffered,defer:false)
   window.contentView=host;window.isReleasedWhenClosed=false;window.setFrameOrigin(NSPoint(x:-10000,y:-10000));window.orderFront(nil)
   host.layoutSubtreeIfNeeded();window.display();RunLoop.main.run(until:Date().addingTimeInterval(0.2))
   if bottom {
    func scroll(_ view:NSView)->NSScrollView? {
     if let s=view as? NSScrollView {return s}
     for child in view.subviews {if let s=scroll(child) {return s}}
     return nil
    }
    if let s=scroll(host),let doc=s.documentView {doc.scroll(NSPoint(x:0,y:max(0,doc.bounds.height-s.contentSize.height)));s.reflectScrolledClipView(s.contentView)}
    RunLoop.main.run(until:Date().addingTimeInterval(0.1));window.display()
   }
   guard let rep=host.bitmapImageRepForCachingDisplay(in:host.bounds) else {fatalError("bitmap failed")}
   host.cacheDisplay(in:host.bounds,to:rep)
   guard let data=rep.representation(using:.png,properties:[:]) else {fatalError("PNG failed")}
   try! data.write(to:URL(fileURLWithPath:CommandLine.arguments[1]).appendingPathComponent(name+".png"))
   window.orderOut(nil);window.close()
  }
  render(BaselineGolfWatchDashboardContent(display:fresh,onSoulWalk:{},onDetails:{}),"before-watch-golf")
  render(BaselineGolfWatchDashboardContent(display:empty,onSoulWalk:{},onDetails:{}),"before-watch-empty")
  render(BaselineSoulWalkReadyContent(onStart:{},onGolf:{},onMusic:{}),"before-watch-ready")
  render(BeforeActiveWalk(),"before-watch-active")
  render(GolfWatchDashboardContent(display:fresh,onSoulWalk:{},onDetails:{}),"after-watch-geometry-unavailable")
  render(GolfWatchDashboardContent(display:fresh,miniature:miniature,onSoulWalk:{},onDetails:{}),"after-watch-validated-synthetic-geometry")
  render(GolfWatchDashboardContent(display:offline,miniature:miniature,onSoulWalk:{},onDetails:{}),"after-watch-disconnected")
  render(GolfWatchDashboardContent(display:empty,onSoulWalk:{},onDetails:{}),"after-watch-empty")
  render(GolfWatchDashboardContent(display:stale,miniature:miniature,onSoulWalk:{},onDetails:{}),"after-watch-stale")
  render(SoulWalkReadyContent(onStart:{},onGolf:{},onMusic:{}),"after-watch-ready")
  render(AfterActiveWalk(),"after-watch-active")
  render(BeforeActiveWalk(),"before-watch-active-controls",257,true)
  render(AfterActiveWalk(),"after-watch-active-controls",257,true)
  render(SoulWatchModePicker(golfSelected:true,onGolf:{},onWalk:{}).padding(.horizontal,10).foregroundStyle(.white),"after-watch-buttons-golf",64)
  render(SoulWatchModePicker(golfSelected:false,onGolf:{},onWalk:{}).padding(.horizontal,10).foregroundStyle(.white),"after-watch-buttons-walk",64)
  print("15 exact-source SwiftUI captures; synthetic/missing-data fixtures only. No device build, session or connectivity.")
 }
}
'''.replace('\\.colorScheme','\.colorScheme').replace('\\"','"')
with tempfile.TemporaryDirectory(prefix='soulanova-watch-design-') as temp:
 source=Path(temp)/'Preview.swift';source.write_text('import SwiftUI\nimport AppKit\n'+(root/'watchos/WorkoutTimeline.swift').read_text()+before+views(new)+stubs+wrapper('BeforeActiveWalk',old)+wrapper('AfterActiveWalk',new)+runner.replace('MINIATURE_LITERAL',miniature))
 exe=Path(temp)/'preview';subprocess.run(['swiftc','-parse-as-library','-D','DEBUG',str(source),'-o',str(exe)],check=True);subprocess.run([str(exe),str(out)],check=True)
