import {NativeModules} from 'react-native';
import type {PhoneFieldRoundStorage} from './phoneRoundStorage';
import type {DeviceGolfBagStorage} from './touchTarget/deviceMemberBag';

export const devicePhoneRoundStorage=NativeModules.SoulWalkWatchConnectivityModule as PhoneFieldRoundStorage|undefined;
export const deviceGolfBagStorage=NativeModules.SoulWalkWatchConnectivityModule as Partial<DeviceGolfBagStorage>|undefined;
export const scoreStorageDevice='iPhone';
