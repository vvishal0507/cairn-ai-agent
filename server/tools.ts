import { extractText } from 'unpdf';
import type {
  ClientWeatherReadings,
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
import {
  createCityWeatherCache,
  parseMetNorwayForecast,
  parseWttrInJson,
  type MetNorwayCompactResponse,
  type NormalizedLiveWeather,
  type WttrInJsonResponse,
} from './weatherCache';

const CAIRN_USER_AGENT = 'CairnClimateAgent/1.0 (https://cairn-ai-agent.onrender.com)';
const cityWeatherCache = createCityWeatherCache(10 * 60 * 1000, 500);

export type WeatherToolOutcome =
  | {
      ok: true;
      data: WbgtCardData;
      geocodeLatencyMs: number;
      forecastLatencyMs: number;
      fromCache: boolean;
      weatherSource: string;
    }
  | {
      ok: false;
      errorCode: 'INVALID_LOCATION' | 'WEATHER_OUTAGE' | 'WEATHER_RATE_LIMITED';
      title: string;
      message: string;
      suggestion: string;
      retryLocation?: string;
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

interface NominatimItem {
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    country?: string;
  };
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

interface ResolvedGeo {
  locationName: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
}

function buildWbgtCardFromNormalized(
  weather: NormalizedLiveWeather,
  shelters: ShelterSearchResult,
  occupation: string,
  shiftHours: number
): WbgtCardData {
  const wetBulbC = calculateStullWetBulbC(weather.temperatureC, weather.humidityPct);
  const wbgtC = calculateOutdoorWbgtC(weather.temperatureC, wetBulbC);
  const riskLevel = classifyWbgtRisk(wbgtC);
  const protocol = buildWorkRestProtocol(riskLevel, occupation);

  const peakWindow =
    weather.hourlyTimes.length > 0 &&
    weather.hourlyTemps.length === weather.hourlyTimes.length &&
    weather.hourlyHumidities.length === weather.hourlyTimes.length
      ? detectPeakDangerWindow(
          weather.hourlyTimes,
          weather.hourlyTemps,
          weather.hourlyHumidities,
          weather.observedAt
        )
      : null;

  return {
    locationName: weather.locationName,
    country: weather.country,
    latitude: weather.latitude,
    longitude: weather.longitude,
    timezone: weather.timezone,
    observedAt: weather.observedAt,
    occupation,
    shiftHours,
    temperatureC: weather.temperatureC,
    humidityPct: weather.humidityPct,
    windSpeedKmh: weather.windSpeedKmh,
    precipitationMm: weather.precipitationMm,
    wetBulbC,
    wbgtC,
    riskLevel,
    protocol,
    peakWindow,
    shelters,
    weatherSource: weather.weatherSource,
  };
}

async function geocodeViaNominatim(
  city: string,
  signal?: AbortSignal
): Promise<{ status: 'ok'; geo: ResolvedGeo } | { status: 'not_found' } | { status: 'error' }> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
      city
    )}&format=jsonv2&limit=1&addressdetails=1`;
    const res = await fetch(url, {
      signal: combineSignals(signal, 8000),
      headers: {
        Accept: 'application/json',
        'User-Agent': CAIRN_USER_AGENT,
      },
    });
    if (!res.ok) return { status: 'error' };
    const items = (await res.json()) as NominatimItem[];
    const match = Array.isArray(items) ? items[0] : undefined;
    if (!match) return { status: 'not_found' };
    const lat = Number(match.lat);
    const lon = Number(match.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { status: 'not_found' };

    const cityLabel =
      match.address?.city ||
      match.address?.town ||
      match.address?.village ||
      match.name ||
      city;
    const stateLabel =
      match.address?.state &&
      match.address.state.toLowerCase() !== cityLabel.toLowerCase()
        ? match.address.state
        : null;

    return {
      status: 'ok',
      geo: {
        locationName: [cityLabel, stateLabel].filter(Boolean).join(', '),
        country: match.address?.country || '',
        latitude: lat,
        longitude: lon,
        timezone: 'UTC',
      },
    };
  } catch (err) {
    if (isAbortError(err) && signal?.aborted) throw err;
    return { status: 'error' };
  }
}

async function fetchForecastOpenMeteo(
  geo: ResolvedGeo,
  signal?: AbortSignal
): Promise<
  | { ok: true; weather: NormalizedLiveWeather }
  | { ok: false; rateLimited: boolean; httpStatus?: number }
> {
  try {
    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${geo.latitude}&longitude=${geo.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation&hourly=temperature_2m,relative_humidity_2m,precipitation_probability&forecast_days=2&timezone=auto`;
    const res = await fetch(forecastUrl, {
      signal: combineSignals(signal, 8500),
      headers: { Accept: 'application/json', 'User-Agent': CAIRN_USER_AGENT },
    });
    if (!res.ok) {
      return { ok: false, rateLimited: res.status === 429, httpStatus: res.status };
    }
    const json = (await res.json()) as ForecastResponse;
    const current = json.current;
    if (
      !current ||
      !Number.isFinite(current.temperature_2m) ||
      !Number.isFinite(current.relative_humidity_2m)
    ) {
      return { ok: false, rateLimited: false };
    }

    return {
      ok: true,
      weather: {
        locationName: geo.locationName,
        country: geo.country,
        latitude: geo.latitude,
        longitude: geo.longitude,
        timezone: json.timezone || geo.timezone || 'UTC',
        observedAt: current.time,
        temperatureC: Math.round(current.temperature_2m * 10) / 10,
        humidityPct: Math.max(0, Math.min(100, Math.round(current.relative_humidity_2m))),
        windSpeedKmh: Math.round((current.wind_speed_10m ?? 0) * 10) / 10,
        precipitationMm: Math.round((current.precipitation ?? 0) * 10) / 10,
        hourlyTimes: json.hourly?.time || [],
        hourlyTemps: json.hourly?.temperature_2m || [],
        hourlyHumidities: json.hourly?.relative_humidity_2m || [],
        weatherSource: 'Open-Meteo',
      },
    };
  } catch (err) {
    if (isAbortError(err) && signal?.aborted) throw err;
    return { ok: false, rateLimited: false };
  }
}

async function fetchForecastMetNorway(
  geo: ResolvedGeo,
  signal?: AbortSignal
): Promise<NormalizedLiveWeather | null> {
  try {
    const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${geo.latitude.toFixed(
      4
    )}&lon=${geo.longitude.toFixed(4)}`;
    const res = await fetch(url, {
      signal: combineSignals(signal, 8500),
      headers: {
        Accept: 'application/json',
        'User-Agent': CAIRN_USER_AGENT,
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as MetNorwayCompactResponse;
    return parseMetNorwayForecast(json, geo);
  } catch (err) {
    if (isAbortError(err) && signal?.aborted) throw err;
    return null;
  }
}

async function fetchForecastWttrIn(
  cityQuery: string,
  geo?: ResolvedGeo,
  signal?: AbortSignal
): Promise<NormalizedLiveWeather | null> {
  try {
    const url = `https://wttr.in/${encodeURIComponent(cityQuery)}?format=j1`;
    const res = await fetch(url, {
      signal: combineSignals(signal, 8500),
      headers: {
        Accept: 'application/json',
        'User-Agent': CAIRN_USER_AGENT,
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as WttrInJsonResponse;
    return parseWttrInJson(json, geo);
  } catch (err) {
    if (isAbortError(err) && signal?.aborted) throw err;
    return null;
  }
}

/**
 * Tool 1: fetch_live_weather_and_wbgt(location, occupation, shiftHours)
 * 3-layer zero-key strategy:
 *   (a) 10-minute in-memory server cache by normalized city name
 *   (b) Open-Meteo -> MET Norway Locationforecast 2.0 -> wttr.in automatic fallback
 *   (c) Browser-IP Open-Meteo clientWeather fallback when server IPs are rate-limited (HTTP 429)
 */
export async function fetchLiveWeatherAndWbgt(
  location: string,
  occupation: string,
  shiftHours: number,
  signal?: AbortSignal,
  clientWeather?: ClientWeatherReadings
): Promise<WeatherToolOutcome> {
  const cleanedLocation = location.trim();

  // Layer (c): If the client already fetched live Open-Meteo readings directly from the user's browser IP
  if (clientWeather) {
    const start = Date.now();
    const normalized: NormalizedLiveWeather = {
      locationName: clientWeather.locationName,
      country: clientWeather.country,
      latitude: clientWeather.latitude,
      longitude: clientWeather.longitude,
      timezone: clientWeather.timezone,
      observedAt: clientWeather.observedAt,
      temperatureC: clientWeather.temperatureC,
      humidityPct: clientWeather.humidityPct,
      windSpeedKmh: clientWeather.windSpeedKmh ?? 0,
      precipitationMm: clientWeather.precipitationMm ?? 0,
      hourlyTimes: clientWeather.hourlyTimes ?? [],
      hourlyTemps: clientWeather.hourlyTemps ?? [],
      hourlyHumidities: clientWeather.hourlyHumidities ?? [],
      weatherSource: 'Browser Open-Meteo',
    };
    const shelters = await findNearbyCoolingShelters(
      normalized.latitude,
      normalized.longitude,
      signal
    );
    if (cleanedLocation.length >= 2) {
      cityWeatherCache.set(cleanedLocation, { weather: normalized, shelters });
    }
    cityWeatherCache.set(normalized.locationName, { weather: normalized, shelters });

    return {
      ok: true,
      geocodeLatencyMs: 0,
      forecastLatencyMs: Math.max(1, Date.now() - start),
      fromCache: false,
      weatherSource: normalized.weatherSource,
      data: buildWbgtCardFromNormalized(normalized, shelters, occupation, shiftHours),
    };
  }

  if (cleanedLocation.length < 2) {
    return {
      ok: false,
      errorCode: 'INVALID_LOCATION',
      title: 'Location Needed',
      message: 'Please provide a valid city or district name to check live heat stress.',
      suggestion: 'Try asking: "Dubai outdoor shift WBGT" or "Riyadh construction shift today".',
    };
  }

  // Layer (a): 10-minute in-memory server cache by normalized city name
  const cached = cityWeatherCache.get(cleanedLocation);
  if (cached) {
    return {
      ok: true,
      geocodeLatencyMs: 0,
      forecastLatencyMs: 1,
      fromCache: true,
      weatherSource: `${cached.weather.weatherSource} (10m cache)`,
      data: buildWbgtCardFromNormalized(
        { ...cached.weather, weatherSource: `${cached.weather.weatherSource} (cached)` },
        cached.shelters,
        occupation,
        shiftHours
      ),
    };
  }

  // Step A: Geocode (Open-Meteo primary -> Nominatim fallback on HTTP 429 / outage)
  const geoStart = Date.now();
  let geo: ResolvedGeo | null = null;
  let rateLimited = false;

  try {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      cleanedLocation
    )}&count=1&language=en&format=json`;
    const geoRes = await fetch(geoUrl, {
      signal: combineSignals(signal, 8000),
      headers: { Accept: 'application/json', 'User-Agent': CAIRN_USER_AGENT },
    });

    if (geoRes.ok) {
      const geoJson = (await geoRes.json()) as GeocodingResponse;
      const match = geoJson.results?.[0];
      if (!match || !Number.isFinite(match.latitude) || !Number.isFinite(match.longitude)) {
        return {
          ok: false,
          errorCode: 'INVALID_LOCATION',
          title: `Location Not Found: "${cleanedLocation}"`,
          message: `Open-Meteo could not resolve "${cleanedLocation}" to real coordinates. No weather readings were invented.`,
          suggestion:
            'Please enter a clearer city and country (for example: "Dubai, UAE", "Chennai, India", or "Phoenix, US").',
        };
      }
      const admin1Distinct =
        match.admin1 && match.admin1.toLowerCase() !== match.name.toLowerCase()
          ? match.admin1
          : null;
      geo = {
        locationName: [match.name, admin1Distinct].filter(Boolean).join(', ') || match.name,
        country: match.country || '',
        latitude: match.latitude,
        longitude: match.longitude,
        timezone: match.timezone || 'UTC',
      };
    } else if (geoRes.status === 429) {
      rateLimited = true;
    }
  } catch (err) {
    if (isAbortError(err) && signal?.aborted) throw err;
  }

  // If Open-Meteo geocoding was rate-limited or failed, try Nominatim
  if (!geo) {
    const nom = await geocodeViaNominatim(cleanedLocation, signal);
    if (nom.status === 'ok') {
      geo = nom.geo;
    } else if (nom.status === 'not_found' && !rateLimited) {
      return {
        ok: false,
        errorCode: 'INVALID_LOCATION',
        title: `Location Not Found: "${cleanedLocation}"`,
        message: `Could not resolve "${cleanedLocation}" to real coordinates. No weather readings were invented.`,
        suggestion:
          'Please enter a clearer city and country (for example: "Dubai, UAE", "Chennai, India", or "Phoenix, US").',
      };
    }
  }

  const geocodeLatencyMs = Math.max(1, Date.now() - geoStart);

  // Step B: Live Forecast (Open-Meteo -> MET Norway Locationforecast 2.0 -> wttr.in)
  const forecastStart = Date.now();
  let weather: NormalizedLiveWeather | null = null;

  if (geo) {
    const omResult = await fetchForecastOpenMeteo(geo, signal);
    if (omResult.ok) {
      weather = omResult.weather;
    } else {
      if (omResult.rateLimited) rateLimited = true;
      // Fallback 1: MET Norway Locationforecast 2.0 (zero-key, global coordinates, strict User-Agent)
      weather = await fetchForecastMetNorway(geo, signal);
      // Fallback 2: wttr.in JSON
      if (!weather) {
        weather = await fetchForecastWttrIn(cleanedLocation, geo, signal);
      }
    }
  } else {
    // Geocoding itself failed/429'd — try wttr.in directly by city name
    weather = await fetchForecastWttrIn(cleanedLocation, undefined, signal);
  }

  const forecastLatencyMs = Math.max(1, Date.now() - forecastStart);

  if (!weather) {
    if (rateLimited) {
      return {
        ok: false,
        errorCode: 'WEATHER_RATE_LIMITED',
        title: 'Server Weather Rate-Limited (HTTP 429)',
        message: `Shared cloud IP was rate-limited fetching live weather for "${cleanedLocation}". Attempting direct browser fetch from your connection.`,
        suggestion: 'Retry in a moment or verify local heat advisories from your national weather service.',
        retryLocation: cleanedLocation,
      };
    }
    return {
      ok: false,
      errorCode: 'WEATHER_OUTAGE',
      title: 'Live Weather Service Unreachable',
      message: `Could not reach Open-Meteo, MET Norway, or wttr.in for "${cleanedLocation}". Cairn will never fabricate weather numbers.`,
      suggestion: 'Check network connectivity and retry, or consult local meteorological alerts.',
      retryLocation: cleanedLocation,
    };
  }

  const shelters = await findNearbyCoolingShelters(weather.latitude, weather.longitude, signal);

  // Cache live reading + shelters for 10 minutes
  cityWeatherCache.set(cleanedLocation, { weather, shelters });
  cityWeatherCache.set(weather.locationName, { weather, shelters });

  return {
    ok: true,
    geocodeLatencyMs,
    forecastLatencyMs,
    fromCache: false,
    weatherSource: weather.weatherSource,
    data: buildWbgtCardFromNormalized(weather, shelters, occupation, shiftHours),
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
          'User-Agent': CAIRN_USER_AGENT,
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
