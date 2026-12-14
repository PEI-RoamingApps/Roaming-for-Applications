import { useRef, useState } from "react";
import { AccessEndpoints } from "./AccessEndpoints";
import { MONITORING_TIMEOUT_MS } from "../hooks/useMonitoringEndpoint";
import {
  deployableZones,
  deployApplication,
  managementFailure,
  type DeploymentAccepted,
} from "../lib/applicationManagement";
import type { EdgeCloudZone } from "../types/developerApi";

type State =
  | { kind: "idle" | "submitting" }
  | { kind: "accepted"; outcome: DeploymentAccepted; zoneNames: string[] }
  | { kind: "failed"; message: string };

/** Shared Zone picker for a new Deployment, after registration or from an Application. */
export function ApplicationDeployment({
  app,
  zones,
  onAccepted,
  onCancel,
}: {
  app: { appId: string; name: string };
  zones: EdgeCloudZone[] | null;
  onAccepted?: () => void;
  onCancel?: () => void;
}) {
  const options = zones === null ? [] : deployableZones(zones);
  const [selected, setSelected] = useState<string[]>([]);
  const [state, setState] = useState<State>({ kind: "idle" });
  const pending = useRef(false);

  function toggle(zoneId: string) {
    setSelected((current) =>
      current.includes(zoneId) ? current.filter((id) => id !== zoneId) : [...current, zoneId],
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending.current || selected.length === 0) return;
    const zoneIds = options
      .filter(({ zone }) => selected.includes(zone.edgeCloudZoneId))
      .map(({ zone }) => zone.edgeCloudZoneId);
    const zoneNames = options
      .filter(({ zone }) => selected.includes(zone.edgeCloudZoneId))
      .map(({ zone }) => zone.edgeCloudZoneName);
    pending.current = true;
    setState({ kind: "submitting" });
    const request = new AbortController();
    const deadline = window.setTimeout(() => request.abort(), MONITORING_TIMEOUT_MS);
    try {
      const outcome = await deployApplication(
        { appId: app.appId, appName: app.name, zoneIds },
        request.signal,
      );
      setState({ kind: "accepted", outcome, zoneNames });
      onAccepted?.();
    } catch (error) {
      setState({
        kind: "failed",
        message: request.signal.aborted
          ? "The deployment request could not be confirmed. Open Application details to see whether it started."
          : managementFailure(error, "deploy"),
      });
    } finally {
      window.clearTimeout(deadline);
      pending.current = false;
    }
  }

  const accepted = state.kind === "accepted" ? state : null;

  return (
    <section className="mt-6" aria-labelledby="deploy-title">
      <h2 id="deploy-title" className="section-title">
        Deploy {app.name}
      </h2>
      <p className="mt-1 text-sm text-zinc-600">
        Choose one or more active Zones. One Zone creates an Instance; several Zones create one
        Deployment. We request the Zones you select and do not check whether they have enough
        capacity.
      </p>

      {accepted ? (
        <div role="status" className="mt-3 text-sm">
          <p className="data-status-ok">
            <span aria-hidden="true">●</span>{" "}
            {accepted.outcome.kind === "instance"
              ? `Instance request accepted for ${accepted.zoneNames.join(", ")}.`
              : `Deployment request accepted for ${accepted.zoneNames.join(", ")}.`}{" "}
          </p>
          {accepted.outcome.componentEndpointInfo?.length ? (
            <div className="mt-2">
              <p className="text-sm font-medium">Access endpoints</p>
              <AccessEndpoints endpoints={accepted.outcome.componentEndpointInfo} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-zinc-600">
              Instances are starting. Access endpoints will appear in Application details when
              available.
            </p>
          )}
          <p className="mt-2">
            <a className="text-link" href={`#/applications/${encodeURIComponent(app.appId)}`}>
              Open {app.name} in Applications
            </a>{" "}
            to follow the new Instances and recent operations.
          </p>
        </div>
      ) : (
        <form className="mt-3" onSubmit={(event) => void submit(event)}>
          <fieldset>
            <legend className="text-sm font-medium">Zones</legend>
            {zones === null ? (
              <p className="mt-2 text-sm text-amber-900" role="status">
                The Zone list could not be loaded. Refresh the page to try again, then choose where
                to deploy.
              </p>
            ) : options.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-600" role="status">
                No active Zones are available right now. You can register the Application and deploy
                later when a Zone is available.
              </p>
            ) : (
              <ul className="mt-2 space-y-1">
                {options.map(({ zone, label }) => (
                  <li key={zone.edgeCloudZoneId}>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={selected.includes(zone.edgeCloudZoneId)}
                        onChange={() => toggle(zone.edgeCloudZoneId)}
                      />
                      {label}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>

          <div role="status" aria-live="polite" className="mt-2 text-sm">
            {state.kind === "submitting" && <p>Submitting the Deployment…</p>}
            {state.kind === "failed" && <p className="text-amber-900">{state.message}</p>}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="submit"
              className="primary-button"
              disabled={state.kind === "submitting" || selected.length === 0}
            >
              {state.kind === "submitting" ? "Deploying…" : "Deploy"}
            </button>
            {onCancel && (
              <button
                type="button"
                className="secondary-button"
                disabled={state.kind === "submitting"}
                onClick={onCancel}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
