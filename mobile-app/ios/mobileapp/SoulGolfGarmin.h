#import <React/RCTBridgeModule.h>

@interface SoulGolfGarmin : NSObject <RCTBridgeModule>
+ (BOOL)handleDeviceSelectionURL:(NSURL *)url NS_SWIFT_NAME(handleDeviceSelection(_:));
@end
