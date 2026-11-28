'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bed,
  RefreshCw,
  AlertTriangle,
  Building2,
  ArrowUpRight,
  Radio,
} from 'lucide-react';
import { getApiBaseUrl } from '@/lib/api-config';
import {
  LiveBedData,
  fetchLiveBedAvailability,
  isUnregisteredBedInventory,
  subscribeNetworkBedAvailability,
} from '@/lib/bed-availability';

interface NetworkBedAvailabilityWidgetProps {
  title?: string;
  subtitle?: string;
  facilityId?: string;
  showFacilityBreakdown?: boolean;
  manageHref?: string;
  manageLabel?: string;
}

export function NetworkBedAvailabilityWidget({
  title = 'MediNexa Network Live Bed Availability',
  subtitle = 'Shared real-time inventory across active MediNexa hospitals',
  facilityId,
  showFacilityBreakdown = false,
  manageHref = '/portal/live-beds',
  manageLabel = 'Full Live View',
}: NetworkBedAvailabilityWidgetProps) {
  const apiUrl = getApiBaseUrl();
  const [data, setData] = useState<LiveBedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await fetchLiveBedAvailability(apiUrl, facilityId);
      setData(payload);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Live bed data unavailable');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, facilityId]);

  useEffect(() => {
    loadData();
    const unsub = subscribeNetworkBedAvailability(apiUrl, loadData, setLiveConnected);
    const timer = setInterval(loadData, 30000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, [apiUrl, loadData]);

  const isUnregistered = isUnregisteredBedInventory(data);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-600 dark:text-teal-400 flex items-center justify-center">
            <Bed className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                {title}
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  liveConnected
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Radio className="w-3 h-3" />
                {liveConnected ? 'WS Live' : 'Auto-Sync'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            href={manageHref}
            className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1"
          >
            <span>{manageLabel}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {loading && !data && !error ? (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 font-semibold animate-pulse text-center">
          Verifying real-time hospital bed inventory...
        </div>
      ) : error || !data ? (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                Live bed data unavailable
              </p>
              <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                {error || 'Unable to verify real-time hospital bed inventory from the backend. Not substituting zero.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : isUnregistered ? (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Building2 className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                {data.hasActiveHospitals === false
                  ? 'No active MediNexa network hospitals registered yet.'
                  : 'Hospital bed inventory has not been registered yet.'}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                Network hospitals need to register their actual wards and physical beds before verified bed availability can be displayed.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <p className="text-[10px] font-bold uppercase text-slate-500">Total Registered</p>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">{data.totalBeds}</p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
              <p className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Available</p>
              <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                {data.availableBeds === 0 ? '0 Available' : data.availableBeds}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800">
              <p className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300">Occupied</p>
              <p className="text-xl font-black text-blue-700 dark:text-blue-300 mt-0.5">{data.occupiedBeds}</p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
              <p className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">Reserved</p>
              <p className="text-xl font-black text-amber-700 dark:text-amber-300 mt-0.5">{data.reservedBeds ?? 0}</p>
            </div>
            <div className="p-3 rounded-xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800">
              <p className="text-[10px] font-bold uppercase text-purple-700 dark:text-purple-300">Cleaning</p>
              <p className="text-xl font-black text-purple-700 dark:text-purple-300 mt-0.5">{data.cleaningBeds ?? 0}</p>
            </div>
          </div>

          {showFacilityBreakdown && data.facilities && data.facilities.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Hospital-Wise Inventory Breakdown ({data.facilities.length})
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {data.facilities.map((fac) => (
                  <div
                    key={fac.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{fac.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {fac.inventoryRegistered === false || fac.status === 'UNREGISTERED'
                          ? 'Inventory not registered yet'
                          : `${fac.totalBeds} total • ${fac.occupiedBeds} occupied • ${fac.cleaningBeds ?? 0} cleaning`}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        fac.inventoryRegistered === false || fac.status === 'UNREGISTERED'
                          ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                          : fac.availableBeds === 0
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      {fac.inventoryRegistered === false || fac.status === 'UNREGISTERED'
                        ? 'UNREGISTERED'
                        : fac.availableBeds === 0
                        ? '0 Available'
                        : `${fac.availableBeds} Available`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

