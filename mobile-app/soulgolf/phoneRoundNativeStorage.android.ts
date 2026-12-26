import {requireOptionalNativeModule} from 'expo-modules-core';
import {createAndroidPhoneRoundStorage,type AndroidRoundVault} from './androidPhoneRoundStorage';
import type {DeviceGolfBagStorage} from './touchTarget/deviceMemberBag';

const vault=requireOptionalNativeModule<AndroidRoundVault & Partial<DeviceGolfBagStorage>>('SoulGolfRoundStorage');
export const devicePhoneRoundStorage=vault?createAndroidPhoneRoundStorage(vault):undefined;
export const deviceGolfBagStorage=vault??undefined;
export const scoreStorageDevice='device';
