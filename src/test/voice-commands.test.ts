import { describe, expect, it } from 'vitest';
import { commandAfterWakeWord, parseVoiceCommand, VOICE_WAKE_WINDOW_MS } from '@/lib/voice-commands';

describe('Global voice assistant commands', () => {
  it('recognizes the wake phrase and removes it before dispatching the question', () => {
    expect(commandAfterWakeWord('open settings')).toBeNull();
    expect(commandAfterWakeWord('Vision AI Activate, open settings')).toBe('open settings');
    expect(commandAfterWakeWord('VISION AI ACTIVATE!')).toBe('');
    expect(commandAfterWakeWord('Vision I Activate, what is photosynthesis?')).toBe('what is photosynthesis');
    expect(commandAfterWakeWord('Vision eye activate, open camera')).toBe('open camera');
    expect(commandAfterWakeWord('I think vision is useful')).toBeNull();
    expect(commandAfterWakeWord('please vision ai activate, what is artificial intelligence?')).toBe('what is artificial intelligence');
  });
  it('keeps the follow-up command window short', () => {
    expect(VOICE_WAKE_WINDOW_MS).toBe(15000);
  });
  it('routes ordinary spoken questions to the assistant instead of treating them as controls', () => {
    expect(parseVoiceCommand('what is photosynthesis?')).toEqual({ type: 'question', question: 'what is photosynthesis?' });
    expect(parseVoiceCommand('what is artificial intelligence?')).toEqual({ type: 'question', question: 'what is artificial intelligence?' });
  });
  it('opens named pages', () => {
    expect(parseVoiceCommand('open live guidance')).toEqual({ type: 'navigate', to: '/guidance', label: 'Live guidance' });
    expect(parseVoiceCommand('go to known objects')).toEqual({ type: 'navigate', to: '/known', label: 'Known objects and people' });
    expect(parseVoiceCommand('navigate to object detection')).toEqual({ type: 'navigate', to: '/guidance', label: 'Live guidance' });
    expect(parseVoiceCommand('start live guidance')).toMatchObject({ type: 'control', control: 'camera', desired: true });
  });
  it('turns camera, movement monitoring, sound and spoken feedback on or off', () => {
    expect(parseVoiceCommand('start camera')).toMatchObject({ type: 'control', control: 'camera', desired: true });
    expect(parseVoiceCommand('stop monitoring')).toMatchObject({ type: 'control', control: 'movement-monitoring', desired: false });
    expect(parseVoiceCommand('mute touch sounds')).toMatchObject({ type: 'control', control: 'touch-sounds', desired: false });
    expect(parseVoiceCommand('turn on automatic spoken feedback')).toMatchObject({ type: 'control', control: 'spoken-feedback', desired: true });
    expect(parseVoiceCommand('connect distance sensors')).toMatchObject({ type: 'control', control: 'distance-sensors', desired: true });
  });
  it('operates visible choices and never turns an SOS request into an automatic alert', () => {
    expect(parseVoiceCommand('show people')).toMatchObject({ type: 'control', control: 'library-people' });
    expect(parseVoiceCommand('choose explore first')).toMatchObject({ type: 'control', control: 'explore-first' });
    expect(parseVoiceCommand('press check saved objects')).toMatchObject({ type: 'control', control: 'check-saved-objects' });
    expect(parseVoiceCommand('activate SOS')).toEqual({ type: 'navigate', to: '/sos', label: 'SOS emergency' });
  });
});
