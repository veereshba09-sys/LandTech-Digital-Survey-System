import { useMemo } from 'react';
import { Download } from 'lucide-react';
import { acresToHectares } from '../data/landRecords';
import type { LandParcelRecord, SurveyApplicationRecord } from '../types';

interface ReportsPageProps {
  parcels: LandParcelRecord[];
  applications: SurveyApplicationRecord[];
  onExportSuccess: () => void;
}

export function ReportsPage({
  parcels,
  applications,
  onExportSuccess,
}: ReportsPageProps) {
  const districtBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { district: string; count: number; acres: number; verified: number }
    >();
    parcels.forEach((p) => {
      const current = map.get(p.district) ?? {
        district: p.district,
        count: 0,
        acres: 0,
        verified: 0,
      };
      current.count += 1;
      current.acres += p.areaAcres;
      if (p.verificationStatus === 'Verified') current.verified += 1;
      map.set(p.district, current);
    });
    return Array.from(map.values()).sort((a, b) => b.acres - a.acres);
  }, [parcels]);

  const statusBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    parcels.forEach((p) => {
      counts.set(p.verificationStatus, (counts.get(p.verificationStatus) ?? 0) + 1);
    });
    return Array.from(counts.entries());
  }, [parcels]);

  const handleExportCsv = () => {
    const headers = [
      'Land ID',
      'Survey Number',
      'Owner Name',
      'Village',
      'Taluk',
      'District',
      'Area (Acres)',
      'Area (Hectares)',
      'Land Type',
      'Verification Status',
      'Survey Date',
    ];
    const rows = parcels.map((p) => [
      p.id,
      p.surveyNumber,
      p.ownerName,
      p.village,
      p.taluk,
      p.district,
      p.areaAcres.toFixed(2),
      acresToHectares(p.areaAcres).toFixed(2),
      p.landType,
      p.verificationStatus,
      p.surveyDate,
    ]);

    const csv = [headers, ...rows]
      .map((cols) =>
        cols.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
      )
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `landtech-karnataka-records-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onExportSuccess();
  };

  const totalAcres = parcels.reduce((sum, p) => sum + p.areaAcres, 0);

  return (
    <div className="mx-auto w-full max-w-[1280px] space-y-6 px-5 py-7 sm:px-8 sm:py-8">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold text-[#174C38] dark:text-[#B7D9A8]">
            Analytics & Compliance
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#202923] dark:text-[#ECF2EE] sm:text-[28px]">
            Land Survey Reports
          </h1>
          <p className="mt-1 text-sm text-[#77827B] dark:text-[#9AA8A0]">
            District-wise area summaries, verification progress, and downloadable CSV registry exports.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-[#174C38] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#123D2D] whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          Download CSV Report
        </button>
      </header>

      {/* District Summary Table */}
      <section className="overflow-hidden rounded-xl border border-[#E5EAE5] bg-white dark:border-[#232F28] dark:bg-[#131B17]">
        <div className="border-b border-[#E5EAE5] px-5 py-4 dark:border-[#232F28]">
          <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
            District Parcel Coverage
          </h2>
          <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
            Aggregated agricultural acreage and verification completion across Karnataka districts
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E5EAE5] bg-[#FAFBF9] text-xs font-medium text-[#77827B] dark:border-[#232F28] dark:bg-[#18221D] dark:text-[#8E9C93]">
                <th className="px-5 py-3 font-medium">District</th>
                <th className="px-4 py-3 text-right font-medium">Parcels</th>
                <th className="px-4 py-3 text-right font-medium">Verified</th>
                <th className="px-4 py-3 text-right font-medium">Area (Acres)</th>
                <th className="px-5 py-3 text-right font-medium">Area (Hectares)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAE5] text-sm dark:divide-[#232F28]">
              {districtBreakdown.map((row) => (
                <tr key={row.district}>
                  <td className="px-5 py-3.5 font-medium text-[#202923] dark:text-[#ECF2EE]">
                    {row.district}
                  </td>
                  <td className="px-4 py-3.5 text-right tabular-nums text-[#525E57] dark:text-[#A4B3AA]">
                    {row.count}
                  </td>
                  <td className="px-4 py-3.5 text-right tabular-nums text-[#174C38] dark:text-[#B7D9A8]">
                    {row.verified} / {row.count}
                  </td>
                  <td className="px-4 py-3.5 text-right tabular-nums font-medium text-[#202923] dark:text-[#ECF2EE]">
                    {row.acres.toFixed(2)} ac
                  </td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-[#525E57] dark:text-[#A4B3AA]">
                    {acresToHectares(row.acres).toFixed(2)} ha
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Two-column Verification & Application Summary */}
      <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
          <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
            Verification Distribution
          </h2>
          <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
            Parcel status breakdown across {parcels.length} mapped holdings
          </p>
          <div className="mt-4 space-y-3">
            {statusBreakdown.map(([label, count]) => {
              const pct = parcels.length ? Math.round((count / parcels.length) * 100) : 0;
              return (
                <div key={label}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#202923] dark:text-[#ECF2EE]">
                      {label}
                    </span>
                    <span className="tabular-nums text-[#77827B] dark:text-[#9AA8A0]">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#EFF3F0] dark:bg-[#1E2A23]">
                    <div
                      className="h-full rounded-full bg-[#174C38] dark:bg-[#8BAF96]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-[#E5EAE5] bg-white p-5 dark:border-[#232F28] dark:bg-[#131B17]">
          <h2 className="font-display text-base font-semibold text-[#202923] dark:text-[#ECF2EE]">
            Survey Applications Overview
          </h2>
          <p className="mt-0.5 text-xs text-[#77827B] dark:text-[#9AA8A0]">
            Summary of citizen and administrator survey requests
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-4">
            <div className="rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] p-3.5 dark:border-[#232F28] dark:bg-[#18221D]">
              <dt className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
                Total applications
              </dt>
              <dd className="mt-1 font-display tabular-nums text-2xl font-bold text-[#202923] dark:text-[#ECF2EE]">
                {applications.length}
              </dd>
            </div>
            <div className="rounded-lg border border-[#E5EAE5] bg-[#FAFBF9] p-3.5 dark:border-[#232F28] dark:bg-[#18221D]">
              <dt className="text-xs text-[#77827B] dark:text-[#9AA8A0]">
                Total area mapped
              </dt>
              <dd className="mt-1 font-display tabular-nums text-2xl font-bold text-[#174C38] dark:text-[#B7D9A8]">
                {totalAcres.toFixed(1)} ac
              </dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
