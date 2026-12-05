import { useState } from 'react';
import { MapPin } from 'lucide-react';
import type { LandParcelRecord } from '../types';
import { HistoricalComparisonPanel } from '../components/map/HistoricalComparisonPanel';

interface HistoricalImageryPageProps {
  parcels: LandParcelRecord[];
}

export function HistoricalImageryPage({ parcels }: HistoricalImageryPageProps) {
  const [selectedId, setSelectedId] = useState<string>(parcels[0]?.id ?? '');
  const selectedParcel =
    parcels.find((p) => p.id === selectedId) ?? parcels[0] ?? null;

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-6 px-5 py-7 sm:px-8 sm:py-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
            Geospatial Intelligence
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#202923] dark:text-[#ECF2EE] sm:text-[28px]">
            Historical Satellite Imagery
          </h1>
          <p className="mt-1 text-sm text-[#77827B] dark:text-[#9AA8A0]">
            Select a registered land parcel to compare Sentinel-2 observations across custom time windows.
          </p>
        </div>

        <div className="w-full sm:w-80">
          <label
            htmlFor="historical-parcel-select"
            className="block text-xs font-medium text-[#77827B] dark:text-[#9AA8A0]"
          >
            Select parcel to analyze
          </label>
          <select
            id="historical-parcel-select"
            value={selectedParcel?.id ?? ''}
            onChange={(e) => setSelectedId(e.target.value)}
            className="mt-1.5 h-10 w-full rounded-lg border border-[#E5EAE5] bg-white px-3 text-sm font-medium text-[#202923] focus:border-[#174C38] focus:outline-none dark:border-[#26342C] dark:bg-[#131B17] dark:text-[#ECF2EE]"
          >
            {parcels.map((p) => (
              <option key={p.id} value={p.id}>
                Survey {p.surveyNumber} — {p.ownerName} ({p.village})
              </option>
            ))}
          </select>
        </div>
      </header>

      {selectedParcel ? (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-[#E5EAE5] bg-white px-5 py-3.5 text-xs text-[#525E57] dark:border-[#232F28] dark:bg-[#131B17] dark:text-[#A4B3AA]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#202923] dark:text-[#ECF2EE]">
              <MapPin className="h-3.5 w-3.5 text-[#174C38] dark:text-[#B7D9A8]" />
              Survey No. {selectedParcel.surveyNumber}
            </span>
            <span aria-hidden="true">·</span>
            <span>{selectedParcel.ownerName}</span>
            <span aria-hidden="true">·</span>
            <span>
              {selectedParcel.village}, {selectedParcel.taluk}, {selectedParcel.district}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-medium text-[#174C38] dark:text-[#B7D9A8]">
              {selectedParcel.areaAcres.toFixed(2)} acres
            </span>
          </div>

          <HistoricalComparisonPanel
            surveyNumber={selectedParcel.surveyNumber}
            boundaryGeojson={selectedParcel.boundaryGeojson}
          />
        </>
      ) : (
        <div className="rounded-xl border border-[#E5EAE5] bg-white p-12 text-center text-sm text-[#77827B] dark:border-[#232F28] dark:bg-[#131B17]">
          No land parcels with GeoJSON boundaries available yet.
        </div>
      )}
    </div>
  );
}
