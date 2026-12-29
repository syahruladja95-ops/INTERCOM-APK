import {useCallback, useEffect, useState} from 'react';
import type {SavedBluetoothDevice} from '../types';
import {loadSavedBluetoothDevice, saveSavedBluetoothDevice} from '../utils/storage';
import {playHeadsetChime, speakIndonesian} from '../utils/audio';

type BluetoothNavigator = Omit<Navigator, 'mediaDevices'> & {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: Array<string | number>;
    }) => Promise<{
      id: string;
      name?: string;
      gatt?: {
        connect: () => Promise<{
          getPrimaryService: (service: string | number) => Promise<{
            getCharacteristic: (characteristic: string | number) => Promise<{
              readValue: () => Promise<DataView>;
            }>;
          }>;
          disconnect: () => void;
        }>;
        connected: boolean;
        disconnect: () => void;
      };
      addEventListener: (type: string, listener: () => void) => void;
    }>;
  };
  mediaDevices?: MediaDevices & {
    selectAudioOutput?: () => Promise<MediaDeviceInfo>;
  };
};

export function useBluetoothHeadset() {
  const [device, setDevice] = useState<SavedBluetoothDevice | null>(() =>
    loadSavedBluetoothDevice()
  );
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [audioOutputLabel, setAudioOutputLabel] = useState<string>('');
  const [audioOutputId, setAudioOutputId] = useState<string | null>(null);
  const [phoneBattery, setPhoneBattery] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const webBluetoothSupported =
    typeof navigator !== 'undefined' && 'bluetooth' in navigator;

  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        addEventListener: (type: string, cb: () => void) => void;
      }>;
    };
    if (!nav.getBattery) return;
    nav
      .getBattery()
      .then((bat) => {
        setPhoneBattery(Math.round(bat.level * 100));
        bat.addEventListener('levelchange', () => {
          setPhoneBattery(Math.round(bat.level * 100));
        });
      })
      .catch(() => {
        // Battery API unavailable
      });
  }, []);

  const connectBluetooth = useCallback(async () => {
    setError(null);
    const nav = navigator as BluetoothNavigator;

    if (!nav.bluetooth) {
      setError(
        'Browser ini membatasi scan Web Bluetooth langsung. Pastikan headset sudah terhubung di Pengaturan Bluetooth HP Anda, lalu gunakan tombol Pilih Output Audio di bawah.'
      );
      return;
    }

    setConnecting(true);
    try {
      const btDevice = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['battery_service', 'device_information'],
      });

      let batteryLevel: number | null = null;
      if (btDevice.gatt) {
        try {
          const server = await btDevice.gatt.connect();
          try {
            const batteryService = await server.getPrimaryService('battery_service');
            const char = await batteryService.getCharacteristic('battery_level');
            const val = await char.readValue();
            batteryLevel = val.getUint8(0);
          } catch {
            // Some intercom headsets do not expose GATT battery service
          }
        } catch {
          // Device selected without active GATT profile (still paired via Classic Audio A2DP/HFP)
        }
      }

      const saved: SavedBluetoothDevice = {
        id: btDevice.id,
        name: btDevice.name || 'Headset Bluetooth',
        lastConnectedAt: Date.now(),
        batteryLevel,
      };

      setDevice(saved);
      saveSavedBluetoothDevice(saved);
      setConnected(true);
      playHeadsetChime();
      speakIndonesian(`Headset ${saved.name} siap digunakan.`);

      btDevice.addEventListener('gattserverdisconnected', () => {
        setConnected(false);
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'NotFoundError') {
        // User canceled picker
        setError(null);
      } else {
        setError(
          'Tidak dapat terhubung otomatis via browser. Pastikan Bluetooth HP aktif dan headset sudah dipairing di pengaturan sistem.'
        );
      }
    } finally {
      setConnecting(false);
    }
  }, []);

  const selectAudioOutput = useCallback(async () => {
    setError(null);
    const nav = navigator as BluetoothNavigator;
    if (nav.mediaDevices?.selectAudioOutput) {
      try {
        const chosen = await nav.mediaDevices.selectAudioOutput();
        setAudioOutputLabel(chosen.label || 'Output Bluetooth Dipilih');
        setAudioOutputId(chosen.deviceId || null);
        setConnected(true);
        playHeadsetChime();
      } catch (err: unknown) {
        if (err instanceof Error && err.name !== 'NotAllowedError' && err.name !== 'AbortError') {
          setError('Gagal mengganti output audio.');
        }
      }
    } else {
      playHeadsetChime();
      speakIndonesian('Suara tes diputar ke output audio aktif. Pastikan headset Bluetooth sudah dipilih pada HP Anda.');
      setAudioOutputLabel('Mengikuti Output Sistem HP');
    }
  }, []);

  const markManualPaired = useCallback((customName: string) => {
    const clean = customName.trim();
    if (!clean) return;
    const saved: SavedBluetoothDevice = {
      id: `manual_${Date.now()}`,
      name: clean,
      lastConnectedAt: Date.now(),
      batteryLevel: null,
    };
    setDevice(saved);
    saveSavedBluetoothDevice(saved);
    setConnected(true);
    setError(null);
    playHeadsetChime();
  }, []);

  const disconnect = useCallback(() => {
    setConnected(false);
    setAudioOutputLabel('');
    setAudioOutputId(null);
  }, []);

  return {
    device,
    connected,
    connecting,
    audioOutputLabel,
    audioOutputId,
    phoneBattery,
    error,
    webBluetoothSupported,
    connectBluetooth,
    selectAudioOutput,
    markManualPaired,
    disconnect,
  };
}
