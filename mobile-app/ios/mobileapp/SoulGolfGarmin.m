#import "SoulGolfGarmin.h"
#import <ConnectIQ/ConnectIQ.h>
#import <UIKit/UIKit.h>

static NSString *const callbackScheme = @"soulanova-garmin";
static NSString *const appUUID = @"0cc4204b-c7a7-4651-b24f-80813f664b7b";

@interface SoulGolfGarmin () <IQDeviceEventDelegate>
@property (copy) NSString *member;
@property (strong) IQDevice *device;
@property BOOL ready;
@end

@implementation SoulGolfGarmin
RCT_EXPORT_MODULE()
static __weak SoulGolfGarmin *selectingModule;

+ (BOOL)requiresMainQueueSetup { return NO; }

RCT_EXPORT_METHOD(select:(NSString *)member resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async(dispatch_get_main_queue(), ^{
    ConnectIQ *sdk = [ConnectIQ sharedInstance];
    static dispatch_once_t once;
    dispatch_once(&once, ^{ [sdk initializeWithUrlScheme:callbackScheme uiOverrideDelegate:nil]; });
    [sdk unregisterForAllDeviceEvents:self];
    self.device = nil;
    self.ready = NO;
    self.member = member;
    selectingModule = self;
    [sdk showConnectIQDeviceSelection];
    resolve(nil);
  });
}

+ (BOOL)handleDeviceSelectionURL:(NSURL *)url
{
  if (![url.scheme.lowercaseString isEqualToString:callbackScheme]) return NO;
  SoulGolfGarmin *module = selectingModule;
  selectingModule = nil;
  if (!module) return YES;
  ConnectIQ *sdk = [ConnectIQ sharedInstance];
  NSArray *devices = [sdk parseDeviceSelectionResponseFromURL:url];
  NSMutableArray<IQDevice *> *supported = [NSMutableArray array];
  for (id item in devices) {
    if (![item isKindOfClass:IQDevice.class]) continue;
    IQDevice *device = item;
    NSString *folded = [device.modelName.lowercaseString stringByFoldingWithOptions:NSDiacriticInsensitiveSearch locale:nil];
    NSString *model = [[folded componentsSeparatedByCharactersInSet:NSCharacterSet.alphanumericCharacterSet.invertedSet] componentsJoinedByString:@""];
    if ([model isEqualToString:@"fenix5s"] || [model isEqualToString:@"fenix5ssapphire"] ||
        [model isEqualToString:@"fenix5splus"] || [model isEqualToString:@"fenix5splussapphire"]) {
      [supported addObject:device];
    }
  }
  if (supported.count == 1) {
    module.device = supported.firstObject;
    [sdk registerForDeviceEvents:module.device delegate:module];
  }
  return YES;
}

- (void)deviceStatusChanged:(IQDevice *)device status:(IQDeviceStatus)status
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if ([self.device.uuid isEqual:device.uuid] && status != IQDeviceStatus_Connected) self.ready = NO;
  });
}

- (void)deviceCharacteristicsDiscovered:(IQDevice *)device
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if ([self.device.uuid isEqual:device.uuid]) self.ready = YES;
  });
}

RCT_EXPORT_METHOD(send:(NSString *)member map:(NSDictionary *)map resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (![self.member isEqualToString:member] || !self.device) {
      reject(@"no_device", @"Choose one fēnix 5S or fēnix 5S Plus in Garmin Connect first.", nil);
      return;
    }
    NSNumber *deadline = map[@"expiresAt"];
    if (![deadline isKindOfClass:NSNumber.class] || deadline.doubleValue <= NSDate.date.timeIntervalSince1970) {
      reject(@"expired", @"The Garmin map expired. Reopen the hole and try again.", nil);
      return;
    }
    if (!self.ready) {
      reject(@"not_ready", @"Keep your Garmin nearby with Bluetooth on, then try again.", nil);
      return;
    }
    ConnectIQ *sdk = [ConnectIQ sharedInstance];
    IQApp *app = [IQApp appWithUUID:[[NSUUID alloc] initWithUUIDString:appUUID] storeUuid:nil device:self.device];
    [sdk sendMessage:map toApp:app progress:nil completion:^(IQSendMessageResult result) {
      if (result == IQSendMessageResult_Success) resolve(nil);
      else reject(@"send_failed", @"Could not send the map. Open SoulGolf on your Garmin and try again.", nil);
    } isTransient:YES];
  });
}
@end
