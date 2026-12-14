import { useRef, useState, type FormEvent } from "react";
import { MONITORING_TIMEOUT_MS } from "../hooks/useMonitoringEndpoint";
import {
  buildApplicationManifest,
  managementFailure,
  registerApplication,
  type AdvancedTopologyDraft,
  type ComponentDraft,
  type NetworkInterfaceDraft,
  type RegistrationDraft,
  type RegistrationErrors,
} from "../lib/applicationManagement";
import type { EdgeCloudZone } from "../types/developerApi";
import { ApplicationDeployment } from "./ApplicationDeployment";

const initialDraft = (): RegistrationDraft => ({
  name: "",
  version: "1.0.0",
  appProvider: "",
  packageType: "HELM",
  imagePath: "",
  cpu: "",
  memoryGib: "",
  storageGb: "",
  advanced: { minNumberOfNodes: "", minNodeCpu: "", minNodeMemoryGib: "" },
  components: [
    {
      componentName: "",
      networkInterfaces: [
        {
          interfaceId: "",
          protocol: "TCP",
          port: "",
          visibilityType: "VISIBILITY_EXTERNAL",
        },
      ],
    },
  ],
});

function FieldError({ message, id }: { message: string | undefined; id: string }) {
  return message ? (
    <p id={id} className="mt-1 text-sm text-red-700" role="alert">
      {message}
    </p>
  ) : null;
}

/** Step one of the developer flow: record an Application before Deploying it. */
export function ApplicationRegistration({
  zones,
  onExit,
  onRegistered,
}: {
  zones: EdgeCloudZone[];
  onExit: () => void;
  onRegistered: () => void;
}) {
  const [draft, setDraft] = useState(initialDraft);
  const [errors, setErrors] = useState<RegistrationErrors>({});
  const [state, setState] = useState<"editing" | "submitting">("editing");
  const [failure, setFailure] = useState<string | null>(null);
  const [registered, setRegistered] = useState<{ appId: string; name: string } | null>(null);
  const [deploying, setDeploying] = useState(false);
  const pending = useRef(false);

  function update<K extends keyof RegistrationDraft>(key: K, value: RegistrationDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updateAdvanced(key: keyof AdvancedTopologyDraft, value: string) {
    setDraft((current) => ({ ...current, advanced: { ...current.advanced, [key]: value } }));
  }

  function updateComponent(index: number, next: ComponentDraft) {
    setDraft((current) => ({
      ...current,
      components: current.components.map((component, at) => (at === index ? next : component)),
    }));
  }

  function updateInterface(
    componentIndex: number,
    interfaceIndex: number,
    key: keyof NetworkInterfaceDraft,
    value: string,
  ) {
    setDraft((current) => ({
      ...current,
      components: current.components.map((component, at) =>
        at === componentIndex
          ? {
              ...component,
              networkInterfaces: component.networkInterfaces.map((networkInterface, port) =>
                port === interfaceIndex ? { ...networkInterface, [key]: value } : networkInterface,
              ),
            }
          : component,
      ),
    }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current) return;
    const { errors: found, manifest } = buildApplicationManifest(draft);
    setErrors(found);
    setFailure(null);
    if (!manifest) return;

    pending.current = true;
    setState("submitting");
    const request = new AbortController();
    const deadline = window.setTimeout(() => request.abort(), MONITORING_TIMEOUT_MS);
    try {
      const { appId } = await registerApplication(manifest, request.signal);
      setRegistered({ appId, name: draft.name.trim() });
      onRegistered();
    } catch (error) {
      setFailure(
        request.signal.aborted
          ? "The registration could not be confirmed. Refresh Applications before trying again."
          : managementFailure(error, "register"),
      );
    } finally {
      window.clearTimeout(deadline);
      pending.current = false;
      setState("editing");
    }
  }

  if (registered) {
    return (
      <section className="mt-6 pb-10" aria-labelledby="registered-title">
        <h2 id="registered-title" className="section-title">
          Application registered
        </h2>
        <p role="status" className="mt-2 text-sm data-status-ok">
          <span aria-hidden="true">●</span> {registered.name} is registered and available for
          Deployment.
        </p>
        <p className="mt-2 text-sm text-zinc-600">
          Registration records the Application. Deploying it now runs it in the Zones you choose.
        </p>
        <p className="mt-2">
          <a className="text-link" href={`#/applications/${encodeURIComponent(registered.appId)}`}>
            Open {registered.name} in Applications
          </a>
        </p>
        {deploying ? (
          <ApplicationDeployment
            app={{ appId: registered.appId, name: registered.name }}
            zones={zones}
            onAccepted={onRegistered}
            onCancel={() => setDeploying(false)}
          />
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className="primary-button" onClick={() => setDeploying(true)}>
              Deploy now
            </button>
            <button type="button" className="secondary-button" onClick={onExit}>
              Finish
            </button>
          </div>
        )}
      </section>
    );
  }

  const error = (key: string) => errors[key];

  return (
    <section className="mt-6 pb-10" aria-labelledby="register-title">
      <h2 id="register-title" className="section-title">
        Register application
      </h2>
      <p className="mt-1 text-sm text-zinc-600">
        Registration records the Application. Deployment, the next step, runs it in Zones. The
        Application Provider is the name stored on the profile; it is separate from your signed-in
        account.
      </p>

      <form className="mt-4 space-y-5" noValidate onSubmit={(event) => void submit(event)}>
        {Object.keys(errors).length > 0 && (
          <p role="alert" className="text-sm text-red-700">
            Check the highlighted fields before registering.
          </p>
        )}
        {failure && (
          <p role="status" className="text-sm text-amber-900">
            {failure}
          </p>
        )}

        <fieldset>
          <legend className="text-sm font-semibold">Application</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Application name
              <input
                value={draft.name}
                aria-invalid={Boolean(error("name"))}
                aria-describedby={error("name") ? "error-name" : undefined}
                onChange={(event) => update("name", event.target.value)}
              />
              <FieldError id="error-name" message={error("name")} />
            </label>
            <label className="grid gap-1 text-sm">
              Application Provider
              <input
                value={draft.appProvider}
                aria-invalid={Boolean(error("appProvider"))}
                aria-describedby={error("appProvider") ? "error-appProvider" : undefined}
                onChange={(event) => update("appProvider", event.target.value)}
              />
              <FieldError id="error-appProvider" message={error("appProvider")} />
            </label>
            <label className="grid gap-1 text-sm">
              Version
              <input
                value={draft.version}
                aria-invalid={Boolean(error("version"))}
                aria-describedby={error("version") ? "error-version" : undefined}
                onChange={(event) => update("version", event.target.value)}
              />
              <FieldError id="error-version" message={error("version")} />
            </label>
            <label className="grid gap-1 text-sm">
              Package type
              <select
                value={draft.packageType}
                onChange={(event) =>
                  update("packageType", event.target.value as RegistrationDraft["packageType"])
                }
              >
                <option value="HELM">HELM</option>
                <option value="CONTAINER">CONTAINER</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              Image path
              <input
                value={draft.imagePath}
                placeholder="https://…"
                aria-invalid={Boolean(error("imagePath"))}
                aria-describedby={error("imagePath") ? "error-imagePath" : undefined}
                onChange={(event) => update("imagePath", event.target.value)}
              />
              <FieldError id="error-imagePath" message={error("imagePath")} />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold">Resources</legend>
          <p className="mt-1 text-xs text-zinc-600">
            Collected in familiar units. The profile uses a one-node minimum with these same CPU and
            memory values unless you change the advanced topology.
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-sm">
              CPU (vCPU)
              <input
                inputMode="numeric"
                value={draft.cpu}
                aria-invalid={Boolean(error("cpu"))}
                aria-describedby={error("cpu") ? "error-cpu" : undefined}
                onChange={(event) => update("cpu", event.target.value)}
              />
              <FieldError id="error-cpu" message={error("cpu")} />
            </label>
            <label className="grid gap-1 text-sm">
              Memory (GiB)
              <input
                inputMode="decimal"
                value={draft.memoryGib}
                aria-invalid={Boolean(error("memoryGib"))}
                aria-describedby={error("memoryGib") ? "error-memoryGib" : undefined}
                onChange={(event) => update("memoryGib", event.target.value)}
              />
              <FieldError id="error-memoryGib" message={error("memoryGib")} />
            </label>
            <label className="grid gap-1 text-sm">
              Additional storage (GB, optional)
              <input
                inputMode="numeric"
                value={draft.storageGb}
                aria-invalid={Boolean(error("storageGb"))}
                aria-describedby={error("storageGb") ? "error-storageGb" : undefined}
                onChange={(event) => update("storageGb", event.target.value)}
              />
              <FieldError id="error-storageGb" message={error("storageGb")} />
            </label>
          </div>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm font-medium">Advanced topology</summary>
            <p className="mt-1 text-xs text-zinc-600">
              Leave a field empty to use one node with the CPU and memory above.
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1 text-sm">
                Minimum nodes
                <input
                  inputMode="numeric"
                  value={draft.advanced.minNumberOfNodes}
                  aria-invalid={Boolean(error("advanced.minNumberOfNodes"))}
                  onChange={(event) => updateAdvanced("minNumberOfNodes", event.target.value)}
                />
                <FieldError
                  id="error-advanced-minNumberOfNodes"
                  message={error("advanced.minNumberOfNodes")}
                />
              </label>
              <label className="grid gap-1 text-sm">
                CPU per node (vCPU)
                <input
                  inputMode="numeric"
                  value={draft.advanced.minNodeCpu}
                  aria-invalid={Boolean(error("advanced.minNodeCpu"))}
                  onChange={(event) => updateAdvanced("minNodeCpu", event.target.value)}
                />
                <FieldError id="error-advanced-minNodeCpu" message={error("advanced.minNodeCpu")} />
              </label>
              <label className="grid gap-1 text-sm">
                Memory per node (GiB)
                <input
                  inputMode="decimal"
                  value={draft.advanced.minNodeMemoryGib}
                  aria-invalid={Boolean(error("advanced.minNodeMemoryGib"))}
                  onChange={(event) => updateAdvanced("minNodeMemoryGib", event.target.value)}
                />
                <FieldError
                  id="error-advanced-minNodeMemoryGib"
                  message={error("advanced.minNodeMemoryGib")}
                />
              </label>
            </div>
          </details>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-semibold">Components</legend>
          <p className="mt-1 text-xs text-zinc-600">
            Describe each part of the Application and the ports it exposes.
          </p>
          {error("components") && (
            <p className="mt-1 text-sm text-red-700" role="alert">
              {error("components")}
            </p>
          )}
          <div className="mt-2 space-y-4">
            {draft.components.map((component, componentIndex) => (
              <fieldset key={componentIndex} className="rounded-lg border border-zinc-200 p-3">
                <legend className="px-1 text-sm font-medium">Component {componentIndex + 1}</legend>
                <label className="grid gap-1 text-sm">
                  Component name
                  <input
                    value={component.componentName}
                    aria-invalid={Boolean(error(`components.${componentIndex}.componentName`))}
                    onChange={(event) =>
                      updateComponent(componentIndex, {
                        ...component,
                        componentName: event.target.value,
                      })
                    }
                  />
                  <FieldError
                    id={`error-component-${componentIndex}`}
                    message={error(`components.${componentIndex}.componentName`)}
                  />
                </label>

                <div className="mt-3 space-y-3">
                  {component.networkInterfaces.map((networkInterface, interfaceIndex) => {
                    const key = `components.${componentIndex}.networkInterfaces.${interfaceIndex}`;
                    return (
                      <fieldset
                        key={interfaceIndex}
                        className="rounded-md border border-zinc-200 p-3"
                      >
                        <legend className="px-1 text-xs font-medium">
                          Interface {interfaceIndex + 1}
                        </legend>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <label className="grid gap-1 text-sm">
                            Interface ID
                            <input
                              value={networkInterface.interfaceId}
                              aria-invalid={Boolean(error(`${key}.interfaceId`))}
                              onChange={(event) =>
                                updateInterface(
                                  componentIndex,
                                  interfaceIndex,
                                  "interfaceId",
                                  event.target.value,
                                )
                              }
                            />
                            <FieldError
                              id={`error-interface-${componentIndex}-${interfaceIndex}`}
                              message={error(`${key}.interfaceId`)}
                            />
                          </label>
                          <label className="grid gap-1 text-sm">
                            Protocol
                            <select
                              value={networkInterface.protocol}
                              onChange={(event) =>
                                updateInterface(
                                  componentIndex,
                                  interfaceIndex,
                                  "protocol",
                                  event.target.value,
                                )
                              }
                            >
                              <option value="TCP">TCP</option>
                              <option value="UDP">UDP</option>
                              <option value="ANY">ANY</option>
                            </select>
                          </label>
                          <label className="grid gap-1 text-sm">
                            Port
                            <input
                              inputMode="numeric"
                              value={networkInterface.port}
                              aria-invalid={Boolean(error(`${key}.port`))}
                              onChange={(event) =>
                                updateInterface(
                                  componentIndex,
                                  interfaceIndex,
                                  "port",
                                  event.target.value,
                                )
                              }
                            />
                            <FieldError
                              id={`error-port-${componentIndex}-${interfaceIndex}`}
                              message={error(`${key}.port`)}
                            />
                          </label>
                          <label className="grid gap-1 text-sm">
                            Visibility
                            <select
                              value={networkInterface.visibilityType}
                              onChange={(event) =>
                                updateInterface(
                                  componentIndex,
                                  interfaceIndex,
                                  "visibilityType",
                                  event.target.value,
                                )
                              }
                            >
                              <option value="VISIBILITY_EXTERNAL">External</option>
                              <option value="VISIBILITY_INTERNAL">Internal</option>
                            </select>
                          </label>
                        </div>
                        {component.networkInterfaces.length > 1 && (
                          <button
                            type="button"
                            className="text-button mt-2"
                            onClick={() =>
                              updateComponent(componentIndex, {
                                ...component,
                                networkInterfaces: component.networkInterfaces.filter(
                                  (_, at) => at !== interfaceIndex,
                                ),
                              })
                            }
                          >
                            Remove interface
                          </button>
                        )}
                      </fieldset>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="text-button mt-2"
                  onClick={() =>
                    updateComponent(componentIndex, {
                      ...component,
                      networkInterfaces: [
                        ...component.networkInterfaces,
                        {
                          interfaceId: "",
                          protocol: "TCP",
                          port: "",
                          visibilityType: "VISIBILITY_EXTERNAL",
                        },
                      ],
                    })
                  }
                >
                  Add interface
                </button>
                {draft.components.length > 1 && (
                  <button
                    type="button"
                    className="text-button mt-2 ml-4"
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        components: current.components.filter((_, at) => at !== componentIndex),
                      }))
                    }
                  >
                    Remove component
                  </button>
                )}
              </fieldset>
            ))}
          </div>
          <button
            type="button"
            className="text-button mt-3"
            onClick={() =>
              setDraft((current) => ({
                ...current,
                components: [
                  ...current.components,
                  {
                    componentName: "",
                    networkInterfaces: [
                      {
                        interfaceId: "",
                        protocol: "TCP",
                        port: "",
                        visibilityType: "VISIBILITY_EXTERNAL",
                      },
                    ],
                  },
                ],
              }))
            }
          >
            Add component
          </button>
        </fieldset>

        <div className="flex flex-wrap gap-2">
          <button type="submit" className="primary-button" disabled={state === "submitting"}>
            {state === "submitting" ? "Registering…" : "Register application"}
          </button>
          <button type="button" className="secondary-button" onClick={onExit}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
