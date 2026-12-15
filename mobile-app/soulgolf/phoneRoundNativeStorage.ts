import {NativeModules} from 'react-native';
import type {PhoneFieldRoundStorage} from './phoneRoundStorage';

export const devicePhoneRoundStorage=NativeModules.SoulWalkWatchConnectivityModule as PhoneFieldRoundStorage|undefined;
export const scoreStorageDevice='iPhone';
