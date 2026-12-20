'use client';

import { useEffect, useState } from 'react';

export interface MotionPreferences {
  reducedMotion: boolean;
  saveData: boolean;
  webglSupported: boolean;
  isMobile: boolean;
}

export function useMotionPreferences(): MotionPreferences {
  const [prefs, setPrefs] = useState<MotionPreferences>({
    reducedMotion: false,
    saveData: false,
    webglSupported: true,
    isMobile: false,
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mobileMq = window.matchMedia('(max-width: 767px)');
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;

    let webglOk = false;
    try {
      const testCanvas = document.createElement('canvas');
      webglOk = Boolean(
        testCanvas.getContext('webgl2') ||
          testCanvas.getContext('webgl') ||
          testCanvas.getContext('experimental-webgl')
      );
    } catch {
      webglOk = false;
    }

    const update = () => {
      setPrefs({
        reducedMotion: mq.matches,
        saveData: Boolean(conn?.saveData),
        webglSupported: webglOk,
        isMobile: mobileMq.matches,
      });
    };

    update();
    mq.addEventListener('change', update);
    mobileMq.addEventListener('change', update);
    return () => {
      mq.removeEventListener('change', update);
      mobileMq.removeEventListener('change', update);
    };
  }, []);

  return prefs;
}
