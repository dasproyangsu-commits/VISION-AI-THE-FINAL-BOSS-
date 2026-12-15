import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NativeVoiceTranscript {
  text: string;
}

export interface NativeVoiceError {
  message: string;
  recoverable: boolean;
}

export interface NativeVoicePlugin {
  startListening(options?: { language?: string }): Promise<{ started: boolean }>;
  stopListening(): Promise<void>;
  isAvailable(): Promise<{ available: boolean }>;
  addListener(eventName: 'transcript', listener: (event: NativeVoiceTranscript) => void): Promise<PluginListenerHandle>;
  addListener(eventName: 'recognitionError', listener: (event: NativeVoiceError) => void): Promise<PluginListenerHandle>;
  addListener(eventName: 'listeningState', listener: (event: { listening: boolean }) => void): Promise<PluginListenerHandle>;
}

export const NativeVoiceRecognition = registerPlugin<NativeVoicePlugin>('VisionAidVoiceRecognition');
