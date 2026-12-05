import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const PROJECT_ID = Deno.env.get("EE_PROJECT_ID")?.trim() || "landtech-511115";
const ALLOWED_ORIGIN = Deno.env.get("ALLOWED_ORIGIN")?.trim() || "*";

const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function respond(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function base64UrlEncode(data: Uint8Array): string {
  let binary = "";
  for (const byte of data) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function encodeJson(data: unknown): string {
  return base64UrlEncode(
    new TextEncoder().encode(JSON.stringify(data)),
  );
}

// Authenticate using the Google Earth Engine service account (server-side only).
async function getAccessToken(
  credentials: Record<string, unknown>,
): Promise<string> {
  const email = credentials.client_email;
  const privateKey = credentials.private_key;

  if (typeof email !== "string" || typeof privateKey !== "string") {
    throw new Error("Service-account JSON is missing required fields.");
  }

  const now = Math.floor(Date.now() / 1000);
  const header = encodeJson({ alg: "RS256", typ: "JWT" });
  const claim = encodeJson({
    iss: email,
    scope: "https://www.googleapis.com/auth/earthengine",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  });

  const unsignedToken = `${header}.${claim}`;
  const pem = privateKey
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");

  const binaryKey = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    binaryKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    new TextEncoder().encode(unsignedToken),
  );

  const assertion = `${unsignedToken}.${base64UrlEncode(
    new Uint8Array(signature),
  )}`;

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  const tokenData = await tokenResponse.json();
  if (!tokenResponse.ok || typeof tokenData.access_token !== "string") {
    throw new Error(
      `Google authentication failed (${tokenResponse.status}): ${
        tokenData.error_description ?? tokenData.error ?? "Unknown error"
      }`,
    );
  }

  return tokenData.access_token;
}

// Compute a scalar / metadata value in Earth Engine REST API.
async function computeEarthEngineValue(
  accessToken: string,
  expression: Record<string, unknown>,
) {
  const response = await fetch(
    `https://earthengine.googleapis.com/v1/projects/${PROJECT_ID}/value:compute`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expression }),
    },
  );
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

// Create an Earth Engine map tile endpoint.
async function createEarthEngineMap(
  accessToken: string,
  expression: Record<string, unknown>,
  bandIds: string[],
  ranges: { min: number; max: number }[],
  palette?: string[],
) {
  const visualizationOptions: Record<string, unknown> = { ranges };
  if (palette && palette.length > 0) {
    visualizationOptions.paletteColors = palette;
  }

  const response = await fetch(
    `https://earthengine.googleapis.com/v1/projects/${PROJECT_ID}/maps`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        expression,
        fileFormat: "PNG",
        bandIds,
        visualizationOptions,
      }),
    },
  );

  const data = await response.json().catch(() => ({}));
  return { success: response.ok, status: response.status, data };
}

function imageNotEqual(imageReference: string, classValue: number) {
  return {
    functionInvocationValue: {
      functionName: "Image.neq",
      arguments: {
        image1: { valueReference: imageReference },
        image2: { constantValue: classValue },
      },
    },
  };
}

function imageAnd(firstMask: string, secondMask: string) {
  return {
    functionInvocationValue: {
      functionName: "Image.and",
      arguments: {
        image1: { valueReference: firstMask },
        image2: { valueReference: secondMask },
      },
    },
  };
}

// Convert user GeoJSON polygon or center point into an Earth Engine Geometry expression node.
function buildGeometryNode(
  geometry?: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!geometry || typeof geometry !== "object") return null;

  // Unwrap GeoJSON Feature if provided
  const rawGeom =
    geometry.type === "Feature" &&
    geometry.geometry &&
    typeof geometry.geometry === "object"
      ? (geometry.geometry as Record<string, unknown>)
      : geometry;

  if (rawGeom.type === "Polygon" && Array.isArray(rawGeom.coordinates)) {
    return {
      functionInvocationValue: {
        functionName: "GeometryConstructors.Polygon",
        arguments: {
          coordinates: { constantValue: rawGeom.coordinates },
          geodesic: { constantValue: false },
        },
      },
    };
  }

  if (rawGeom.type === "Point" && Array.isArray(rawGeom.coordinates)) {
    return {
      functionInvocationValue: {
        functionName: "GeometryConstructors.Point",
        arguments: {
          coordinates: { constantValue: rawGeom.coordinates },
        },
      },
    };
  }

  return null;
}

type SensorChoice = "sentinel2" | "landsat";

function resolveSensor(
  requested: unknown,
  startDate: string,
): SensorChoice {
  if (requested === "landsat") return "landsat";
  if (requested === "sentinel2") return "sentinel2";
  // Sentinel-2 SR Harmonized coverage is reliable from April 2017 onward; use Landsat 8 for earlier dates.
  return startDate < "2017-04-01" ? "landsat" : "sentinel2";
}

function shiftDateDays(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

// Build filtered collection expression nodes (date + cloud + optional parcel bounds).
function buildFilteredCollectionNodes(
  sensor: SensorChoice,
  startDate: string,
  endDate: string,
  cloudLimit: number,
  geometryNode: Record<string, unknown> | null,
): { values: Record<string, unknown>; collectionRef: string; datasetId: string } {
  const datasetId =
    sensor === "landsat"
      ? "LANDSAT/LC08/C02/T1_L2"
      : "COPERNICUS/S2_SR_HARMONIZED";
  const cloudField =
    sensor === "landsat" ? "CLOUD_COVER" : "CLOUDY_PIXEL_PERCENTAGE";

  const values: Record<string, unknown> = {
    collection: {
      functionInvocationValue: {
        functionName: "ImageCollection.load",
        arguments: { id: { constantValue: datasetId } },
      },
    },
    dateRange: {
      functionInvocationValue: {
        functionName: "DateRange",
        arguments: {
          start: { constantValue: startDate },
          end: { constantValue: endDate },
        },
      },
    },
    dateFilter: {
      functionInvocationValue: {
        functionName: "Filter.dateRangeContains",
        arguments: {
          leftValue: { valueReference: "dateRange" },
          rightField: { constantValue: "system:time_start" },
        },
      },
    },
    dateFiltered: {
      functionInvocationValue: {
        functionName: "Collection.filter",
        arguments: {
          collection: { valueReference: "collection" },
          filter: { valueReference: "dateFilter" },
        },
      },
    },
    cloudFilter: {
      functionInvocationValue: {
        functionName: "Filter.lessThan",
        arguments: {
          leftField: { constantValue: cloudField },
          rightValue: { constantValue: cloudLimit },
        },
      },
    },
    cloudFiltered: {
      functionInvocationValue: {
        functionName: "Collection.filter",
        arguments: {
          collection: { valueReference: "dateFiltered" },
          filter: { valueReference: "cloudFilter" },
        },
      },
    },
  };

  let collectionRef = "cloudFiltered";

  if (geometryNode) {
    values.roiGeom = geometryNode;
    values.boundsFilter = {
      functionInvocationValue: {
        functionName: "Filter.intersects",
        arguments: {
          leftField: { constantValue: ".geo" },
          rightValue: { valueReference: "roiGeom" },
        },
      },
    };
    values.boundsFiltered = {
      functionInvocationValue: {
        functionName: "Collection.filter",
        arguments: {
          collection: { valueReference: "cloudFiltered" },
          filter: { valueReference: "boundsFilter" },
        },
      },
    };
    collectionRef = "boundsFiltered";
  }

  return { values, collectionRef, datasetId };
}

// Query Earth Engine for scene count & actual acquisition date (nearest clearest scene).
async function fetchAcquisitionMetadata(
  accessToken: string,
  sensor: SensorChoice,
  startDate: string,
  endDate: string,
  cloudLimit: number,
  geometryNode: Record<string, unknown> | null,
): Promise<{
  sceneCount: number;
  actualAcquisitionDate: string | null;
  cloudCover: number | null;
}> {
  const { values, collectionRef } = buildFilteredCollectionNodes(
    sensor,
    startDate,
    endDate,
    cloudLimit,
    geometryNode,
  );

  const cloudField =
    sensor === "landsat" ? "CLOUD_COVER" : "CLOUDY_PIXEL_PERCENTAGE";

  values.sorted = {
    functionInvocationValue: {
      functionName: "Collection.limit",
      arguments: {
        collection: { valueReference: collectionRef },
        limit: { constantValue: 1 },
        key: { constantValue: cloudField },
        ascending: { constantValue: true },
      },
    },
  };

  values.sceneCount = {
    functionInvocationValue: {
      functionName: "Collection.size",
      arguments: { collection: { valueReference: collectionRef } },
    },
  };

  values.timestamps = {
    functionInvocationValue: {
      functionName: "Collection.aggregate_array",
      arguments: {
        collection: { valueReference: "sorted" },
        property: { constantValue: "system:time_start" },
      },
    },
  };

  values.clouds = {
    functionInvocationValue: {
      functionName: "Collection.aggregate_array",
      arguments: {
        collection: { valueReference: "sorted" },
        property: { constantValue: cloudField },
      },
    },
  };

  values.metaDict = {
    functionInvocationValue: {
      functionName: "Dictionary",
      arguments: {
        input: {
          dictionaryValue: {
            values: {
              sceneCount: { valueReference: "sceneCount" },
              timestamps: { valueReference: "timestamps" },
              clouds: { valueReference: "clouds" },
            },
          },
        },
      },
    },
  };

  const res = await computeEarthEngineValue(accessToken, {
    values,
    result: "metaDict",
  });

  if (!res.ok || !res.data || typeof res.data !== "object") {
    return { sceneCount: 0, actualAcquisitionDate: null, cloudCover: null };
  }

  const count = Number(res.data.sceneCount ?? 0);
  const tsArray = Array.isArray(res.data.timestamps) ? res.data.timestamps : [];
  const cloudArray = Array.isArray(res.data.clouds) ? res.data.clouds : [];
  const firstTs = typeof tsArray[0] === "number" ? tsArray[0] : null;
  const actualAcquisitionDate = firstTs
    ? new Date(firstTs).toISOString().slice(0, 10)
    : null;
  const cloudCover =
    typeof cloudArray[0] === "number"
      ? Number(cloudArray[0].toFixed(1))
      : null;

  return { sceneCount: count, actualAcquisitionDate, cloudCover };
}

// Build RGB + NIR cloud-masked median composite for Sentinel-2 or Landsat 8.
function buildCompositeExpression(
  sensor: SensorChoice,
  startDate: string,
  endDate: string,
  cloudLimit: number,
  geometryNode: Record<string, unknown> | null,
  mode: "rgb" | "ndvi",
): {
  expression: Record<string, unknown>;
  bandIds: string[];
  ranges: { min: number; max: number }[];
  palette?: string[];
  datasetId: string;
} {
  const { values, collectionRef, datasetId } = buildFilteredCollectionNodes(
    sensor,
    startDate,
    endDate,
    cloudLimit,
    geometryNode,
  );

  if (sensor === "sentinel2") {
    values.sclBand = {
      functionInvocationValue: {
        functionName: "Image.select",
        arguments: {
          input: { argumentReference: "image" },
          bandSelectors: { constantValue: ["SCL"] },
        },
      },
    };

    const excludedClasses = [0, 1, 3, 7, 8, 9, 10, 11];
    for (const cls of excludedClasses) {
      values[`notClass${cls}`] = imageNotEqual("sclBand", cls);
    }

    let currentMask = `notClass${excludedClasses[0]}`;
    for (let i = 1; i < excludedClasses.length; i++) {
      const nextMask = `clearMask${i}`;
      values[nextMask] = imageAnd(currentMask, `notClass${excludedClasses[i]}`);
      currentMask = nextMask;
    }

    values.maskedImage = {
      functionInvocationValue: {
        functionName: "Image.updateMask",
        arguments: {
          image: { argumentReference: "image" },
          mask: { valueReference: currentMask },
        },
      },
    };

    values.selectedBands = {
      functionInvocationValue: {
        functionName: "Image.select",
        arguments: {
          input: { valueReference: "maskedImage" },
          bandSelectors: {
            constantValue: mode === "ndvi" ? ["B8", "B4"] : ["B4", "B3", "B2"],
          },
        },
      },
    };

    values.mapped = {
      functionInvocationValue: {
        functionName: "Collection.map",
        arguments: {
          collection: { valueReference: collectionRef },
          baseAlgorithm: {
            functionDefinitionValue: {
              argumentNames: ["image"],
              body: "selectedBands",
            },
          },
        },
      },
    };

    values.medianImage = {
      functionInvocationValue: {
        functionName: "ImageCollection.reduce",
        arguments: {
          collection: { valueReference: "mapped" },
          reducer: {
            functionInvocationValue: {
              functionName: "Reducer.median",
              arguments: {},
            },
          },
        },
      },
    };

    if (mode === "ndvi") {
      values.ndviImage = {
        functionInvocationValue: {
          functionName: "Image.normalizedDifference",
          arguments: {
            input: { valueReference: "medianImage" },
            bandNames: { constantValue: ["B8_median", "B4_median"] },
          },
        },
      };
      return {
        expression: { values, result: "ndviImage" },
        bandIds: ["nd"],
        ranges: [{ min: -0.1, max: 0.85 }],
        palette: ["#8B4513", "#D9A441", "#E9E39A", "#78B856", "#174C38"],
        datasetId,
      };
    }

    return {
      expression: { values, result: "medianImage" },
      bandIds: ["B4_median", "B3_median", "B2_median"],
      ranges: [
        { min: 0, max: 3000 },
        { min: 0, max: 3000 },
        { min: 0, max: 3000 },
      ],
      datasetId,
    };
  }

  // Landsat 8 Collection 2 Level-2
  values.selectedBands = {
    functionInvocationValue: {
      functionName: "Image.select",
      arguments: {
        input: { argumentReference: "image" },
        bandSelectors: {
          constantValue:
            mode === "ndvi"
              ? ["SR_B5", "SR_B4"]
              : ["SR_B4", "SR_B3", "SR_B2"],
        },
      },
    },
  };

  values.mapped = {
    functionInvocationValue: {
      functionName: "Collection.map",
      arguments: {
        collection: { valueReference: collectionRef },
        baseAlgorithm: {
          functionDefinitionValue: {
            argumentNames: ["image"],
            body: "selectedBands",
          },
        },
      },
    },
  };

  values.medianImage = {
    functionInvocationValue: {
      functionName: "ImageCollection.reduce",
      arguments: {
        collection: { valueReference: "mapped" },
        reducer: {
          functionInvocationValue: {
            functionName: "Reducer.median",
            arguments: {},
          },
        },
      },
    },
  };

  if (mode === "ndvi") {
    values.ndviImage = {
      functionInvocationValue: {
        functionName: "Image.normalizedDifference",
        arguments: {
          input: { valueReference: "medianImage" },
          bandNames: { constantValue: ["SR_B5_median", "SR_B4_median"] },
        },
      },
    };
    return {
      expression: { values, result: "ndviImage" },
      bandIds: ["nd"],
      ranges: [{ min: -0.1, max: 0.85 }],
      palette: ["#8B4513", "#D9A441", "#E9E39A", "#78B856", "#174C38"],
      datasetId,
    };
  }

  return {
    expression: { values, result: "medianImage" },
    bandIds: ["SR_B4_median", "SR_B3_median", "SR_B2_median"],
    ranges: [
      { min: 7000, max: 18000 },
      { min: 7000, max: 18000 },
      { min: 7000, max: 18000 },
    ],
    datasetId,
  };
}

// Compute mean NDVI inside the parcel polygon using Image.reduceRegion.
async function computeMeanNdvi(
  accessToken: string,
  sensor: SensorChoice,
  startDate: string,
  endDate: string,
  cloudLimit: number,
  geometryNode: Record<string, unknown> | null,
): Promise<number | null> {
  if (!geometryNode) return null;

  const built = buildCompositeExpression(
    sensor,
    startDate,
    endDate,
    cloudLimit,
    geometryNode,
    "ndvi",
  );
  const values = {
    ...(built.expression.values as Record<string, unknown>),
    regionMean: {
      functionInvocationValue: {
        functionName: "Image.reduceRegion",
        arguments: {
          image: { valueReference: "ndviImage" },
          reducer: {
            functionInvocationValue: {
              functionName: "Reducer.mean",
              arguments: {},
            },
          },
          geometry: { valueReference: "roiGeom" },
          scale: { constantValue: sensor === "landsat" ? 30 : 10 },
          maxPixels: { constantValue: 1000000 },
        },
      },
    },
  };

  const res = await computeEarthEngineValue(accessToken, {
    values,
    result: "regionMean",
  });

  if (!res.ok || !res.data || typeof res.data !== "object") return null;
  const val = (res.data as Record<string, unknown>).nd;
  return typeof val === "number" && Number.isFinite(val)
    ? Number(val.toFixed(3))
    : null;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const secret = Deno.env.get("EE_SERVICE_ACCOUNT_JSON");
    if (!secret) {
      return respond(
        {
          success: false,
          message: "EE_SERVICE_ACCOUNT_JSON is not configured on the server.",
        },
        500,
      );
    }

    let credentials: Record<string, unknown>;
    try {
      credentials = JSON.parse(secret);
    } catch {
      return respond(
        {
          success: false,
          message: "EE_SERVICE_ACCOUNT_JSON is not valid JSON.",
        },
        500,
      );
    }

    const accessToken = await getAccessToken(credentials);
    const requestUrl = new URL(req.url);

    // Secure tile proxy for Earth Engine map tiles
    if (
      req.method === "GET" &&
      requestUrl.searchParams.get("action") === "tile"
    ) {
      const mapName = requestUrl.searchParams.get("mapName") ?? "";
      const zoom = Number(requestUrl.searchParams.get("z"));
      const x = Number(requestUrl.searchParams.get("x"));
      const y = Number(requestUrl.searchParams.get("y"));

      const projectPattern = new RegExp(
        `^projects/${PROJECT_ID.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/maps/[A-Za-z0-9_-]+$`,
      );

      if (
        !projectPattern.test(mapName) ||
        !Number.isInteger(zoom) ||
        zoom < 0 ||
        zoom > 22 ||
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        x < 0 ||
        y < 0 ||
        x >= 2 ** zoom ||
        y >= 2 ** zoom
      ) {
        return respond(
          { success: false, message: "Invalid map name or tile coordinates." },
          400,
        );
      }

      const tileUrl =
        `https://earthengine.googleapis.com/v1/${mapName}/tiles/${zoom}/${x}/${y}`;
      const tileResponse = await fetch(tileUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (!tileResponse.ok) {
        const errorText = await tileResponse.text();
        return respond(
          {
            success: false,
            message: "Could not retrieve the Earth Engine tile.",
            details: errorText.slice(0, 600),
          },
          tileResponse.status,
        );
      }

      return new Response(await tileResponse.arrayBuffer(), {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type":
            tileResponse.headers.get("Content-Type") ?? "image/png",
          "Cache-Control": "private, max-age=300",
        },
      });
    }

    let requestBody: Record<string, unknown> = {};
    if (req.method === "POST") {
      try {
        const body: unknown = await req.json();
        if (body !== null && typeof body === "object" && !Array.isArray(body)) {
          requestBody = body as Record<string, unknown>;
        }
      } catch {
        return respond(
          { success: false, message: "Invalid JSON request body." },
          400,
        );
      }
    }

    // ACTION 1: Historical / Sentinel-2 / Landsat map with actual acquisition date & NDVI
    if (
      requestBody.action === "sentinel-map" ||
      requestBody.action === "historical-imagery"
    ) {
      const startDate =
        typeof requestBody.startDate === "string"
          ? requestBody.startDate
          : "2025-01-01";
      const endDate =
        typeof requestBody.endDate === "string"
          ? requestBody.endDate
          : "2025-03-01";
      const cloudLimit = Number(requestBody.cloudLimit ?? 30);
      const includeNdvi = Boolean(requestBody.includeNdvi);
      const validDate = /^\d{4}-\d{2}-\d{2}$/;

      if (
        !validDate.test(startDate) ||
        !validDate.test(endDate) ||
        startDate >= endDate ||
        !Number.isFinite(cloudLimit) ||
        cloudLimit < 0 ||
        cloudLimit > 100
      ) {
        return respond(
          {
            success: false,
            message:
              "Invalid dates or cloud limit. Use YYYY-MM-DD dates and a cloud limit from 0 to 100.",
          },
          400,
        );
      }

      const sensor = resolveSensor(requestBody.dataset, startDate);
      const geometryNode = buildGeometryNode(
        requestBody.geometry as Record<string, unknown> | undefined,
      );

      let effectiveStart = startDate;
      let effectiveEnd = endDate;
      let nearestFallbackUsed = false;

      let meta = await fetchAcquisitionMetadata(
        accessToken,
        sensor,
        effectiveStart,
        effectiveEnd,
        cloudLimit,
        geometryNode,
      );

      // If no clear scene exists in the exact window, widen search by ±45 days to find the nearest valid acquisition date
      if (meta.sceneCount === 0) {
        const widenedStart = shiftDateDays(startDate, -45);
        const widenedEnd = shiftDateDays(endDate, 45);
        const fallbackMeta = await fetchAcquisitionMetadata(
          accessToken,
          sensor,
          widenedStart,
          widenedEnd,
          Math.min(100, cloudLimit + 20),
          geometryNode,
        );

        if (fallbackMeta.sceneCount > 0) {
          effectiveStart = widenedStart;
          effectiveEnd = widenedEnd;
          meta = fallbackMeta;
          nearestFallbackUsed = true;
        }
      }

      if (meta.sceneCount === 0) {
        return respond(
          {
            success: false,
            mapCreated: false,
            sceneCount: 0,
            message:
              "No cloud-free satellite imagery was acquired for this parcel during the selected date window. Try expanding the date range or increasing the cloud limit.",
          },
          404,
        );
      }

      const rgbSpec = buildCompositeExpression(
        sensor,
        effectiveStart,
        effectiveEnd,
        nearestFallbackUsed ? Math.min(100, cloudLimit + 20) : cloudLimit,
        geometryNode,
        "rgb",
      );

      const rgbResult = await createEarthEngineMap(
        accessToken,
        rgbSpec.expression,
        rgbSpec.bandIds,
        rgbSpec.ranges,
      );

      if (!rgbResult.success) {
        return respond(
          {
            success: false,
            mapCreated: false,
            message: "Satellite map creation failed in Google Earth Engine.",
            details: rgbResult.data,
          },
          rgbResult.status,
        );
      }

      let ndviMapName: string | null = null;
      let meanNdvi: number | null = null;

      if (includeNdvi) {
        const ndviSpec = buildCompositeExpression(
          sensor,
          effectiveStart,
          effectiveEnd,
          nearestFallbackUsed ? Math.min(100, cloudLimit + 20) : cloudLimit,
          geometryNode,
          "ndvi",
        );

        const [ndviMapRes, computedMean] = await Promise.all([
          createEarthEngineMap(
            accessToken,
            ndviSpec.expression,
            ndviSpec.bandIds,
            ndviSpec.ranges,
            ndviSpec.palette,
          ),
          computeMeanNdvi(
            accessToken,
            sensor,
            effectiveStart,
            effectiveEnd,
            nearestFallbackUsed ? Math.min(100, cloudLimit + 20) : cloudLimit,
            geometryNode,
          ),
        ]);

        if (ndviMapRes.success && ndviMapRes.data?.name) {
          ndviMapName = String(ndviMapRes.data.name);
        }
        meanNdvi = computedMean;
      }

      return respond({
        success: true,
        mapCreated: true,
        mapName: rgbResult.data.name,
        ndviMapName,
        meanNdvi,
        dataset: rgbSpec.datasetId,
        sensor,
        startDate,
        endDate,
        effectiveStartDate: effectiveStart,
        effectiveEndDate: effectiveEnd,
        actualAcquisitionDate: meta.actualAcquisitionDate,
        cloudCover: meta.cloudCover,
        sceneCount: meta.sceneCount,
        nearestFallbackUsed,
        cloudLimit,
        bands: rgbSpec.bandIds,
        message: nearestFallbackUsed
          ? `No clear scene in exact range; loaded nearest valid acquisition (${meta.actualAcquisitionDate}).`
          : `Retrieved ${meta.sceneCount} clear scene(s); clearest acquisition ${meta.actualAcquisitionDate ?? startDate}.`,
      });
    }

    // ACTION 2: Health check
    const apiResponse = await fetch(
      `https://earthengine.googleapis.com/v1/projects/${PROJECT_ID}/algorithms`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );

    if (!apiResponse.ok) {
      const errorText = await apiResponse.text();
      return respond(
        {
          success: false,
          authenticated: true,
          message: "Google authentication succeeded, but Earth Engine access failed.",
          details: errorText.slice(0, 800),
        },
        apiResponse.status,
      );
    }

    return respond({
      success: true,
      authenticated: true,
      earthEngineConnected: true,
      project: PROJECT_ID,
      message: "Google Earth Engine authentication and API access succeeded.",
    });
  } catch (error) {
    return respond(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "An unexpected Earth Engine error occurred.",
      },
      500,
    );
  }
});
