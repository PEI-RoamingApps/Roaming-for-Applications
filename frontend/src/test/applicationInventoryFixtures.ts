import type { CurrentUsage, CurrentWorkloadInventory } from "../types/monitoringApi";
import { usage } from "./monitoringFixtures";

export const registrationId = "83cf8360-d97e-4e51-9a7a-f095d744bc1f";
export const specificationId = "d3daa09b-5ca8-49ba-81fc-f5d4bdc5cc72";
export const localInventory: CurrentWorkloadInventory = {
  service_specification_id: registrationId,
  service_specification_name: "Video delivery specification",
  service_specification_version: "2.0",
  service_instance_ref: "video-eu-1",
  service_instance_state: "active",
  capability_ref: "Web tier",
  capability_state: "active",
  app_provider_id: "video-provider",
  origin: "local",
  application: {
    app_registration_id: registrationId,
    app_id: "b5e3d70d-5aa9-4544-ac05-05af05d2cc80",
    name: "Video Analytics",
  },
};

export const inventoryUsage: CurrentUsage = {
  ...usage,
  workloads: [
    { ...usage.workloads[0], inventory: localInventory },
    {
      ...usage.workloads[1],
      inventory: { ...localInventory, capability_ref: "Batch worker", application: undefined },
    },
    {
      ...usage.workloads[0],
      capability_instance_id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee",
      service_instance_id: "ffffffff-ffff-ffff-ffff-ffffffffffff",
      inventory: { ...localInventory, service_instance_ref: "video-eu-2" },
      sample: null,
    },
    {
      ...usage.workloads[0],
      capability_instance_id: "11111111-2222-3333-4444-555555555555",
      service_instance_id: "11111111-2222-3333-4444-666666666666",
      inventory: {
        ...localInventory,
        service_specification_id: specificationId,
        service_specification_name: "Partner execution",
        service_instance_ref: "partner-execution-1",
        service_instance_state: "degraded",
        capability_ref: "Stream worker",
        origin: "incoming_federated",
        federation_partner_ref: "operator-peer",
        application: null,
      },
      sample: null,
    },
  ],
  metrics: {},
  coverage: {},
};
