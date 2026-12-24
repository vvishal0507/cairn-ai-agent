import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOsmDirectionsUrl,
  buildWorkRestProtocol,
  calculateOutdoorWbgtC,
  calculateStullWetBulbC,
  classifyWbgtRisk,
  detectPeakDangerWindow,
  haversineDistanceKm,
} from './wbgt';

test('Stull (2011) wet-bulb matches reference value at 20°C / 50% RH', () => {
  const tw = calculateStullWetBulbC(20, 50);
  assert.ok(Math.abs(tw - 13.7) <= 0.2, `Expected ~13.7°C, got ${tw}`);
});

test('Outdoor WBGT formula 0.7*Tw + 0.3*T classifies EXTREME heat accurately', () => {
  const tw = calculateStullWetBulbC(42, 55);
  const wbgt = calculateOutdoorWbgtC(42, tw);
  assert.ok(wbgt >= 31, `Expected EXTREME WBGT >= 31°C, got ${wbgt}`);
  assert.equal(classifyWbgtRisk(wbgt), 'EXTREME');
});

test('WBGT risk thresholds match competition specification', () => {
  assert.equal(classifyWbgtRisk(24.9), 'LOW');
  assert.equal(classifyWbgtRisk(25.0), 'MODERATE');
  assert.equal(classifyWbgtRisk(27.9), 'MODERATE');
  assert.equal(classifyWbgtRisk(28.0), 'HIGH');
  assert.equal(classifyWbgtRisk(30.9), 'HIGH');
  assert.equal(classifyWbgtRisk(31.0), 'EXTREME');
});

test('Work/rest protocol scales hydration and rest intervals by risk level', () => {
  const extreme = buildWorkRestProtocol('EXTREME', 'Construction');
  const low = buildWorkRestProtocol('LOW', 'Construction');
  assert.equal(extreme.workMinutes, 15);
  assert.equal(extreme.restMinutes, 45);
  assert.ok(extreme.hydrationMlPerHour > low.hydrationMlPerHour);
});

test('Peak 24h danger window identifies hottest WBGT hours', () => {
  const times = ['2026-06-15T06:00', '2026-06-15T12:00', '2026-06-15T14:00', '2026-06-15T20:00'];
  const temps = [29, 39, 43, 32];
  const rhs = [55, 45, 50, 60];
  const peak = detectPeakDangerWindow(times, temps, rhs);
  assert.ok(peak);
  assert.equal(peak.peakTempC, 43);
  assert.equal(peak.peakRiskLevel, 'EXTREME');
});

test('Haversine distance and OSM URL construction are finite and accurate', () => {
  // Dubai Mall to Burj Khalifa is ~0.5 km
  const dist = haversineDistanceKm(25.1972, 55.2744, 25.1985, 55.2796);
  assert.ok(dist > 0.3 && dist < 1.0, `Expected ~0.55km, got ${dist}`);
  const url = buildOsmDirectionsUrl(25.1972, 55.2744, 25.1985, 55.2796);
  assert.ok(url.startsWith('https://www.openstreetmap.org/directions?'));
});
