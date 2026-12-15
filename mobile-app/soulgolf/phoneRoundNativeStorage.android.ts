import {requireOptionalNativeModule} from 'expo-modules-core';
import {createAndroidPhoneRoundStorage,type AndroidRoundVault} from './androidPhoneRoundStorage';

const vault=requireOptionalNativeModule<AndroidRoundVault>('SoulGolfRoundStorage');
export const devicePhoneRoundStorage=vault?createAndroidPhoneRoundStorage(vault):undefined;
export const scoreStorageDevice='device';
