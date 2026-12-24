import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCityWeatherCache,
  normalizeCityKey,
  parseMetNorwayForecast,
  parseWttrInJson,
  validateClientWeatherReadings,
} from './weatherCache';
import { calculateOutdoorWbgtC, calculateStullWetBulbC } from '../src/shared/wbgt';

test('createCityWeatherCache caches by normalized city key for 10 minutes and expires after TTL', () => {
  const cache = createCityWeatherCache(600_000);
  const entry = {
    weather: {
      locationName: 'Dubai',
      country: 'United Arab Emirates',
      latitude: 25.2,
      longitude: 55.27,
      timezone: 'Asia/Dubai',
      observedAt: '2026-12-24T12:00',
      temperatureC: 36,
      humidityPct: 50,
      windSpeedKmh: 12,
      precipitationMm: 0,
      hourlyTimes: [],
      hourlyTemps: [],
      hourlyHumidities: [],
      weatherSource: 'Open-Meteo',
    },
    shelters: {
      shelters: [],
      radiusKm: 3,
      source: 'fallback' as const,
      osmAreaUrl: 'https://www.openstreetmap.org/',
    },
  };

  assert.equal(normalizeCityKey('  Dubai,  UAE! '), 'dubai, uae');
  cache.set('Dubai', entry, 1_000);
  assert.ok(cache.get('  dubai  ', 1_000 + 599_999));
  assert.equal(cache.get('dubai', 1_000 + 600_001), null);
});

test('parseMetNorwayForecast parses Locationforecast 2.0 compact JSON and computes valid Stull WBGT', () => {
  const parsed = parseMetNorwayForecast(
    {
      properties: {
        timeseries: [
          {
            time: '2026-12-24T12:00:00Z',
            data: {
              instant: {
                details: {
                  air_temperature: 38.4,
                  relative_humidity: 48.2,
                  wind_speed: 4.5,
                },
              },
              next_1_hours: { details: { precipitation_amount: 0.2 } },
            },
          },
          {
            time: '2026-12-24T13:00:00Z',
            data: {
              instant: {
                details: { air_temperature: 40.0, relative_humidity: 52.0 },
              },
            },
          },
        ],
      },
    },
    {
      locationName: 'Dubai',
      country: 'UAE',
      latitude: 25.2,
      longitude: 55.27,
      timezone: 'Asia/Dubai',
    }
  );

  assert.ok(parsed);
  assert.equal(parsed.weatherSource, 'MET Norway 2.0');
  assert.equal(parsed.temperatureC, 38.4);
  assert.equal(parsed.humidityPct, 48);
  assert.equal(parsed.windSpeedKmh, 16.2);
  const tw = calculateStullWetBulbC(parsed.temperatureC, parsed.humidityPct);
  const wbgt = calculateOutdoorWbgtC(parsed.temperatureC, tw);
  assert.ok(Number.isFinite(tw) && Number.isFinite(wbgt) && wbgt > 25);
});

test('parseWttrInJson parses wttr.in format=j1 fallback data accurately', () => {
  const parsed = parseWttrInJson({
    current_condition: [
      { temp_C: '34', humidity: '62', windspeedKmph: '18', precipMM: '0.0' },
    ],
    nearest_area: [
      {
        areaName: [{ value: 'Chennai' }],
        region: [{ value: 'Tamil Nadu' }],
        country: [{ value: 'India' }],
        latitude: '13.083',
        longitude: '80.283',
      },
    ],
    weather: [
      {
        date: '2026-12-24',
        hourly: [
          { time: '900', tempC: '32', humidity: '65' },
          { time: '1200', tempC: '35', humidity: '60' },
        ],
      },
    ],
  });

  assert.ok(parsed);
  assert.equal(parsed.locationName, 'Chennai, Tamil Nadu');
  assert.equal(parsed.country, 'India');
  assert.equal(parsed.temperatureC, 34);
  assert.equal(parsed.humidityPct, 62);
  assert.equal(parsed.hourlyTimes.length, 2);
  assert.equal(parsed.weatherSource, 'wttr.in');
});

test('validateClientWeatherReadings accepts valid browser Open-Meteo telemetry and rejects out-of-range inputs', () => {
  const valid = validateClientWeatherReadings({
    locationName: 'Dubai',
    country: 'UAE',
    latitude: 25.2,
    longitude: 55.27,
    timezone: 'Asia/Dubai',
    observedAt: '2026-12-24T14:00',
    temperatureC: 31.2,
    humidityPct: 45,
  });
  assert.ok(valid);
  assert.equal(valid.temperatureC, 31.2);

  assert.equal(
    validateClientWeatherReadings({
      locationName: 'Bad',
      latitude: 999,
      longitude: 0,
      temperatureC: 25,
      humidityPct: 50,
    }),
    null
  );
  assert.equal(
    validateClientWeatherReadings({
      locationName: 'Bad',
      latitude: 25,
      longitude: 55,
      temperatureC: 150,
      humidityPct: 50,
    }),
    null
  );
});
