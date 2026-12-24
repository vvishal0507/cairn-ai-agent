import type { HourlyPeakWindow, RiskLevel, WorkRestProtocol } from './types';

/**
 * Stull (2011) empirical Wet-Bulb Temperature (Tw) in °C.
 * Valid for standard sea-level pressure, RH in [5%, 99%], T in [-20°C, 50°C].
 * Never let an LLM approximate this equation.
 */
export function calculateStullWetBulbC(tempC: number, humidityPct: number): number {
  if (!Number.isFinite(tempC) || !Number.isFinite(humidityPct)) {
    throw new Error('Temperature and relative humidity must be finite numbers.');
  }
  const rh = Math.min(100, Math.max(1, humidityPct));
  const tw =
    tempC * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) +
    Math.atan(tempC + rh) -
    Math.atan(rh - 1.676331) +
    0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) -
    4.686035;

  return Math.round(tw * 10) / 10;
}

/**
 * Outdoor WBGT estimate from Stull Wet-Bulb Temperature and Dry-Bulb Air Temperature:
 * WBGT_est = 0.7 * Tw + 0.3 * T
 */
export function calculateOutdoorWbgtC(tempC: number, wetBulbC: number): number {
  if (!Number.isFinite(tempC) || !Number.isFinite(wetBulbC)) {
    throw new Error('Air temperature and wet-bulb temperature must be finite numbers.');
  }
  const wbgt = 0.7 * wetBulbC + 0.3 * tempC;
  return Math.round(wbgt * 10) / 10;
}

/**
 * Classifies heat stress severity using exact competition thresholds:
 * LOW (<25°C), MODERATE (25–27.9°C), HIGH (28–30.9°C), EXTREME (>=31°C).
 */
export function classifyWbgtRisk(wbgtC: number): RiskLevel {
  if (wbgtC >= 31.0) return 'EXTREME';
  if (wbgtC >= 28.0) return 'HIGH';
  if (wbgtC >= 25.0) return 'MODERATE';
  return 'LOW';
}

/**
 * NIOSH / ILO aligned work/rest and hydration guidance for outdoor physical labor.
 */
export function buildWorkRestProtocol(riskLevel: RiskLevel, occupation: string): WorkRestProtocol {
  const roleLabel = occupation.trim() || 'Outdoor physical shift';
  switch (riskLevel) {
    case 'EXTREME':
      return {
        workMinutes: 15,
        restMinutes: 45,
        hydrationMlPerHour: 1000,
        summary: `Stop heavy unshaded labor (${roleLabel}). Enforce 15 min work / 45 min shaded cooling & 1 L/hr electrolytes.`,
        actions: [
          'Suspend heavy direct-sun tasks; shift workload to pre-dawn or evening windows.',
          'Drink 250 mL cool water + electrolytes every 15 minutes (never exceed 1.4 L/hr).',
          'Enforce buddy monitoring for dizziness, confusion, or stopped sweating; call 999 / 112 / 911 immediately for heatstroke signs.',
        ],
      };
    case 'HIGH':
      return {
        workMinutes: 30,
        restMinutes: 30,
        hydrationMlPerHour: 900,
        summary: `High heat stress (${roleLabel}). Enforce 30 min work / 30 min shaded recovery & 900 mL/hr fluids.`,
        actions: [
          'Rotate crews every 30 minutes into shaded or air-conditioned cooling zones.',
          'Drink 225 mL cool water every 15 minutes; add oral rehydration salts on shifts >2 hours.',
          'Reduce pace on heavy lifting and keep cooling towels available on site.',
        ],
      };
    case 'MODERATE':
      return {
        workMinutes: 45,
        restMinutes: 15,
        hydrationMlPerHour: 750,
        summary: `Moderate heat stress (${roleLabel}). Enforce 45 min work / 15 min shade rest & 750 mL/hr fluids.`,
        actions: [
          'Schedule 15-minute shaded breaks every hour with breathable sun-protective gear.',
          'Drink ~200 mL water every 15–20 minutes even before feeling thirsty.',
          'Monitor new or unacclimatized workers closely across peak afternoon hours.',
        ],
      };
    case 'LOW':
    default:
      return {
        workMinutes: 55,
        restMinutes: 5,
        hydrationMlPerHour: 500,
        summary: `Lower heat load (${roleLabel}). Standard 55 min work / 5 min shade pause & 500 mL/hr hydration.`,
        actions: [
          'Maintain steady hydration (~500 mL/hr) and breathable sun protection.',
          'Take brief shaded recovery pauses between strenuous tasks.',
          'Recheck WBGT before midday if humidity rises or wind drops.',
        ],
      };
  }
}

/**
 * Finds the peak 24-hour danger window from Open-Meteo hourly arrays.
 */
export function detectPeakDangerWindow(
  times: string[],
  temps: number[],
  humidities: number[],
  currentIsoTime?: string
): HourlyPeakWindow | null {
  const len = Math.min(times.length, temps.length, humidities.length);
  if (len === 0) return null;

  let startIdx = 0;
  if (currentIsoTime) {
    const currentMs = Date.parse(currentIsoTime);
    if (Number.isFinite(currentMs)) {
      const idx = times.findIndex((t) => Date.parse(t) >= currentMs);
      if (idx >= 0) startIdx = idx;
    }
  }

  const endIdx = Math.min(len, startIdx + 24);
  if (startIdx >= endIdx) return null;

  let bestIdx = startIdx;
  let bestWbgt = -Infinity;

  const wbgts: number[] = [];
  for (let i = startIdx; i < endIdx; i++) {
    const t = temps[i];
    const rh = humidities[i];
    if (!Number.isFinite(t) || !Number.isFinite(rh)) {
      wbgts.push(-Infinity);
      continue;
    }
    const tw = calculateStullWetBulbC(t, rh);
    const wbgt = calculateOutdoorWbgtC(t, tw);
    wbgts.push(wbgt);
    if (wbgt > bestWbgt) {
      bestWbgt = wbgt;
      bestIdx = i;
    }
  }

  if (!Number.isFinite(bestWbgt)) return null;

  // Expand contiguous window within 1.0°C of the peak WBGT
  let winStart = bestIdx;
  let winEnd = bestIdx;
  while (winStart > startIdx && wbgts[winStart - 1 - startIdx] >= bestWbgt - 1.0) {
    winStart--;
  }
  while (winEnd < endIdx - 1 && wbgts[winEnd + 1 - startIdx] >= bestWbgt - 1.0) {
    winEnd++;
  }

  return {
    startTime: times[winStart],
    endTime: times[Math.min(endIdx - 1, winEnd + 1)],
    peakWbgtC: bestWbgt,
    peakTempC: Math.round(temps[bestIdx] * 10) / 10,
    peakHumidityPct: Math.round(humidities[bestIdx]),
    peakRiskLevel: classifyWbgtRisk(bestWbgt),
  };
}

/**
 * Great-circle Haversine distance in kilometers between two WGS84 points.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Builds a safe OpenStreetMap directions URL strictly from finite numeric coordinates.
 */
export function buildOsmDirectionsUrl(
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number
): string {
  const nums = [fromLat, fromLon, toLat, toLon];
  if (!nums.every((n) => Number.isFinite(n))) {
    return 'https://www.openstreetmap.org/';
  }
  return `https://www.openstreetmap.org/directions?engine=fossgis_osrm_foot&route=${fromLat.toFixed(5)}%2C${fromLon.toFixed(5)}%3B${toLat.toFixed(5)}%2C${toLon.toFixed(5)}`;
}

export function buildOsmCenterUrl(lat: number, lon: number, zoom = 14): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return 'https://www.openstreetmap.org/';
  }
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lon.toFixed(5)}#map=${zoom}/${lat.toFixed(5)}/${lon.toFixed(5)}`;
}
