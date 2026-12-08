import type {
  CurrentUsage,
  CurrentWorkload,
  FederationMonitoringInventory,
  MonitoringPartner,
} from "../types/monitoringApi";
import { distinctWorkloads, workloadsByServiceInstance } from "./applicationInventory";
import { monitoringApi } from "./monitoringApi";
import {
  isMonitoringMccMnc,
  isMonitoringUuid,
  MonitoringValidationError,
  parseFederationInventory,
} from "./monitoringValidation";

export async function loadFederationInventory(providerId: string, signal: AbortSignal) {
  const inventory = parseFederationInventory(
    await monitoringApi.getFederationInventory({ signal }),
  );
  if (inventory.provider_id !== providerId) {
    throw new MonitoringValidationError("federation inventory provider differs from scope");
  }
  return inventory;
}

export function federationCount(count: number, complete: boolean): number | string {
  return complete ? count : count > 0 ? `At least ${count}` : "Unavailable";
}

const normalizeMccMnc = (value: string) => value.replace("-", "");

export function federationPartners(inventory: FederationMonitoringInventory | null) {
  return new Map(inventory?.partners.map((partner) => [partner.id.toLowerCase(), partner]));
}

export function summarizeIncomingFederation(
  usage: CurrentUsage,
  inventory: FederationMonitoringInventory | null,
) {
  const partners = federationPartners(inventory);
  const partnerCodes = new Map<string, number>();
  for (const partner of partners.values()) {
    const code = normalizeMccMnc(partner.mcc_mnc);
    partnerCodes.set(code, (partnerCodes.get(code) ?? 0) + 1);
  }

  const incoming = [];
  const unknown = [];
  const usageByPartner = new Map<
    string,
    {
      partner: MonitoringPartner;
      instances: number;
      workloads: CurrentWorkload[];
    }
  >();
  for (const [id, rows] of workloadsByServiceInstance(distinctWorkloads(usage.workloads))) {
    const first = rows[0];
    const record = first.inventory;
    const instance = { id, zoneId: first.zone_id, inventory: record };
    const consistent =
      record &&
      rows.every(
        ({ inventory: row, zone_id }) =>
          row?.origin === record.origin &&
          row.service_specification_id.toLowerCase() ===
            record.service_specification_id.toLowerCase() &&
          row.app_provider_id.toLowerCase() === record.app_provider_id.toLowerCase() &&
          normalizeMccMnc(row.federation_partner_ref ?? "") ===
            normalizeMccMnc(record.federation_partner_ref ?? "") &&
          zone_id.toLowerCase() === first.zone_id.toLowerCase(),
      );
    if (!consistent || record.origin === "unknown") {
      unknown.push(instance);
      continue;
    }
    if (record.origin === "local") continue;

    const code = record.federation_partner_ref;
    const provider = isMonitoringUuid(record.app_provider_id)
      ? partners.get(record.app_provider_id.toLowerCase())
      : undefined;
    const matchingCode =
      isMonitoringMccMnc(code) &&
      provider &&
      normalizeMccMnc(code) === normalizeMccMnc(provider.mcc_mnc);
    const partner =
      matchingCode && partnerCodes.get(normalizeMccMnc(code)) === 1 ? provider : undefined;
    const issue = !inventory
      ? "Partner registry unavailable"
      : !isMonitoringMccMnc(code) || !isMonitoringUuid(record.app_provider_id)
        ? "Partner identity evidence is incomplete"
        : (provider && !partner) || ((partnerCodes.get(normalizeMccMnc(code)) ?? 0) > 0 && !partner)
          ? "Partner UUID and MCC/MNC conflict"
          : "Partner identity unresolved";

    incoming.push({ ...instance, partner, issue });
    if (partner) {
      const current = usageByPartner.get(partner.id);
      if (current) {
        current.workloads.push(...rows);
        current.instances++;
      } else {
        usageByPartner.set(partner.id, { partner, instances: 1, workloads: [...rows] });
      }
    }
  }

  return { incoming, unknown, usageByPartner: [...usageByPartner.values()] };
}
