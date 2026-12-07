/** A nearby search must use a recent device fix, never an unchecked fallback. */
export function discoveryPosition(
  position: Pick<GeolocationPosition, "coords" | "timestamp">,
  now = Date.now(),
): { lat: number; lon: number; accuracy: number } | null {
  const { latitude: lat, longitude: lon, accuracy } = position.coords;
  const age = now - position.timestamp;
  if (
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    !Number.isFinite(lon) ||
    Math.abs(lon) > 180 ||
    !Number.isFinite(accuracy) ||
    accuracy < 0 ||
    accuracy > 1000 ||
    !Number.isFinite(age) ||
    age < -5000 ||
    age > 30000
  )
    return null;
  return { lat, lon, accuracy };
}

export function locationFailure(code: number): string {
  if (code === 1)
    return "Location access was denied. Allow location in your browser settings, then retry, or search a city.";
  if (code === 3)
    return "Your device did not return a location in time. Retry in an open area or search a city.";
  return "Your device could not determine its location. Check device location services or search a city.";
}
