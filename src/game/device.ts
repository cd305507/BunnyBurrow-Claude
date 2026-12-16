import { useEffect, useState } from 'react';
import { ControlScheme } from './types';

export interface DeviceInfo {
  isTouchDevice: boolean;
  isSmallScreen: boolean;
  label: string;
}

export function detectDeviceInfo(): DeviceInfo {
  if (typeof window === 'undefined') {
    return { isTouchDevice: false, isSmallScreen: false, label: 'Computer (Keyboard & Mouse)' };
  }

  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const anyCoarse = window.matchMedia?.('(any-pointer: coarse)').matches ?? false;
  const maxTouch = navigator.maxTouchPoints ?? 0;
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent || '',
  );
  const isSmallScreen = window.innerWidth < 768;

  // Treat as touch device if primary pointer is coarse, or mobile UA, or touch-capable small screen
  const isTouchDevice = coarsePointer || mobileUa || (maxTouch > 0 && (anyCoarse || isSmallScreen));

  return {
    isTouchDevice,
    isSmallScreen,
    label: isTouchDevice ? 'Phone / Touch Screen' : 'Computer (Keyboard & Mouse)',
  };
}

export function useDeviceInfo(): DeviceInfo {
  const [info, setInfo] = useState<DeviceInfo>(() => detectDeviceInfo());

  useEffect(() => {
    const update = () => setInfo(detectDeviceInfo());
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    return () => {
      mq?.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return info;
}

export function resolveTouchControlsEnabled(
  scheme: ControlScheme,
  device: DeviceInfo,
): boolean {
  if (scheme === 'touch') return true;
  if (scheme === 'keyboard') return false;
  return device.isTouchDevice;
}
