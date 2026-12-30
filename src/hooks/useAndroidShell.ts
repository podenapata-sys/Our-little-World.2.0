import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useSession } from '@/contexts/AppContext';

/** Back button, wake-up and notification taps on Android. Does nothing in a browser. */
export function useAndroidShell() {
  const navigate = useNavigate();
  const { engine } = useSession();
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handles = [
      App.addListener('backButton', ({ canGoBack }) => {
        const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
        if (dialog) dialog.close();
        else if (canGoBack && location.hash !== '#/') navigate(-1);
        else void App.minimizeApp();
      }),
      App.addListener('resume', () => {
        engine?.retry();
        engine?.visibilityChanged();
      }),
      PushNotifications.addListener('pushNotificationActionPerformed', () => navigate('/chat')),
    ];
    return () => handles.forEach((h) => void h.then((l) => l.remove()));
  }, [navigate, engine]);
}
