import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import type { InstallPrompt } from '../types';
import { useApp } from '../store/app-store';
export function usePwa() {
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [online, setOnline] = useState(navigator.onLine);
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError: () =>
      useApp
        .getState()
        .toast('Offline caching is unavailable. Open on HTTPS or localhost.', 'error'),
  });
  useEffect(() => {
    const install = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const status = () => setOnline(navigator.onLine);
    const installed = () => setPrompt(undefined);
    window.addEventListener('beforeinstallprompt', install);
    window.addEventListener('appinstalled', installed);
    window.addEventListener('online', status);
    window.addEventListener('offline', status);
    return () => {
      window.removeEventListener('beforeinstallprompt', install);
      window.removeEventListener('appinstalled', installed);
      window.removeEventListener('online', status);
      window.removeEventListener('offline', status);
    };
  }, []);
  return {
    canInstall: !!prompt,
    online,
    needRefresh,
    offlineReady,
    update: () => updateServiceWorker(true),
    install: async () => {
      if (!prompt) return;
      await prompt.prompt();
      await prompt.userChoice;
      setPrompt(undefined);
    },
  };
}
