import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { firebaseApp } from '@/firebase/firebase';

/** Asks permission and returns this device's push address. Throws a readable error if it cannot. */
export async function enablePush(): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    // Registering without google-services.json would crash the app.
    if (import.meta.env.VITE_ANDROID_PUSH !== 'true') throw new Error('This version of the app was built without notifications.');
    if ((await PushNotifications.requestPermissions()).receive !== 'granted') throw new Error('Notifications are blocked in your phone settings.');
    return new Promise((resolve, reject) => {
      void PushNotifications.addListener('registration', (t) => resolve(t.value));
      void PushNotifications.addListener('registrationError', () => reject(new Error('This phone could not register for notifications.')));
      void PushNotifications.register();
    });
  }
  if (!firebaseApp || !(await isSupported())) {
    throw new Error('This browser does not support notifications. On iPhone, add the app to your Home Screen first.');
  }
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
  if (!vapidKey) throw new Error('Notifications have not been set up for this site yet.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked in your browser settings.');
  return getToken(getMessaging(firebaseApp), { vapidKey, serviceWorkerRegistration: await navigator.serviceWorker.ready });
}
