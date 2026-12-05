import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import type { SentinelMapResult } from '../types';

// Re-export modular database services so all existing imports continue working seamlessly
export {
  deleteLandParcelService,
  fetchLandParcelsService,
  fetchParcelBoundaryRevisionsService,
  registerLandParcelService,
  searchLandParcel,
  updateLandParcelService,
  verifyLandParcelService,
} from './landParcelsService';

export {
  fetchSurveyApplicationByIdService,
  fetchSurveyApplicationsService,
  reviewSurveyApplicationService,
  saveAdminBoundaryRevisionService,
  submitSurveyApplicationService,
} from './surveyApplicationsService';

export {
  fetchNotificationsService,
  markNotificationReadService,
  resolveAuthenticatedUserProfile,
  updateUserProfileService,
} from './userProfileService';

/**
 * Requests genuine date-filtered satellite imagery from the Supabase `earth-engine`
 * Edge Function (Sentinel-2 or Landsat + NDVI) when configured and authenticated,
 * or resolves the closest real dated Esri World Imagery Wayback archive release.
 */
export async function createSentinelMapService(
  startDate = '2024-10-01',
  endDate = '2024-12-31',
  cloudLimit = 30,
  options?: {
    geometry?: unknown;
    dataset?: 'auto' | 'sentinel2' | 'landsat';
    includeNdvi?: boolean;
    excludeReleaseNum?: number;
  }
): Promise<SentinelMapResult> {
  if (!startDate || !endDate) {
    throw new Error('Please select both satellite imagery dates.');
  }
  if (new Date(startDate) >= new Date(endDate)) {
    throw new Error('End date must be later than start date.');
  }
  if (!Number.isFinite(cloudLimit) || cloudLimit < 0 || cloudLimit > 100) {
    throw new Error('Cloud coverage must be between 0 and 100.');
  }

  const datasetChoice = options?.dataset ?? 'auto';
  const includeNdvi = Boolean(options?.includeNdvi);

  if (isSupabaseConfigured && supabase) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const { data, error } = await supabase.functions.invoke('earth-engine', {
        body: {
          action: 'historical-imagery',
          startDate,
          endDate,
          cloudLimit,
          dataset: datasetChoice,
          geometry: options?.geometry ?? null,
          includeNdvi,
        },
      });

      if (error) {
        throw new Error(
          error.message ||
            'Google Earth Engine Edge Function request failed. Verify EE_SERVICE_ACCOUNT_JSON is configured in Supabase secrets.'
        );
      }

      if (data?.success && data?.mapCreated && data?.mapName) {
        return {
          ...(data as SentinelMapResult),
          actualAcquisitionDate:
            data.actualAcquisitionDate || data.effectiveStartDate || startDate,
          source: 'earth-engine',
        };
      }

      if (data?.message) {
        throw new Error(String(data.message));
      }

      throw new Error(
        'Earth Engine returned an incomplete response. Please check Edge Function logs.'
      );
    }
  }

  // Resolve real dated historical imagery release from Esri World Imagery Wayback archive
  const { findClosestWaybackRelease } = await import('./waybackCatalog');
  const midpointMs =
    (new Date(`${startDate}T00:00:00Z`).getTime() +
      new Date(`${endDate}T00:00:00Z`).getTime()) /
    2;
  const midpointDate = new Date(midpointMs).toISOString().slice(0, 10);

  const { release, exactWindowMatch } = await findClosestWaybackRelease(
    midpointDate,
    options?.excludeReleaseNum
  );

  return {
    success: true,
    mapCreated: true,
    mapName: `wayback-release-${release.releaseNum}-${release.releaseDate}`,
    dataset: `Esri World Imagery Wayback (${release.releaseDate})`,
    sensor: 'wayback',
    startDate,
    endDate,
    actualAcquisitionDate: release.releaseDate,
    nearestFallbackUsed: !exactWindowMatch,
    cloudLimit,
    bands: ['R', 'G', 'B'],
    tileUrlTemplate: release.tileUrlTemplate,
    releaseNum: release.releaseNum,
    message: exactWindowMatch
      ? `Loaded archived satellite release captured ${release.releaseDate}.`
      : `Closest available archived satellite capture is ${release.releaseDate}. Sign in with Supabase + Google Earth Engine for Sentinel-2 / Landsat scene-level NDVI.`,
    source: 'esri-wayback-archive',
  };
}
