import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { UsbSerial, type DataEvent } from '@leeskies/capacitor-usb-serial';
import { serial as webUsbSerial } from 'web-serial-polyfill';
import { createDistanceReadingParser, DISTANCE_BAUD_RATE, type DistanceReading } from '@/lib/distance-sensors';

interface ArduinoSerialPort {
  readable: ReadableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
}

interface ArduinoSerialManager extends EventTarget {
  requestPort(): Promise<ArduinoSerialPort>;
}

interface ArduinoSerialRequester {
  requestPort(): Promise<ArduinoSerialPort>;
}

interface SerialDisconnectEvent extends Event {
  port: ArduinoSerialPort;
}

type SerialNavigator = Navigator & { serial?: ArduinoSerialManager; usb?: unknown };
type SupportState = 'checking' | 'supported' | 'unsupported';

function isAndroidNativeContainer() {
  // Capacitor's native bridge is the authoritative signal. The WebView user-agent
  // is a defensive fallback for remotely hosted Capacitor shells where the app
  // bundle can report the web platform before the bridge finishes initializing.
  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAndroidWebView = /Android/i.test(userAgent) && /;\\s*wv\\)/i.test(userAgent);
  const hasCapacitorBridge = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  return hasCapacitorBridge || isAndroidWebView;
}

function getSerialAccess() {
  // Never let an Android app shell fall through to browser Web Serial/WebUSB.
  // The browser chooser cannot access the native Android USB host stack.
  if (isAndroidNativeContainer()) {
    return { transport: 'android-native' as const };
  }
  const browser = navigator as SerialNavigator;
  if (browser.serial) return { manager: browser.serial as ArduinoSerialRequester, transport: 'web-serial' as const };
  if (browser.usb) return { manager: webUsbSerial as unknown as ArduinoSerialRequester, transport: 'webusb-polyfill' as const };
  return undefined;
}

interface DistanceSensorState {
  support: SupportState;
  connected: boolean;
  connecting: boolean;
  reading: DistanceReading | null;
  recentReadings: DistanceReading[];
  status: string;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
}

const DistanceSensorContext = createContext<DistanceSensorState | null>(null);

export function DistanceSensorProvider({ children }: { children: ReactNode }) {
  const [support, setSupport] = useState<SupportState>('checking');
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [reading, setReading] = useState<DistanceReading | null>(null);
  const [recentReadings, setRecentReadings] = useState<DistanceReading[]>([]);
  const [status, setStatus] = useState('Connect your Arduino to receive left, centre and right distances.');
  const portRef = useRef<ArduinoSerialPort | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const loopRef = useRef<Promise<void> | null>(null);
  const generation = useRef(0);
  const mounted = useRef(true);
  const nativePortId = useRef<string | null>(null);
  const nativeDeviceId = useRef<string | null>(null);
  const nativeListeners = useRef<PluginListenerHandle[]>([]);
  const nativeParser = useRef<ReturnType<typeof createDistanceReadingParser> | null>(null);
  const nativeDecoder = useRef<TextDecoder | null>(null);
  const nativeLastReadingAt = useRef(0);

  const closeNativePort = useCallback(async () => {
    const portId = nativePortId.current;
    nativePortId.current = null;
    nativeDeviceId.current = null;
    nativeParser.current?.reset();
    nativeParser.current = null;
    nativeDecoder.current = null;
    const listeners = nativeListeners.current.splice(0);
    await Promise.all(listeners.map(listener => listener.remove().catch(() => undefined)));
    if (portId) {
      await UsbSerial.stopReading({ portId }).catch(() => undefined);
      await UsbSerial.close({ portId }).catch(() => undefined);
    }
  }, []);

  const readPort = useCallback(async (port: ArduinoSerialPort, currentGeneration: number) => {
    if (!port.readable) throw new Error('The selected USB device did not provide a readable connection.');
    const reader = port.readable.getReader();
    readerRef.current = reader;
    const decoder = new TextDecoder();
    let validReadingReceived = false;
    let noDataTimer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
      if (mounted.current && generation.current === currentGeneration && !validReadingReceived) {
        setStatus('USB connected, but no sensor readings arrived. Check that the Arduino sketch sends L, C and R values at 9600 baud.');
      }
    }, 5000);
    const parser = createDistanceReadingParser(next => {
      if (mounted.current && generation.current === currentGeneration) {
        validReadingReceived = true;
        if (noDataTimer) clearTimeout(noDataTimer);
        setReading(next);
        setRecentReadings(previous => [...previous.slice(-59), next]);
        setStatus('Live distance readings · 9600 baud');
      }
    }, () => {
      if (noDataTimer) clearTimeout(noDataTimer);
      noDataTimer = undefined;
      if (mounted.current && generation.current === currentGeneration && !validReadingReceived) {
        setStatus('USB data arrived, but did not match the expected L:left,C:center,R:right serial format. Check the Arduino sketch output.');
      }
    });

    try {
      while (mounted.current && generation.current === currentGeneration) {
        const result = await reader.read();
        if (result.done) break;
        if (result.value) parser.push(decoder.decode(result.value, { stream: true }));
      }
      parser.push(decoder.decode());
      parser.finish();
    } finally {
      if (noDataTimer) clearTimeout(noDataTimer);
      parser.reset();
      if (readerRef.current === reader) readerRef.current = null;
      reader.releaseLock();
    }
  }, []);

  const disconnect = useCallback(async () => {
    generation.current += 1;
    await closeNativePort();
    const port = portRef.current;
    const reader = readerRef.current;
    const loop = loopRef.current;
    portRef.current = null;
    loopRef.current = null;
    if (reader) await reader.cancel().catch(() => undefined);
    if (loop) await loop.catch(() => undefined);
    if (port) await port.close().catch(() => undefined);
    if (mounted.current) {
      setConnected(false);
      setConnecting(false);
      setReading(null);
      setRecentReadings([]);
      setStatus('Distance sensors disconnected.');
    }
  }, [closeNativePort]);

  const connect = useCallback(async () => {
    const access = getSerialAccess();
    if (!access || connecting || connected) return;
    const currentGeneration = ++generation.current;
    setConnecting(true);
    setReading(null);
    setRecentReadings([]);
    setStatus(access.transport === 'webusb-polyfill'
      ? 'Choose an accessible Arduino CDC USB device. Android support depends on its USB serial chip.'
      : access.transport === 'android-native'
        ? 'Choose your Arduino USB serial device…'
      : 'Choose your Arduino USB serial device…');
    if (access.transport === 'android-native') {
      try {
        const {devices} = await UsbSerial.listDevices();
        if (!devices.length) throw new Error('No supported USB serial device was found. Check the OTG cable and Arduino connection.');
        if (devices.length > 1) throw new Error('More than one USB serial device is connected. Disconnect the extra device and try again.');
        const device = devices[0];
        if (!device) throw new Error('The Arduino device could not be selected.');
        if (!device.hasPermission) {
          const permission = await UsbSerial.requestPermission({deviceId: device.deviceId});
          if (!permission.granted) throw new Error('Android USB permission was not granted.');
        }
        const {portId} = await UsbSerial.open({deviceId: device.deviceId, portNum: 0});
        nativePortId.current = portId;
        nativeDeviceId.current = device.deviceId;
        nativeDecoder.current = new TextDecoder();
        nativeLastReadingAt.current = 0;
        nativeParser.current = createDistanceReadingParser(next => {
          if (!mounted.current || generation.current !== currentGeneration) return;
          nativeLastReadingAt.current = Date.now();
          setReading(next);
          setRecentReadings(previous => [...previous.slice(-59), next]);
          setStatus('Live distance readings · 9600 baud');
        }, () => {
          if (mounted.current && generation.current === currentGeneration) {
            setStatus('USB data arrived, but did not match the expected L:left,C:center,R:right format. Check the Arduino sketch output.');
          }
        });
        const dataListener = await UsbSerial.addListener('data', (event: DataEvent) => {
          if (event.portId !== nativePortId.current || !nativeDecoder.current || !nativeParser.current) return;
          try {
            const bytes = Uint8Array.from(atob(event.data), character => character.charCodeAt(0));
            nativeParser.current.push(nativeDecoder.current.decode(bytes, {stream: true}));
          } catch {
            setStatus('The Arduino sent data that could not be read. Check its sketch output.');
          }
        });
        const errorListener = await UsbSerial.addListener('error', event => {
          if (event.portId !== nativePortId.current) return;
          setStatus('The Arduino USB connection was interrupted. Disconnect and reconnect the sensors.');
          setConnected(false);
          void closeNativePort();
        });
        const detachedListener = await UsbSerial.addListener('detached', event => {
          if (event.deviceId !== nativeDeviceId.current) return;
          generation.current += 1;
          void closeNativePort();
          setConnected(false);
          setConnecting(false);
          setReading(null);
          setRecentReadings([]);
          setStatus('Arduino unplugged. Reconnect the USB cable and select the device again.');
        });
        nativeListeners.current = [dataListener, errorListener, detachedListener];
        await UsbSerial.setParameters({portId, baudRate: DISTANCE_BAUD_RATE, dataBits: 8, stopBits: 1, parity: 'none'});
        await UsbSerial.startReading({portId});
        if (!mounted.current || generation.current !== currentGeneration) {
          await closeNativePort();
          return;
        }
        setConnected(true);
        setStatus(`Connected to ${device.deviceName}. Waiting for sensor readings…`);
        window.setTimeout(() => {
          if (mounted.current && generation.current === currentGeneration && nativeLastReadingAt.current === 0) {
            setStatus('USB connected, but no sensor readings arrived. Check that the Arduino sketch sends L, C and R values at 9600 baud.');
          }
        }, 5000);
      } catch (error) {
        await closeNativePort();
        if (mounted.current && generation.current === currentGeneration) {
          setConnected(false);
          setReading(null);
          setStatus(error instanceof Error ? error.message : 'Could not connect to the Arduino. Check its OTG connection and USB permission.');
        }
      } finally {
        if (mounted.current && generation.current === currentGeneration) setConnecting(false);
      }
      return;
    }
    let port: ArduinoSerialPort | null = null;
    try {
      port = await access.manager.requestPort();
      if (!mounted.current || generation.current !== currentGeneration) return;
      portRef.current = port;
      await port.open({ baudRate: DISTANCE_BAUD_RATE });
      if (!mounted.current || generation.current !== currentGeneration) {
        await port.close().catch(() => undefined);
        return;
      }
      setConnected(true);
      setStatus(access.transport === 'webusb-polyfill'
        ? 'Arduino connected through browser USB. Waiting for sensor readings…'
        : 'Arduino connected. Waiting for sensor readings…');
      const loop = readPort(port, currentGeneration)
        .then(async () => {
          if (generation.current === currentGeneration && portRef.current === port) {
            portRef.current = null;
            setConnected(false);
            setReading(null);
            setRecentReadings([]);
            setStatus('The USB connection closed. Reconnect the distance sensors to continue.');
          }
          await port?.close().catch(() => undefined);
        })
        .catch(async () => {
          if (mounted.current && generation.current === currentGeneration) {
            portRef.current = null;
            setConnected(false);
            setReading(null);
            setRecentReadings([]);
            setStatus('The sensor connection was interrupted. Check the USB cable and reconnect.');
          }
          await port?.close().catch(() => undefined);
        });
      loopRef.current = loop;
    } catch (error) {
      if (portRef.current === port) portRef.current = null;
      if (port) await port.close().catch(() => undefined);
      if (mounted.current && generation.current === currentGeneration) {
        setConnected(false);
        setReading(null);
        const errorName = error instanceof DOMException ? error.name : error instanceof Error ? error.name : 'UnknownError';
        const errorMessage = error instanceof Error ? error.message : String(error);
        const detail = errorMessage ? `: ${errorMessage}` : '';
        const hint = errorName === 'NotFoundError'
          ? 'No USB device was selected.'
          : errorName === 'NotAllowedError' || errorName === 'SecurityError'
            ? 'The browser blocked USB access. Use Chrome or Edge on HTTPS/localhost and allow the device permission.'
            : errorName === 'NetworkError'
              ? 'The port is busy or could not be opened. Close Arduino IDE Serial Monitor/Plotter and any other app using the port.'
              : 'Check the USB data cable, board connection and USB permission; close other serial monitor apps.';
        setStatus(`${hint} [${errorName}]${detail}`);
      }
    } finally {
      if (mounted.current && generation.current === currentGeneration) setConnecting(false);
    }
  }, [closeNativePort, connected, connecting, readPort]);

  useEffect(() => {
    const access = getSerialAccess();
    setSupport(access ? 'supported' : 'unsupported');
    if (!access) {
      setStatus('USB serial is unavailable here. On Android, use a browser that supports WebUSB and an accessible CDC USB serial device.');
      return;
    }
    if (access.transport === 'webusb-polyfill') {
      setStatus('Android USB serial compatibility is available for CDC devices. Adapter and phone support may vary.');
      return;
    }
    if (access.transport === 'android-native') {
      setStatus('Android native USB serial is ready. Connect the Arduino with a data-capable OTG adapter.');
      return;
    }
    const serial = access.manager as ArduinoSerialManager;
    function onDisconnect(event: Event) {
      const disconnectedPort = (event as SerialDisconnectEvent).port;
      if (portRef.current !== disconnectedPort) return;
      generation.current += 1;
      portRef.current = null;
      setConnected(false);
      setConnecting(false);
      setReading(null);
      setRecentReadings([]);
      setStatus('Arduino unplugged. Reconnect the USB cable and select the device again.');
    }
    serial.addEventListener('disconnect', onDisconnect);
    return () => serial.removeEventListener('disconnect', onDisconnect);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current += 1;
      const port = portRef.current;
      const reader = readerRef.current;
      const loop = loopRef.current;
      portRef.current = null;
      readerRef.current = null;
      loopRef.current = null;
      if (reader) void reader.cancel().catch(() => undefined);
      if (loop) void loop.finally(() => port?.close().catch(() => undefined));
      else if (port) void port.close().catch(() => undefined);
      void closeNativePort();
    };
  }, [closeNativePort]);

  return <DistanceSensorContext.Provider value={{ support, connected, connecting, reading, recentReadings, status, connect, disconnect }}>
    {children}
  </DistanceSensorContext.Provider>;
}

export function useDistanceSensors() {
  const context = useContext(DistanceSensorContext);
  if (!context) throw new Error('Distance sensor controls need the distance sensor provider.');
  return context;
}

