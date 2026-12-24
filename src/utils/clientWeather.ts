import type { ClientWeatherReadings, WbgtCardData } from '../shared/types';
import {
  buildOsmCenterUrl,
  buildWorkRestProtocol,
  calculateOutdoorWbgtC,
  calculateStullWetBulbC,
  classifyWbgtRisk,
  detectPeakDangerWindow,
} from '../shared/wbgt';

/**
 * Layer (c) Client-Side Zero-Key Open-Meteo Fallback:
 * Runs directly from the user's browser IP when a cloud host's shared outbound IP
 * receives HTTP 429 from Open-Meteo.
 */
export async function fetchBrowserOpenMeteo(
  city: string,
  signal?: AbortSignal
): Promise<ClientWeatherReadings | null> {
  const cleaned = city.trim();
  if (cleaned.length < 2) return null;

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        cleaned
      )}&count=1&language=en&format=json`,
      { signal, headers: { Accept: 'application/json' } }
    );
    if (!geoRes.ok) return null;
    const geoJson = (await geoRes.json()) as {
      results?: Array<{
        name: string;
        country?: string;
        admin1?: string;
        latitude: number;
        longitude: number;
        timezone?: string;
      }>;
    };
    const match = geoJson.results?.[0];
    if (!match || !Number.isFinite(match.latitude) || !Number.isFinite(match.longitude)) {
      return null;
    }

    const forecastRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${match.latitude}&longitude=${match.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation&hourly=temperature_2m,relative_humidity_2m&forecast_days=2&timezone=auto`,
      { signal, headers: { Accept: 'application/json' } }
    );
    if (!forecastRes.ok) return null;
    const forecastJson = (await forecastRes.json()) as {
      timezone?: string;
      current?: {
        time: string;
        temperature_2m: number;
        relative_humidity_2m: number;
        wind_speed_10m?: number;
        precipitation?: number;
      };
      hourly?: {
        time: string[];
        temperature_2m: number[];
        relative_humidity_2m: number[];
      };
    };

    const current = forecastJson.current;
    if (
      !current ||
      !Number.isFinite(current.temperature_2m) ||
      !Number.isFinite(current.relative_humidity_2m)
    ) {
      return null;
    }

    const admin1Distinct =
      match.admin1 && match.admin1.toLowerCase() !== match.name.toLowerCase()
        ? match.admin1
        : null;

    return {
      locationName: [match.name, admin1Distinct].filter(Boolean).join(', ') || match.name,
      country: match.country || '',
      latitude: match.latitude,
      longitude: match.longitude,
      timezone: forecastJson.timezone || match.timezone || 'UTC',
      observedAt: current.time,
      temperatureC: Math.round(current.temperature_2m * 10) / 10,
      humidityPct: Math.max(0, Math.min(100, Math.round(current.relative_humidity_2m))),
      windSpeedKmh: Math.round((current.wind_speed_10m ?? 0) * 10) / 10,
      precipitationMm: Math.round((current.precipitation ?? 0) * 10) / 10,
      hourlyTimes: forecastJson.hourly?.time?.slice(0, 48) || [],
      hourlyTemps: forecastJson.hourly?.temperature_2m?.slice(0, 48) || [],
      hourlyHumidities: forecastJson.hourly?.relative_humidity_2m?.slice(0, 48) || [],
    };
  } catch {
    return null;
  }
}

export function buildClientFallbackWbgtCard(
  readings: ClientWeatherReadings,
  occupation: string,
  shiftHours: number
): WbgtCardData {
  const wetBulbC = calculateStullWetBulbC(readings.temperatureC, readings.humidityPct);
  const wbgtC = calculateOutdoorWbgtC(readings.temperatureC, wetBulbC);
  const riskLevel = classifyWbgtRisk(wbgtC);
  const protocol = buildWorkRestProtocol(riskLevel, occupation);
  const peakWindow =
    readings.hourlyTimes &&
    readings.hourlyTemps &&
    readings.hourlyHumidities &&
    readings.hourlyTimes.length > 0
      ? detectPeakDangerWindow(
          readings.hourlyTimes,
          readings.hourlyTemps,
          readings.hourlyHumidities,
          readings.observedAt
        )
      : null;

  return {
    locationName: readings.locationName,
    country: readings.country,
    latitude: readings.latitude,
    longitude: readings.longitude,
    timezone: readings.timezone,
    observedAt: readings.observedAt,
    occupation,
    shiftHours,
    temperatureC: readings.temperatureC,
    humidityPct: readings.humidityPct,
    windSpeedKmh: readings.windSpeedKmh ?? 0,
    precipitationMm: readings.precipitationMm ?? 0,
    wetBulbC,
    wbgtC,
    riskLevel,
    protocol,
    peakWindow,
    weatherSource: 'Browser Open-Meteo',
    shelters: {
      shelters: [],
      radiusKm: 5,
      source: 'fallback',
      osmAreaUrl: buildOsmCenterUrl(readings.latitude, readings.longitude, 14),
      fallbackNotice:
        'Live weather fetched directly via your browser connection. Open OpenStreetMap above to inspect nearby cooling venues.',
    },
  };
}
