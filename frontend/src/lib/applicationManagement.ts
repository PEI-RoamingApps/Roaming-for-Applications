import type { ComponentEndpointInfo, EdgeCloudZone } from "../types/developerApi";
import { parseComponentEndpointInfo } from "./applicationEndpoints";
import { APPLICATIONS_URL } from "./developerApi";
import { MonitoringApiError } from "./monitoringApi";
import { classifyMonitoringError } from "./monitoringError";
import { MonitoringValidationError, object } from "./monitoringValidation";
import { oegRequest } from "./oegRequest";

/** The supported registration shape (CAMARA Edge Application Management, issue #8). */
export type PackageType = "HELM" | "CONTAINER";
export type Protocol = "TCP" | "UDP" | "ANY";
export type Visibility = "VISIBILITY_EXTERNAL" | "VISIBILITY_INTERNAL";

export type NetworkInterfaceDraft = {
  interfaceId: string;
  protocol: Protocol;
  port: string;
  visibilityType: Visibility;
};

export type ComponentDraft = {
  componentName: string;
  networkInterfaces: NetworkInterfaceDraft[];
};

export type AdvancedTopologyDraft = {
  minNumberOfNodes: string;
  minNodeCpu: string;
  minNodeMemoryGib: string;
};

export type RegistrationDraft = {
  name: string;
  version: string;
  appProvider: string;
  packageType: PackageType;
  imagePath: string;
  cpu: string;
  memoryGib: string;
  storageGb: string;
  advanced: AdvancedTopologyDraft;
  components: ComponentDraft[];
};

export type RegistrationErrors = Record<string, string>;

export type AppManifest = {
  name: string;
  version: string;
  appProvider: string;
  packageType: PackageType;
  appRepo: { type: "PUBLICREPO"; imagePath: string };
  requiredResources: {
    infraKind: "kubernetes";
    isStandalone: boolean;
    applicationResources: {
      cpuPool: {
        numCPU: number;
        memory: number;
        topology: { minNumberOfNodes: number; minNodeCpu: number; minNodeMemory: number };
      };
    };
    additionalStorage?: string;
  };
  componentSpec: Array<{
    componentName: string;
    networkInterfaces: Array<{
      interfaceId: string;
      protocol: Protocol;
      port: number;
      visibilityType: Visibility;
    }>;
  }>;
};

const NAME = /^[A-Za-z][A-Za-z0-9_]{1,63}$/;
const PROVIDER = /^[A-Za-z][A-Za-z0-9_]{7,63}$/;
const INTERFACE_ID = /^[A-Za-z0-9][A-Za-z0-9_]{2,30}[A-Za-z0-9]$/;
const PROTOCOLS: Protocol[] = ["TCP", "UDP", "ANY"];
const VISIBILITIES: Visibility[] = ["VISIBILITY_EXTERNAL", "VISIBILITY_INTERNAL"];

function whole(value: string, minimum: number, maximum: number): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= minimum && number <= maximum ? number : null;
}

function memoryMb(value: string): number | null {
  if (!/^\d+(\.\d{1,3})?$/.test(value.trim())) return null;
  const megabytes = Math.round(Number(value) * 1024);
  return megabytes >= 1 && megabytes <= 16384 ? megabytes : null;
}

function optionalWhole(value: string, minimum: number, maximum: number): number | null | undefined {
  return value.trim() === "" ? undefined : whole(value, minimum, maximum);
}

function optionalMemoryMb(value: string): number | null | undefined {
  return value.trim() === "" ? undefined : memoryMb(value);
}

/**
 * Turns the guided form into the exact OEG manifest, refusing unsupported variants and
 * OEG's stricter interface-id rule. Returns field-keyed errors when anything is invalid.
 */
export function buildApplicationManifest(draft: RegistrationDraft): {
  errors: RegistrationErrors;
  manifest: AppManifest | null;
} {
  const errors: RegistrationErrors = {};
  const add = (key: string, message: string) => {
    errors[key] = message;
  };

  const name = draft.name.trim();
  if (!name) add("name", "Enter the Application name.");
  else if (!NAME.test(name))
    add("name", "Start with a letter; use letters, digits or underscores (2–64).");

  const version = draft.version.trim();
  if (!version) add("version", "Enter the Application version.");
  else if (version.length > 64) add("version", "Use at most 64 characters.");

  const appProvider = draft.appProvider.trim();
  if (!appProvider) add("appProvider", "Enter the Application Provider name.");
  else if (!PROVIDER.test(appProvider))
    add("appProvider", "Use 8–64 letters, digits or underscores, starting with a letter.");

  const imagePath = draft.imagePath.trim();
  if (!imagePath) add("imagePath", "Enter the public image path.");
  else if (imagePath.length > 2048) add("imagePath", "Use at most 2048 characters.");

  const cpu = whole(draft.cpu, 1, 256);
  if (cpu === null) add("cpu", "Enter whole vCPU from 1 to 256.");
  const memory = memoryMb(draft.memoryGib);
  if (memory === null) add("memoryGib", "Enter memory in GiB, from 0.001 to 16.");

  const storage = draft.storageGb.trim() === "" ? null : whole(draft.storageGb, 1, 1_000_000);
  if (draft.storageGb.trim() !== "" && storage === null)
    add("storageGb", "Enter whole GB, or leave storage empty.");

  const minNumberOfNodes = optionalWhole(draft.advanced.minNumberOfNodes, 1, 1000);
  if (minNumberOfNodes === null)
    add("advanced.minNumberOfNodes", "Enter whole nodes from 1 to 1000.");
  const minNodeCpu = optionalWhole(draft.advanced.minNodeCpu, 1, 256);
  if (minNodeCpu === null) add("advanced.minNodeCpu", "Enter whole vCPU from 1 to 256.");
  const minNodeMemory = optionalMemoryMb(draft.advanced.minNodeMemoryGib);
  if (minNodeMemory === null)
    add("advanced.minNodeMemoryGib", "Enter memory in GiB, from 0.001 to 16.");

  const componentNames = new Set<string>();
  if (draft.components.length === 0) add("components", "Add at least one component.");

  draft.components.forEach((component, index) => {
    const componentName = component.componentName.trim();
    if (!componentName) add(`components.${index}.componentName`, "Enter the component name.");
    else if (componentName.length > 64)
      add(`components.${index}.componentName`, "Use at most 64 characters.");
    else if (componentNames.has(componentName))
      add(`components.${index}.componentName`, "Use a unique component name.");
    componentNames.add(componentName);

    if (component.networkInterfaces.length === 0)
      add(`components.${index}.networkInterfaces`, "Add at least one network interface.");

    component.networkInterfaces.forEach((networkInterface, portIndex) => {
      const key = `components.${index}.networkInterfaces.${portIndex}`;
      if (!INTERFACE_ID.test(networkInterface.interfaceId.trim()))
        add(
          `${key}.interfaceId`,
          "Use 4–32 letters, digits or underscores, starting and ending with a letter or digit.",
        );
      if (!PROTOCOLS.includes(networkInterface.protocol))
        add(`${key}.protocol`, "Choose TCP, UDP or ANY.");
      if (whole(networkInterface.port, 1, 65535) === null)
        add(`${key}.port`, "Enter a port from 1 to 65535.");
      if (!VISIBILITIES.includes(networkInterface.visibilityType))
        add(`${key}.visibilityType`, "Choose external or internal.");
    });
  });

  if (Object.keys(errors).length > 0) return { errors, manifest: null };

  return {
    errors,
    manifest: {
      name,
      version,
      appProvider,
      packageType: draft.packageType,
      appRepo: { type: "PUBLICREPO", imagePath },
      requiredResources: {
        infraKind: "kubernetes",
        isStandalone: true,
        applicationResources: {
          cpuPool: {
            numCPU: cpu!,
            memory: memory!,
            topology: {
              minNumberOfNodes: minNumberOfNodes ?? 1,
              minNodeCpu: minNodeCpu ?? cpu!,
              minNodeMemory: minNodeMemory ?? memory!,
            },
          },
        },
        ...(storage !== null ? { additionalStorage: `${storage}GB` } : {}),
      },
      componentSpec: draft.components.map((component) => ({
        componentName: component.componentName.trim(),
        networkInterfaces: component.networkInterfaces.map((networkInterface) => ({
          interfaceId: networkInterface.interfaceId.trim(),
          protocol: networkInterface.protocol,
          port: whole(networkInterface.port, 1, 65535)!,
          visibilityType: networkInterface.visibilityType,
        })),
      })),
    },
  };
}

let nameSequence = 0;

/** OEG-minted identifiers stay hidden; generated names satisfy its pattern. */
export function generatedName(appName: string, kind: "instance" | "deployment"): string {
  const base =
    appName
      .replace(/[^A-Za-z0-9_]/g, "_")
      .replace(/^[^A-Za-z]+/, "")
      .slice(0, 40) || "app";
  nameSequence = (nameSequence + 1) % 46656;
  return `${base}_${kind}_${nameSequence.toString(36).padStart(3, "0")}`.slice(0, 64);
}

export async function registerApplication(
  manifest: AppManifest,
  signal: AbortSignal,
): Promise<{ appId: string }> {
  const body = object(
    await oegRequest("POST", `${APPLICATIONS_URL}/apps`, signal, manifest),
    "application",
  );
  if (typeof body.appId !== "string" || !body.appId)
    throw new MonitoringValidationError("application.appId");
  return { appId: body.appId };
}

export type DeploymentAccepted = {
  kind: "instance" | "deployment";
  zones: string[];
  reference: string;
  componentEndpointInfo?: ComponentEndpointInfo[];
};

/** One Zone creates an Instance; several Zones create one Deployment. */
export async function deployApplication(
  { appId, appName, zoneIds }: { appId: string; appName: string; zoneIds: string[] },
  signal: AbortSignal,
): Promise<DeploymentAccepted> {
  if (zoneIds.length === 0) throw new TypeError("Expected at least one Zone");

  if (zoneIds.length === 1) {
    const body = object(
      await oegRequest("POST", `${APPLICATIONS_URL}/appinstances`, signal, {
        name: generatedName(appName, "instance"),
        appId,
        edgeCloudZoneId: zoneIds[0],
      }),
      "instance",
    );
    if (typeof body.appInstanceId !== "string" || !body.appInstanceId)
      throw new MonitoringValidationError("instance.appInstanceId");
    return {
      kind: "instance",
      zones: zoneIds,
      reference: body.appInstanceId,
      componentEndpointInfo: parseComponentEndpointInfo(
        body.componentEndpointInfo,
        "instance.componentEndpointInfo",
      ),
    };
  }

  const body = object(
    await oegRequest("POST", `${APPLICATIONS_URL}/deployments`, signal, {
      appDeploymentName: generatedName(appName, "deployment"),
      appId,
      edgeCloudZones: zoneIds,
    }),
    "deployment",
  );
  if (typeof body.appDeploymentId !== "string" || !body.appDeploymentId)
    throw new MonitoringValidationError("deployment.appDeploymentId");
  return { kind: "deployment", zones: zoneIds, reference: body.appDeploymentId };
}

export async function terminateInstance(appInstanceId: string, signal: AbortSignal): Promise<void> {
  await oegRequest(
    "DELETE",
    `${APPLICATIONS_URL}/appinstances/${encodeURIComponent(appInstanceId)}`,
    signal,
  );
}

export async function terminateDeployment(
  appDeploymentId: string,
  signal: AbortSignal,
): Promise<void> {
  await oegRequest(
    "DELETE",
    `${APPLICATIONS_URL}/deployments/${encodeURIComponent(appDeploymentId)}`,
    signal,
  );
}

export async function unregisterApplication(appId: string, signal: AbortSignal): Promise<void> {
  await oegRequest("DELETE", `${APPLICATIONS_URL}/apps/${encodeURIComponent(appId)}`, signal);
}

/** Active Zones a developer may choose, with enough context to tell equal names apart. */
export function deployableZones(zones: EdgeCloudZone[]) {
  const active = zones.filter((zone) => zone.edgeCloudZoneStatus === "active");
  const counts = new Map<string, number>();
  for (const zone of active)
    counts.set(zone.edgeCloudZoneName, (counts.get(zone.edgeCloudZoneName) ?? 0) + 1);
  return active.map((zone) => {
    const context = [zone.edgeCloudProvider, zone.edgeCloudRegion]
      .filter((value): value is string => Boolean(value))
      .join(" · ");
    return {
      zone,
      label:
        (counts.get(zone.edgeCloudZoneName) ?? 0) > 1
          ? `${zone.edgeCloudZoneName} — ${context || zone.edgeCloudZoneId}`
          : zone.edgeCloudZoneName,
    };
  });
}

/** Developer-friendly recovery text (docs/ui-principles.md §9.4). */
export function managementFailure(
  error: unknown,
  action: "register" | "deploy" | "terminate-instance" | "terminate-deployment" | "unregister",
): string {
  if (error instanceof MonitoringApiError) {
    if (error.status === 400 || error.status === 422) {
      return action === "register"
        ? "The service rejected these details. Check the values and try again."
        : action === "deploy"
          ? "The service rejected the deployment request. Check the selected Zones and try again."
          : "The service rejected this request. Refresh the Application details and try again.";
    }
    if (error.status === 409)
      return action === "register"
        ? "An Application with these details already exists. Change the name or version and try again."
        : action === "deploy"
          ? "This Application is already deployed in the selected Zones. Choose different Zones."
          : action === "unregister"
            ? "This Application still has Instances or Deployments. Terminate them and wait until they are gone before unregistering it."
            : "The workload could not be terminated. Refresh Application details before trying again.";
    if (error.status === 404)
      return "This resource is no longer available. Refresh Application details to see the latest state.";
  }

  switch (classifyMonitoringError(error).kind) {
    case "unauthenticated":
      return "Your session has ended. Sign in again through the Portal, then try again.";
    case "forbidden":
      return action === "register"
        ? "Your account is not allowed to register Applications. Ask the platform administrator for Application Provider access."
        : action === "deploy"
          ? "Your account is not allowed to deploy Applications. Ask the platform administrator for Application Provider access."
          : "Your account is not allowed to manage this Application. Ask the platform administrator for Application Provider access.";
    case "communication":
    case "timeout":
    case "invalid":
      return action === "register"
        ? "The registration could not be confirmed. Refresh Applications before trying again."
        : action === "deploy"
          ? "The deployment request could not be confirmed. Open Application details to see whether it started."
          : "This request could not be confirmed. Refresh Application details before trying again.";
    default:
      return action === "register"
        ? "The Application was not registered. Check the values and try again."
        : action === "deploy"
          ? "The Deployment was not requested. Check the selected Zones and try again."
          : "The request could not be completed. Refresh Application details before trying again.";
  }
}
