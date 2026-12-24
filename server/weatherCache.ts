import type { ClientWeatherReadings, ShelterSearchResult } from '../src/shared/types';

export interface NormalizedLiveWeather {
  locationName: string;
  country: string;
  latitude: number;
  longitude: number;
  timezone: string;
  observedAt: string;
  temperatureC: number;
  humidityPct: number;
  windSpeedKmh: number;
  precipitationMm: number;
  hourlyTimes: string[];
  hourlyTemps: number[];
  hourlyHumidities: number[];
  weatherSource: string;
}

export interface CachedCityWeather {
  weather: NormalizedLiveWeather;
  shelters: ShelterSearchResult;
}

export function normalizeCityKey(city: string): string {
  return city
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s,.-]/gu, '')
    .replace(/\s+/g, ' ');
}

export function createCityWeatherCache(ttlMs = 10 * 60 * 1000, maxEntries = 500) {
  const store = new Map<string, { value: CachedCityWeather; expiresAt: number }>();

  return {
    get(city: string, nowMs = Date.now()): CachedCityWeather | null {
      const key = normalizeCityKey(city);
      if (!key) return null;
      const entry = store.get(key);
      if (!entry) return null;
      if (nowMs >= entry.expiresAt) {
        store.delete(key);
        return null;
      }
      return entry.value;
    },
    set(city: string, value: CachedCityWeather, nowMs = Date.now()): void {
      const key = normalizeCityKey(city);
      if (!key) return;
      if (store.size >= maxEntries) {
        for (const [k, v] of store) {
          if (nowMs >= v.expiresAt) store.delete(k);
        }
        if (store.size >= maxEntries) {
          const oldest = store.keys().next().value;
          if (oldest !== undefined) store.delete(oldest);
        }
      }
      store.set(key, { value, expiresAt: nowMs + ttlMs });
    },
    clear(): void {
      store.clear();
    },
    size(): number {
      return store.size;
    },
  };
}

interface MetNorwayTimeseriesEntry {
  time?: string;
  data?: {
    instant?: {
      details?: {
        air_temperature?: number;
        relative_humidity?: number;
        wind_speed?: number;
      };
    };
    next_1_hours?: {
      details?: {
        precipitation_amount?: number;
      };
    };
  };
}

export interface MetNorwayCompactResponse {
  properties?: {
    timeseries?: MetNorwayTimeseriesEntry[];
  };
}

/**
 * Pure parser for MET Norway Locationforecast 2.0 compact JSON.
 */
export function parseMetNorwayForecast(
  json: MetNorwayCompactResponse,
  geo: {
    locationName: string;
    country: string;
    latitude: number;
    longitude: number;
    timezone: string;
  }
): NormalizedLiveWeather | null {
  const series = json?.properties?.timeseries;
  if (!Array.isArray(series) || series.length === 0) return null;

  const first = series[0];
  const details = first?.data?.instant?.details;
  if (
    !details ||
    typeof details.air_temperature !== 'number' ||
    !Number.isFinite(details.air_temperature) ||
    typeof details.relative_humidity !== 'number' ||
    !Number.isFinite(details.relative_humidity)
  ) {
    return null;
  }

  const hourlyTimes: string[] = [];
  const hourlyTemps: number[] = [];
  const hourlyHumidities: number[] = [];

  for (const item of series.slice(0, 36)) {
    const d = item?.data?.instant?.details;
    if (
      item?.time &&
      typeof d?.air_temperature === 'number' &&
      Number.isFinite(d.air_temperature) &&
      typeof d?.relative_humidity === 'number' &&
      Number.isFinite(d.relative_humidity)
    ) {
      hourlyTimes.push(item.time);
      hourlyTemps.push(d.air_temperature);
      hourlyHumidities.push(d.relative_humidity);
    }
  }

  const windMs = typeof details.wind_speed === 'number' && Number.isFinite(details.wind_speed)
    ? details.wind_speed
    : 0;
  const precip = first?.data?.next_1_hours?.details?.precipitation_amount;

  return {
    locationName: geo.locationName,
    country: geo.country,
    latitude: geo.latitude,
    longitude: geo.longitude,
    timezone: geo.timezone || 'UTC',
    observedAt: first.time || new Date().toISOString(),
    temperatureC: Math.round(details.air_temperature * 10) / 10,
    humidityPct: Math.max(0, Math.min(100, Math.round(details.relative_humidity))),
    windSpeedKmh: Math.round(windMs * 3.6 * 10) / 10,
    precipitationMm:
      typeof precip === 'number' && Number.isFinite(precip) ? Math.round(precip * 10) / 10 : 0,
    hourlyTimes,
    hourlyTemps,
    hourlyHumidities,
    weatherSource: 'MET Norway 2.0',
  };
}

export interface WttrInJsonResponse {
  current_condition?: Array<{
    temp_C?: string;
    humidity?: string;
    windspeedKmph?: string;
    precipMM?: string;
    localObsDateTime?: string;
  }>;
  nearest_area?: Array<{
    areaName?: Array<{ value?: string }>;
    region?: Array<{ value?: string }>;
    country?: Array<{ value?: string }>;
    latitude?: string;
    longitude?: string;
  }>;
  weather?: Array<{
    date?: string;
    hourly?: Array<{
      time?: string;
      tempC?: string;
      humidity?: string;
    }>;
  }>;
}

/**
 * Pure parser for wttr.in/{city}?format=j1 fallback JSON.
 */
export function parseWttrInJson(
  json: WttrInJsonResponse,
  fallbackGeo?: {
    locationName?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
    timezone?: string;
  }
): NormalizedLiveWeather | null {
  const current = json?.current_condition?.[0];
  if (!current) return null;

  const tempC = Number(current.temp_C);
  const humidity = Number(current.humidity);
  if (!Number.isFinite(tempC) || !Number.isFinite(humidity)) return null;

  const area = json?.nearest_area?.[0];
  const lat =
    fallbackGeo?.latitude !== undefined && Number.isFinite(fallbackGeo.latitude)
      ? fallbackGeo.latitude
      : Number(area?.latitude);
  const lon =
    fallbackGeo?.longitude !== undefined && Number.isFinite(fallbackGeo.longitude)
      ? fallbackGeo.longitude
      : Number(area?.longitude);

  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  const areaName = area?.areaName?.[0]?.value?.trim();
  const regionName = area?.region?.[0]?.value?.trim();
  const countryName = fallbackGeo?.country || area?.country?.[0]?.value?.trim() || '';
  const computedName =
    fallbackGeo?.locationName ||
    [areaName, regionName && regionName.toLowerCase() !== areaName?.toLowerCase() ? regionName : '']
      .filter(Boolean)
      .join(', ') ||
    'Target Location';

  const hourlyTimes: string[] = [];
  const hourlyTemps: number[] = [];
  const hourlyHumidities: number[] = [];

  for (const day of (json.weather || []).slice(0, 2)) {
    const dateStr = day.date;
    if (!dateStr || !Array.isArray(day.hourly)) continue;
    for (const slot of day.hourly) {
      const tVal = Number(slot.tempC);
      const hVal = Number(slot.humidity);
      const rawHour = Number(slot.time || 0) / 100;
      if (Number.isFinite(tVal) && Number.isFinite(hVal) && Number.isFinite(rawHour)) {
        const hh = String(Math.max(0, Math.min(23, Math.floor(rawHour)))).padStart(2, '0');
        hourlyTimes.push(`${dateStr}T${hh}:00`);
        hourlyTemps.push(tVal);
        hourlyHumidities.push(hVal);
      }
    }
  }

  const windKmh = Number(current.windspeedKmph);
  const precipMm = Number(current.precipMM);

  return {
    locationName: computedName,
    country: countryName,
    latitude: lat,
    longitude: lon,
    timezone: fallbackGeo?.timezone || 'UTC',
    observedAt: new Date().toISOString(),
    temperatureC: Math.round(tempC * 10) / 10,
    humidityPct: Math.max(0, Math.min(100, Math.round(humidity))),
    windSpeedKmh: Number.isFinite(windKmh) ? Math.round(windKmh * 10) / 10 : 0,
    precipitationMm: Number.isFinite(precipMm) ? Math.round(precipMm * 10) / 10 : 0,
    hourlyTimes,
    hourlyTemps,
    hourlyHumidities,
    weatherSource: 'wttr.in',
  };
}

/**
 * Validates browser-fetched Open-Meteo readings sent via client fallback to prevent bad/unbounded inputs.
 */
export function validateClientWeatherReadings(raw: unknown): ClientWeatherReadings | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const latitude = Number(obj.latitude);
  const longitude = Number(obj.longitude);
  const temperatureC = Number(obj.temperatureC);
  const humidityPct = Number(obj.humidityPct);

  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    !Number.isFinite(temperatureC) ||
    temperatureC < -90 ||
    temperatureC > 70 ||
    !Number.isFinite(humidityPct) ||
    humidityPct < 0 ||
    humidityPct > 100
  ) {
    return null;
  }

  const locationName =
    typeof obj.locationName === 'string' ? obj.locationName.trim().slice(0, 120) : '';
  if (!locationName) return null;

  const country = typeof obj.country === 'string' ? obj.country.trim().slice(0, 80) : '';
  const timezone = typeof obj.timezone === 'string' ? obj.timezone.trim().slice(0, 60) : 'UTC';
  const observedAt =
    typeof obj.observedAt === 'string' && obj.observedAt.trim()
      ? obj.observedAt.trim().slice(0, 40)
      : new Date().toISOString();

  const windSpeedKmh = Number(obj.windSpeedKmh);
  const precipitationMm = Number(obj.precipitationMm);

  const hourlyTimes = Array.isArray(obj.hourlyTimes)
    ? obj.hourlyTimes.slice(0, 48).filter((v): v is string => typeof v === 'string')
    : [];
  const hourlyTemps = Array.isArray(obj.hourlyTemps)
    ? obj.hourlyTemps.slice(0, 48).map(Number).filter(Number.isFinite)
    : [];
  const hourlyHumidities = Array.isArray(obj.hourlyHumidities)
    ? obj.hourlyHumidities.slice(0, 48).map(Number).filter(Number.isFinite)
    : [];

  return {
    locationName,
    country,
    latitude,
    longitude,
    timezone,
    observedAt,
    temperatureC: Math.round(temperatureC * 10) / 10,
    humidityPct: Math.round(humidityPct),
    windSpeedKmh: Number.isFinite(windSpeedKmh) ? Math.round(windSpeedKmh * 10) / 10 : 0,
    precipitationMm: Number.isFinite(precipitationMm) ? Math.round(precipitationMm * 10) / 10 : 0,
    hourlyTimes,
    hourlyTemps,
    hourlyHumidities,
  };
}
