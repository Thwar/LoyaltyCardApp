// Read a shop location out of what an owner pastes: plain coordinates
// ("-16.5000, -68.1500") or a full Google Maps link (…/@-16.5,-68.15,17z,
// …?q=-16.5,-68.15, …!3d-16.5!4d-68.15). Short links (maps.app.goo.gl) carry no
// coordinates, so they return null. Prefers the exact pin (!3d!4d) over the map view (@).
export function parseLatLng(input: string): { lat: number; lng: number } | null {
  let s = input.trim();
  try {
    s = decodeURIComponent(s);
  } catch {
    // a stray "%" in pasted text — match on it as-is
  }
  const num = "(-?\\d{1,3}(?:\\.\\d+)?)";
  const patterns = [
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`[?&](?:q|query|ll|destination)=${num},\\s*${num}`),
    new RegExp(`@${num},${num}`),
    new RegExp(`^${num}\\s*,\\s*${num}$`),
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)) return { lat, lng };
  }
  return null;
}
