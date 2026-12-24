import { extractText } from 'unpdf';
import type {
  CoolingShelter,
  ShelterSearchResult,
  WbgtCardData,
} from '../src/shared/types';
import {
  buildOsmCenterUrl,
  buildOsmDirectionsUrl,
  buildWorkRestProtocol,
  calculateOutdoorWbgtC,
  calculateStullWetBulbC,
  classifyWbgtRisk,
  detectPeakDangerWindow,
  haversineDistanceKm,
} from '../src/shared/wbgt';

export type WeatherToolOutcome =
  | { ok: true; data: WbgtCardData; geocodeLatencyMs: number; forecastLatencyMs: number }
  | {
      ok: false;
      errorCode: 'INVALID_LOCATION' | 'WEATHER_OUTAGE';
      title: string;
      message: string;
      suggestion: string;
    };

interface GeocodingResponse {
  results?: Array<{
    name: string;
    country?: string;
    admin1?: string;
    latitude: number;
    longitude: number;
    timezone?: string;
  }>;
}

interface ForecastResponse {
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
    precipitation_probability?: number[];
  };
}

/**
 * Tool 1: fetch_live_weather_and_wbgt(location, occupation, shiftHours)
 * Calls Open-Meteo Geocoding + Forecast APIs and computes deterministic Stull (2011) Wet-Bulb & Outdoor WBGT.
 */
export async function fetchLiveWeatherAndWbgt(
  location: string,
  occupation: string,
  shiftHours: number,
  signal?: AbortSignal
): Promise<WeatherToolOutcome> {
  const cleanedLocation = location.trim();
  if (cleanedLocation.length < 2) {
    return {
      ok: false,
      errorCode: 'INVALID_LOCATION',
      title: 'Location Needed',
      message: 'Please provide a valid city or district name to check live heat stress.',
      suggestion: 'Try asking: "Dubai outdoor shift WBGT" or "Riyadh construction shift today".',
    };
  }

  // Step A: Geocode via Open-Meteo
  const geoStart = Date.now();
  let geoJson: GeocodingResponse;
  try {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      cleanedLocation
    )}&count=1&language=en&format=json`;
    const geoRes = await fetch(geoUrl, {
      signal: combineSignals(signal, 9000),
      headers: { Accept: 'application/json' },
    });
    if (!geoRes.ok) {
      return {
        ok: false,
        errorCode: 'WEATHER_OUTAGE',
        title: 'Weather Geocoding Unavailable',
        message: `Open-Meteo geocoding returned HTTP ${geoRes.status}. No temperatures were estimated.`,
        suggestion: 'Please retry in a moment or verify local heat advisories from your national weather service.',
      };
    }
    geoJson = (await geoRes.json()) as GeocodingResponse;
  } catch (err) {
    if (isAbortError(err) && signal?.aborted) throw err;
    return {
      ok: false,
      errorCode: 'WEATHER_OUTAGE',
      title: 'Live Weather Service Unreachable',
      message:
        'Could not reach Open-Meteo Geocoding API right now. Cairn will never fabricate weather numbers.',
      suggestion: 'Check network connectivity and retry, or consult local meteorological alerts.',
    };
  }
  const geocodeLatencyMs = Date.now() - geoStart;

  const match = geoJson.results?.[0];
  if (!match || !Number.isFinite(match.latitude) || !Number.isFinite(match.longitude)) {
    return {
      ok: false,
      errorCode: 'INVALID_LOCATION',
      title: `Location Not Found: "${cleanedLocation}"`,
      message: `Open-Meteo could not resolve "${cleanedLocation}" to real coordinates. No weather readings were invented.`,
      suggestion: 'Please enter a clearer city and country (for example: "Dubai, UAE", "Chennai, India", or "Phoenix, US").',
    };
  }

  // Step B: Live Open-Meteo Forecast
  const forecastStart = Date.now();
  let forecastJson: ForecastResponse;
  try {
    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${match.latitude}&longitude=${match.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation&hourly=temperature_2m,relative_humidity_2m,precipitation_probability&forecast_days=2&timezone=auto`;
    const forecastRes = await fetch(forecastUrl, {
      signal: combineSignals(signal, 10000),
      headers: { Accept: 'application/json' },
    });
    if (!forecastRes.ok) {
      return {
        ok: false,
        errorCode: 'WEATHER_OUTAGE',
        title: 'Live Forecast Unavailable',
        message: `Open-Meteo Forecast API returned HTTP ${forecastRes.status} for ${match.name}.`,
        suggestion: 'Retry in a few seconds. Cairn does not substitute cached or guessed temperatures.',
      };
    }
    forecastJson = (await forecastRes.json()) as ForecastResponse;
  } catch (err) {
    if (isAbortError(err) && signal?.aborted) throw err;
    return {
      ok: false,
      errorCode: 'WEATHER_OUTAGE',
      title: 'Live Forecast Connection Interrupted',
      message: `Unable to fetch live measurements for ${match.name} from Open-Meteo.`,
      suggestion: 'Please retry shortly or check your national meteorological authority.',
    };
  }
  const forecastLatencyMs = Date.now() - forecastStart;

  const current = forecastJson.current;
  if (
    !current ||
    !Number.isFinite(current.temperature_2m) ||
    !Number.isFinite(current.relative_humidity_2m)
  ) {
    return {
      ok: false,
      errorCode: 'WEATHER_OUTAGE',
      title: 'Incomplete Weather Telemetry',
      message: `Open-Meteo returned incomplete temperature/humidity fields for ${match.name}.`,
      suggestion: 'Please retry in a moment.',
    };
  }

  const tempC = Math.round(current.temperature_2m * 10) / 10;
  const humidityPct = Math.round(current.relative_humidity_2m);
  const windSpeedKmh = Math.round((current.wind_speed_10m ?? 0) * 10) / 10;
  const precipitationMm = Math.round((current.precipitation ?? 0) * 10) / 10;

  const wetBulbC = calculateStullWetBulbC(tempC, humidityPct);
  const wbgtC = calculateOutdoorWbgtC(tempC, wetBulbC);
  const riskLevel = classifyWbgtRisk(wbgtC);
  const protocol = buildWorkRestProtocol(riskLevel, occupation);

  const peakWindow = forecastJson.hourly
    ? detectPeakDangerWindow(
        forecastJson.hourly.time,
        forecastJson.hourly.temperature_2m,
        forecastJson.hourly.relative_humidity_2m,
        current.time
      )
    : null;

  const shelters = await findNearbyCoolingShelters(match.latitude, match.longitude, signal);

  const admin1Distinct =
    match.admin1 && match.admin1.toLowerCase() !== match.name.toLowerCase() ? match.admin1 : null;
  const locationDisplay = [match.name, admin1Distinct].filter(Boolean).join(', ');

  return {
    ok: true,
    geocodeLatencyMs,
    forecastLatencyMs,
    data: {
      locationName: locationDisplay || match.name,
      country: match.country || '',
      latitude: match.latitude,
      longitude: match.longitude,
      timezone: forecastJson.timezone || match.timezone || 'UTC',
      observedAt: current.time,
      occupation,
      shiftHours,
      temperatureC: tempC,
      humidityPct,
      windSpeedKmh,
      precipitationMm,
      wetBulbC,
      wbgtC,
      riskLevel,
      protocol,
      peakWindow,
      shelters,
    },
  };
}

interface OverpassElement {
  id: number;
  type: string;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/**
 * Tool 2: find_nearby_cooling_shelters(lat, lon)
 * Calls OpenStreetMap Overpass API (8s timeout) for nearby hospital, clinic, community_centre,
 * library, place_of_worship, and mall within 3 km (auto-expanding to 5 km if <3 results).
 */
export async function findNearbyCoolingShelters(
  lat: number,
  lon: number,
  signal?: AbortSignal
): Promise<ShelterSearchResult> {
  const osmAreaUrl = buildOsmCenterUrl(lat, lon, 14);

  const queryRadius = async (radiusMeters: number): Promise<CoolingShelter[] | null> => {
    const query = `
[out:json][timeout:7];
(
  nwr["amenity"~"^(hospital|clinic|community_centre|library|place_of_worship)$"](around:${radiusMeters},${lat},${lon});
  nwr["shop"="mall"](around:${radiusMeters},${lat},${lon});
);
out center 25;
`.trim();

    try {
      const res = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
          'User-Agent': 'CairnClimateAgent/1.0 (https://openstreetmap.org)',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: combineSignals(signal, 8000),
      });

      if (!res.ok) return null;
      const json = (await res.json()) as { elements?: OverpassElement[] };
      const elements = Array.isArray(json.elements) ? json.elements : [];

      const seenNames = new Set<string>();
      const parsed: CoolingShelter[] = [];

      for (const el of elements) {
        const elLat = el.lat ?? el.center?.lat;
        const elLon = el.lon ?? el.center?.lon;
        if (!Number.isFinite(elLat) || !Number.isFinite(elLon)) continue;

        const tags = el.tags || {};
        const rawCategory =
          tags.shop === 'mall' ? 'Mall / AC Concourse' : formatAmenityCategory(tags.amenity);
        const name = (tags['name:en'] || tags.name || rawCategory).trim();
        const dedupeKey = `${name.toLowerCase()}-${Math.round((elLat as number) * 1000)}`;
        if (seenNames.has(dedupeKey)) continue;
        seenNames.add(dedupeKey);

        const addressParts = [tags['addr:street'], tags['addr:suburb'], tags['addr:city']].filter(
          Boolean
        );

        parsed.push({
          id: `${el.type}-${el.id}`,
          name,
          category: rawCategory,
          lat: elLat as number,
          lon: elLon as number,
          distanceKm: haversineDistanceKm(lat, lon, elLat as number, elLon as number),
          address: addressParts.length > 0 ? addressParts.join(', ') : undefined,
          osmUrl: buildOsmDirectionsUrl(lat, lon, elLat as number, elLon as number),
        });
      }

      parsed.sort((a, b) => a.distanceKm - b.distanceKm);
      return parsed.slice(0, 5);
    } catch (err) {
      if (isAbortError(err) && signal?.aborted) throw err;
      return null;
    }
  };

  const results3km = await queryRadius(3000);
  if (results3km && results3km.length >= 3) {
    return {
      shelters: results3km,
      radiusKm: 3,
      source: 'overpass',
      osmAreaUrl,
    };
  }

  // Auto-expand to 5 km if <3 results (and Overpass did not outright fail on 3km)
  if (results3km !== null) {
    const results5km = await queryRadius(5000);
    if (results5km && results5km.length > 0) {
      return {
        shelters: results5km,
        radiusKm: 5,
        source: 'overpass',
        osmAreaUrl,
      };
    }
    if (results3km.length > 0) {
      return {
        shelters: results3km,
        radiusKm: 3,
        source: 'overpass',
        osmAreaUrl,
      };
    }
  }

  return {
    shelters: [],
    radiusKm: 5,
    source: 'fallback',
    fallbackNotice:
      'OpenStreetMap Overpass API was rate-limited or returned no tagged cooling venues within 5 km. Cairn never invents shelter addresses — open the live map below to locate nearby air-conditioned malls, clinics, mosques, or public buildings.',
    osmAreaUrl,
  };
}

function formatAmenityCategory(amenity?: string): string {
  switch (amenity) {
    case 'hospital':
      return 'Hospital';
    case 'clinic':
      return 'Clinic';
    case 'community_centre':
      return 'Community Center';
    case 'library':
      return 'Public Library';
    case 'place_of_worship':
      return 'Place of Worship';
    default:
      return 'Cooling Venue';
  }
}

/**
 * Extracts text cleanly from a PDF buffer using unpdf (server-side, zero native binaries).
 */
export async function extractPdfTextFromBuffer(buffer: Buffer): Promise<string> {
  const result = await extractText(new Uint8Array(buffer), { mergePages: true });
  const text = Array.isArray(result.text) ? result.text.join('\n') : String(result.text || '');
  return text.trim().slice(0, 45000);
}

function combineSignals(parent: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!parent) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([parent, timeoutSignal]);
  }
  return timeoutSignal;
}

function isAbortError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'AbortError' || err.name === 'TimeoutError' || err.message.includes('aborted'))
  );
}
