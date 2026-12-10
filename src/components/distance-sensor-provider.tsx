import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createDistanceReadingParser, DISTANCE_BAUD_RATE, type DistanceReading } from '@/lib/distance-sensors';

interface ArduinoSerialPort {
  readable: ReadableStream<Uint8Array> | null;
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
}

interface ArduinoSerialManager extends EventTarget {
  requestPort(): Promise<ArduinoSerialPort>;
}

interface SerialDisconnectEvent extends Event {
  port: ArduinoSerialPort;
}

type SerialNavigator = Navigator & { serial?: ArduinoSerialManager };
type SupportState = 'checking' | 'supported' | 'unsupported';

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

  const readPort = useCallback(async (port: ArduinoSerialPort, currentGeneration: number) => {
    if (!port.readable) throw new Error('The selected USB device did not provide a readable connection.');
    const reader = port.readable.getReader();
    readerRef.current = reader;
    const decoder = new TextDecoder();
    const parser = createDistanceReadingParser(next => {
      if (mounted.current && generation.current === currentGeneration) {
        setReading(next);
        setRecentReadings(previous => [...previous.slice(-59), next]);
        setStatus('Live distance readings · 9600 baud');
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
      parser.reset();
      if (readerRef.current === reader) readerRef.current = null;
      reader.releaseLock();
    }
  }, []);

  const disconnect = useCallback(async () => {
    generation.current += 1;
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
  }, []);

  const connect = useCallback(async () => {
    const serial = (navigator as SerialNavigator).serial;
    if (!serial || connecting || connected) return;
    const currentGeneration = ++generation.current;
    setConnecting(true);
    setReading(null);
    setRecentReadings([]);
    setStatus('Choose your Arduino USB serial device…');
    let port: ArduinoSerialPort | null = null;
    try {
      port = await serial.requestPort();
      if (!mounted.current || generation.current !== currentGeneration) return;
      portRef.current = port;
      await port.open({ baudRate: DISTANCE_BAUD_RATE });
      if (!mounted.current || generation.current !== currentGeneration) {
        await port.close().catch(() => undefined);
        return;
      }
      setConnected(true);
      setStatus('Arduino connected. Waiting for sensor readings…');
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
        const cancelled = error instanceof DOMException && error.name === 'NotFoundError';
        setStatus(cancelled
          ? 'No USB device was selected. Your sensors remain disconnected.'
          : 'Could not open the Arduino. Check the USB cable, close other serial monitor apps, and try again.');
      }
    } finally {
      if (mounted.current && generation.current === currentGeneration) setConnecting(false);
    }
  }, [connected, connecting, readPort]);

  useEffect(() => {
    const serial = (navigator as SerialNavigator).serial;
    setSupport(serial ? 'supported' : 'unsupported');
    if (!serial) {
      setStatus('USB serial connection is not supported by this browser or device.');
      return;
    }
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
    };
  }, []);

  return <DistanceSensorContext.Provider value={{ support, connected, connecting, reading, recentReadings, status, connect, disconnect }}>
    {children}
  </DistanceSensorContext.Provider>;
}

export function useDistanceSensors() {
  const context = useContext(DistanceSensorContext);
  if (!context) throw new Error('Distance sensor controls need the distance sensor provider.');
  return context;
}
