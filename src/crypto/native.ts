import { Capacitor, registerPlugin } from '@capacitor/core';

interface SecureKeyPlugin {
  /** Returns this device's storage secret, unwrapped by a key held in Android Keystore. */
  getOrCreate(): Promise<{ secret: string }>;
}
const SecureKey = registerPlugin<SecureKeyPlugin>('SecureKey');

export const nativeSecret = async () => (Capacitor.getPlatform() === 'android' ? (await SecureKey.getOrCreate()).secret : undefined);
