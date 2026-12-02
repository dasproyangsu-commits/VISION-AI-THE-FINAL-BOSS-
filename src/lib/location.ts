export function locationMessage(latitude: number, longitude: number, accuracy: number) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) throw new Error('Invalid location.');
  return `I need help. My location at ${new Date().toLocaleTimeString()} is https://maps.google.com/?q=${latitude.toFixed(6)},${longitude.toFixed(6)} (accuracy about ${Math.round(accuracy)} meters). This is a one-time location, not live tracking.`;
}