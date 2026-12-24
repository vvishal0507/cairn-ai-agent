import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  ExternalLink,
  MapPin,
  PhoneCall,
  ShieldCheck,
  Thermometer,
  Clock,
} from 'lucide-react';
import type { LanguageCode, RiskLevel, SafetyCheckInType, WbgtCardData } from '../shared/types';
import { getUiStrings } from '../shared/i18n';
import { ShelterMap } from './ShelterMap';

interface WbgtCardProps {
  data: WbgtCardData;
  language: LanguageCode;
  onSafetyCheckIn: (type: SafetyCheckInType) => void;
}

const RISK_STYLES: Record<
  RiskLevel,
  { badge: string; accentText: string; label: string }
> = {
  LOW: {
    badge:
      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25',
    accentText: 'text-emerald-700 dark:text-emerald-400',
    label: 'LOW RISK',
  },
  MODERATE: {
    badge: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/25',
    accentText: 'text-amber-700 dark:text-amber-400',
    label: 'MODERATE RISK',
  },
  HIGH: {
    badge: 'bg-orange-500/12 text-orange-700 dark:text-orange-400 border border-orange-500/30',
    accentText: 'text-orange-700 dark:text-orange-400',
    label: 'HIGH RISK',
  },
  EXTREME: {
    badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-400 border border-rose-500/30',
    accentText: 'text-rose-700 dark:text-rose-400',
    label: 'EXTREME RISK',
  },
};

function formatShortTime(iso: string): string {
  const parts = iso.split('T');
  return parts[1] ? parts[1].slice(0, 5) : iso;
}

export function WbgtCard({ data, language, onSafetyCheckIn }: WbgtCardProps) {
  const t = getUiStrings(language);
  const [showEmergencyBox, setShowEmergencyBox] = useState(data.checkIn?.type === 'EMERGENCY');
  const riskStyle = RISK_STYLES[data.riskLevel];

  const handleCheckIn = (type: SafetyCheckInType) => {
    if (type === 'EMERGENCY') {
      setShowEmergencyBox(true);
    } else {
      setShowEmergencyBox(false);
    }
    onSafetyCheckIn(type);
  };

  return (
    <section
      data-testid="wbgt-card"
      aria-label={`Live WBGT Heat Stress Report for ${data.locationName}`}
      className="mt-3 rounded-2xl border border-[#E5E7EB] dark:border-[#262A34] bg-[#FFFFFF] dark:bg-[#161920] overflow-hidden"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[#E5E7EB] dark:border-[#262A34]">
        <div className="flex items-center gap-2 min-w-0">
          <Thermometer className="w-4 h-4 text-[#D97706] shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6] truncate">
              {data.locationName}
              {data.country ? `, ${data.country}` : ''}
            </h3>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF] font-mono tabular-nums">
              {data.occupation} · {data.shiftHours}h shift · Observed {formatShortTime(data.observedAt)} ({data.timezone})
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold font-mono tracking-tight whitespace-nowrap shrink-0 ${riskStyle.badge}`}
        >
          {data.riskLevel === 'EXTREME' || data.riskLevel === 'HIGH' ? (
            <AlertTriangle className="w-3.5 h-3.5" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5" />
          )}
          {riskStyle.label}
        </span>
      </div>

      {/* Compact Metric Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E5E7EB] dark:divide-[#262A34] border-b border-[#E5E7EB] dark:border-[#262A34]">
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">Air Temp</div>
          <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-[#111827] dark:text-[#F3F4F6]">
            {data.temperatureC.toFixed(1)}°C
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">Humidity</div>
          <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-[#111827] dark:text-[#F3F4F6]">
            {data.humidityPct}%
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
            Wet-Bulb (T<sub className="text-[10px]">w</sub>)
          </div>
          <div className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-[#111827] dark:text-[#F3F4F6]">
            {data.wetBulbC.toFixed(1)}°C
          </div>
        </div>
        <div className="px-4 py-3 bg-[#FAFAFA] dark:bg-[#12151B]">
          <div className="text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">Outdoor WBGT</div>
          <div className={`mt-0.5 text-lg font-bold font-mono tabular-nums ${riskStyle.accentText}`}>
            {data.wbgtC.toFixed(1)}°C
          </div>
        </div>
      </div>

      {/* Work / Rest / Hydration Protocol + Peak Window */}
      <div className="px-4 py-3.5 border-b border-[#E5E7EB] dark:border-[#262A34] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3 font-mono tabular-nums text-[#111827] dark:text-[#F3F4F6]">
            <span>
              <strong>Work/Rest:</strong> {data.protocol.workMinutes}m / {data.protocol.restMinutes}m
            </span>
            <span className="text-[#9CA3AF]" aria-hidden="true">·</span>
            <span>
              <strong>Hydration:</strong> {data.protocol.hydrationMlPerHour} mL/hr
            </span>
          </div>
          {data.peakWindow && (
            <div className="inline-flex items-center gap-1.5 text-[#6B7280] dark:text-[#9CA3AF] font-mono tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#D97706]" />
              <span>
                Peak 24h: {formatShortTime(data.peakWindow.startTime)}–{formatShortTime(data.peakWindow.endTime)} ({data.peakWindow.peakWbgtC.toFixed(1)}°C WBGT)
              </span>
            </div>
          )}
        </div>

        <ul className="space-y-1 text-xs text-[#374151] dark:text-[#D1D5DB]">
          {data.protocol.actions.map((action, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="mt-1.5 w-1 h-1 rounded-full bg-[#D97706] shrink-0" aria-hidden="true" />
              <span>{action}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Interactive Leaflet Cooling Shelters Map & Top Venues */}
      <div className="p-4 border-b border-[#E5E7EB] dark:border-[#262A34] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#111827] dark:text-[#F3F4F6]">
            <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>
              Nearby Cooling Shelters &amp; Clinics ({data.shelters.radiusKm} km radius · OpenStreetMap)
            </span>
          </div>
          <a
            href={data.shelters.osmAreaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#D97706] hover:underline whitespace-nowrap shrink-0"
          >
            Open OSM
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <ShelterMap
          lat={data.latitude}
          lon={data.longitude}
          locationName={data.locationName}
          shelters={data.shelters.shelters}
        />

        {data.shelters.shelters.length > 0 ? (
          <div className="divide-y divide-[#E5E7EB] dark:divide-[#262A34] rounded-xl border border-[#E5E7EB] dark:border-[#262A34]">
            {data.shelters.shelters.map((shelter) => (
              <div
                key={shelter.id}
                className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[#111827] dark:text-[#F3F4F6] truncate">
                    {shelter.name}
                  </div>
                  <div className="text-[#6B7280] dark:text-[#9CA3AF] truncate">
                    {shelter.category}
                    {shelter.address ? ` · ${shelter.address}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono tabular-nums text-[#374151] dark:text-[#D1D5DB]">
                    {shelter.distanceKm.toFixed(2)} km
                  </span>
                  <a
                    href={shelter.osmUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#D97706] hover:underline font-medium whitespace-nowrap"
                  >
                    Directions
                  </a>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 text-xs text-[#374151] dark:text-[#D1D5DB]">
            {data.shelters.fallbackNotice ||
              'No tagged venues returned by Overpass right now. Use the Open OSM link above to inspect nearby air-conditioned buildings.'}
          </div>
        )}
      </div>

      {/* One-Click Safety Check-In Bar */}
      <div className="px-4 py-3 bg-[#FAFAFA] dark:bg-[#12151B] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
            Safety Check-In
          </span>
          {data.checkIn && (
            <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
              Logged: {data.checkIn.type.replace('_', ' ')} at{' '}
              {new Date(data.checkIn.loggedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleCheckIn('SAFE_SHADE')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              data.checkIn?.type === 'SAFE_SHADE'
                ? 'bg-emerald-600 text-white'
                : 'bg-[#FFFFFF] dark:bg-[#161920] border border-[#E5E7EB] dark:border-[#262A34] text-[#111827] dark:text-[#F3F4F6] hover:border-emerald-500/50'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {t.safeInShade}
          </button>
          <button
            type="button"
            onClick={() => handleCheckIn('NEED_WATER')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              data.checkIn?.type === 'NEED_WATER'
                ? 'bg-[#D97706] text-white'
                : 'bg-[#FFFFFF] dark:bg-[#161920] border border-[#E5E7EB] dark:border-[#262A34] text-[#111827] dark:text-[#F3F4F6] hover:border-amber-500/50'
            }`}
          >
            <Droplets className="w-3.5 h-3.5" />
            {t.needWater}
          </button>
          <button
            type="button"
            onClick={() => handleCheckIn('EMERGENCY')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              data.checkIn?.type === 'EMERGENCY'
                ? 'bg-[#E11D48] text-white'
                : 'bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-400 hover:bg-rose-500/15'
            }`}
          >
            <PhoneCall className="w-3.5 h-3.5" />
            {t.emergencyCall}
          </button>
        </div>

        {showEmergencyBox && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-200 space-y-1"
          >
            <div className="font-semibold">
              Cairn is NOT an emergency responder — call local emergency services immediately:
            </div>
            <div className="font-mono">
              UAE: 999 (Police) / 998 (Ambulance) · EU / International: 112 · US / Canada: 911
            </div>
            <div>
              Move the person to shade/AC immediately, remove excess gear, apply cold wet cloths to neck/armpits/groin, and stay with them until medics arrive.
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
