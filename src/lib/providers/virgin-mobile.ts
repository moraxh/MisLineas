import { ProxyAgent, fetch as undiciFetch } from "undici";
import { PROVIDER_TIMEOUT_MS } from "@/lib/data/content";
import { getResidentialProxyUrl } from "@/lib/proxy";
import type { LineResult } from "@/types";

// Cloudflare in front of mi.virginmobile.mx answers 403 to datacenter IPs, so
// the lookup goes out through the residential proxy when one is configured.
function getProxyAgent(): ProxyAgent | undefined {
  const proxyUrl = getResidentialProxyUrl();
  return proxyUrl ? new ProxyAgent(proxyUrl) : undefined;
}

export async function loookupCURPInVirginMobile(
  curp: string,
): Promise<LineResult> {
  const validationBody = {
    tipo_documento: "CURP",
    id_documento: curp,
  };

  const validationResponse = await undiciFetch(
    "https://mi.virginmobile.mx/api/v1/public/consulta-linea/findMsisdn",
    {
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      method: "POST",
      dispatcher: getProxyAgent(),
      headers: {
        "Content-Type": "application/json",
        // Cloudflare rejects the request with 403 when the Referer is missing,
        // even from a residential IP.
        Referer: "https://mi.virginmobile.mx/v1/consultatulinea",
      },
      body: JSON.stringify(validationBody),
    },
  );

  if (!validationResponse.ok) {
    console.error(
      "Failed to validate CURP with Virgin Mobile:",
      validationResponse.statusText,
    );

    return {
      company: "Virgin Mobile",
      lines: [],
      error: "Failed to validate CURP with Virgin Mobile",
    };
  }

  const validationData = (await validationResponse.json()) as {
    data?: { total_lineas?: unknown; lineas?: string[] };
  };
  const totalLineas = validationData?.data?.total_lineas;

  if (typeof totalLineas !== "number") {
    console.error(
      "[virgin-mobile] unrecognized response shape, refusing to guess:",
      JSON.stringify(validationData, null, 2),
    );
    return {
      company: "Virgin Mobile",
      lines: [],
      error: "Unrecognized response shape from Virgin Mobile",
    };
  }

  if (totalLineas === 0) {
    return {
      company: "Virgin Mobile",
      lines: [],
      isRegistered: false,
    };
  }

  return {
    company: "Virgin Mobile",
    lines: validationData.data?.lineas || [],
    isRegistered: true,
    rawApiResponse: validationData,
  };
}
