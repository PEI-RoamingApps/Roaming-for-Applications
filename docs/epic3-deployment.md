# Epic 3 local integration and deployment

The seven sibling repositories under `~/PEI/epic3-final` are being published
on `integration/epic3-final`. Review each Draft PR against its `main` branch.
Use matching revisions rather than mixing arbitrary branch tips. The following
backend/collector revisions are published; record the frontend revision once
its PR is opened. No new Epic 3 rollout to either VM is implied by publication.

| Repository | Reviewed revision |
| --- | --- |
| openop-monitoring | `ebe2b6f` |
| transformation-function-sdk | `94876b9fe25b746e4de20a4bfdaba8f7dae2c596` |
| service-resource-manager | `82a0a69` |
| federation-manager | `67b4bed` |
| open-exposure-gateway | `e9d138f` |
| helm | `a3d0be4` |

For a fresh workspace, clone the seven repositories as siblings and check out
these reviewed revisions (and the corresponding frontend PR revision). Do not
apply the old integration patches again to the published commits. Run the
following commands from the common parent using Bash.

## Local build

Use Python 3.12, uv, Node 22.12 or newer within the 22 series, npm, Helm 3,
Docker Buildx and a local Docker daemon. Use one fresh tag per set of inputs.
Keep the images local for verification.

```bash
cd ~/PEI/epic3-final
set -eu
export TAG=epic3-local-$(date -u +%Y%m%d%H%M%S)
export OUT="$(mktemp -d)"
for repo in service-resource-manager federation-manager open-exposure-gateway
do
  (cd "$repo" && uv sync --locked --extra dev --python 3.12)
done
(cd service-resource-manager && uv sync --locked --extra dev --reinstall-package openop-tfsdk)
docker buildx build --load -t "openop-storage-exporter:$TAG" ./openop-monitoring/storage-exporter
docker buildx build --load --build-context tfsdk=./transformation-function-sdk \
  -t "service-resource-manager:$TAG" ./service-resource-manager
docker buildx build --load -t "federation-manager:$TAG" ./federation-manager
docker buildx build --load -t "open-exposure-gateway:$TAG" ./open-exposure-gateway
docker buildx build --load -t "operator-monitoring:$TAG" ./Roaming-for-Applications/frontend
docker run --rm --network none --add-host portal.oop.svc.cluster.local:127.0.0.1 \
  "operator-monitoring:$TAG" nginx -t
```

## Publication order

1. Publish the reviewed TF SDK revision first. Record its full commit SHA,
   wheel digest and version. Do not overwrite an existing package version.
   The reviewed SDK source commit is published on the integration branch.
2. In SRM set `ci/tfsdk-revision` to that exact 40-character lowercase SHA.
   SRM revision `82a0a69` pins
   `94876b9fe25b746e4de20a4bfdaba8f7dae2c596`. GitLab's
   `ci/prepare-sources.sh` fetches and verifies the commit.
   Ensure runner access to the repository or `TFSDK_REPOSITORY` mirror.
   The separate SDK consumer job tests a candidate wheel.
3. SRM's `pyproject.toml` requires `openop-tfsdk==2.0.1` from the sibling
   directory. Its `uv.lock` records a path, so a lock check alone cannot
   identify a source revision. In a clean release workspace check the SDK
   tree is clean and its HEAD matches the pin. If version or dependency
   metadata changes, align the requirement and regenerate the lock with
   `uv lock`. Repeat the locked reinstall, tests and named-context build.
   Check the installed SDK source against that checkout in the image.
4. Publish the tested SRM image after CI passes. Qualify the compatible FM
   image and site manifests with it, then publish OEG and finally the frontend.
   Record immutable digests and the exact configuration for each site.
   FM's Dockerfile uses pip with pyproject. Retain the tested image.

## Local checks

```bash
for repo in service-resource-manager federation-manager open-exposure-gateway
do
  (cd "$repo" && .venv/bin/ruff check src tests && .venv/bin/ruff format --check src tests && .venv/bin/mypy src tests)
done
(cd service-resource-manager && .venv/bin/python -m pytest -q -rs tests)
(cd federation-manager && bash docs/loop/test-local.sh)
(cd open-exposure-gateway && .venv/bin/python -m pytest -q -rs tests)
(cd Roaming-for-Applications/frontend && npm ci && npm test && npm run build)
(cd helm && ../service-resource-manager/.venv/bin/python -m pytest -q tests)
uv venv --python 3.12 "$OUT/sdk"
(cd transformation-function-sdk && uv pip sync --python "$OUT/sdk/bin/python" --require-hashes ci/requirements.lock)
for suite in build lint typing tests
do
  (cd transformation-function-sdk && "$OUT/sdk/bin/python" ci/verify.py "$suite")
done
```

The FM loop launches disposable local services, uses the SRM test lifecycle
adapter and never installs a workload in Kubernetes. See FM
`docs/running-srm.md`. The SDK wheel suite excludes live NEF integration.

## Attribution and availability

SRM checks registration, order, provider, instance and zone provenance first.
A developer can see a measured subtotal only for verified workload generations.
Unverified rows stay in expected coverage. They supply no measurements.
Incomplete metric coverage for a verified generation can be provisional.
Operator monitoring keeps its own provisional policy.

- **Current.** The Kubernetes API provides the cluster UID, Helm-owned
  Deployment UIDs and Pod → ReplicaSet → Deployment owner references. The
  SDK checks the live inventory against changes during collection. SRM must
  have a matching `monitoring_identity_v1` recorded at activation. Unbound
  legacy deployments and readings without that proof remain unavailable.
- **History.** Developer reads require timestamped ownership evidence from
  the new private Kubernetes metadata collector in `openop-monitoring`.
  It is separate from the storage DaemonSet and uses the same image with
  `ownership_exporter.py` as its entry point. The SDK checks cluster UID,
  namespace, Helm release, Deployment and ReplicaSet UIDs and Pod ownership
  against the activation binding and KSM data. It withholds ambiguous or
  missing evidence, independently of metric coverage. The strict developer
  path evaluates measurements one 30-second scrape behind the chart time;
  CPU rates additionally require evidence covering their five-minute window.
  Continuity resets on gaps, changes, clock anomalies or collector restarts.
  Operator history retains the existing provisional policy. Historical data
  before trusted ownership collection, and legacy unbound deployments, cannot
  be made attributable by guessing. Remote metrics remain unavailable.

Local validation includes collector unit tests, SDK wheel tests and SRM tests.
The reported cross-repository test used a real disposable Prometheus with
Kubernetes metadata fixtures (`storage-exporter/verify_history.py`); it was
not a live Kubernetes deployment. Site acceptance remains mandatory.

## Site preparation after separate approval

Work on one operator at a time. Review a diff against live state with the
site's configuration owner. The Kind values contain example identities and
an `<IP>` placeholder. The Epic 3 overlay also changes authentication and
RBAC. Treat both as reference inputs. A full umbrella upgrade can replace
unrelated configuration. Keep existing ownership of each resource.

### Inventory and recovery

Set `CTX`, `NS` and `RELEASE` explicitly for this site and verify the context
against the operator's records. Protect the output as secrets. Run in Bash
from the common parent. These commands are for an authorized site session.

```bash
set -eu
umask 077
: "${CTX:?}" "${NS:?}" "${RELEASE:?}"
SITE_OUT=$(mktemp -d)
k=(kubectl --context "$CTX" -n "$NS")
helm --kube-context "$CTX" -n "$NS" history "$RELEASE" > "$SITE_OUT/history"
helm --kube-context "$CTX" -n "$NS" get values "$RELEASE" -a > "$SITE_OUT/values.yaml"
helm --kube-context "$CTX" -n "$NS" get manifest "$RELEASE" > "$SITE_OUT/release.yaml"
"${k[@]}" get deploy,svc,ingress,networkpolicy,cm,sa,role,rolebinding -o yaml > "$SITE_OUT/actual.yaml"
"${k[@]}" get pods -o json > "$SITE_OUT/pods.json"
"${k[@]}" get servicemonitors.monitoring.coreos.com -A -o yaml > "$SITE_OUT/monitors.yaml"
"${k[@]}" get clusterrole,clusterrolebinding -o yaml > "$SITE_OUT/rbac.yaml"
kubectl --context "$CTX" get namespace kube-system -o jsonpath='{.metadata.uid}{"\n"}'
```

- Record live image IDs, replicas, Service ports, selectors, mounted
  ConfigMaps, secret references and overrides outside Helm. Back up
  PostgreSQL and keys securely and test restoring them off-site or in an
  isolated environment. Record schema revisions and a write cutoff.
  FM runs Alembic at startup, with head `0013_status_watermark` in this tree.
  Rehearse all pending migrations on a copy, including connectivity history,
  context scoping and renewal data. Check old and new binaries against each
  schema before allowing mixed versions. SRM and OEG need no new monitoring
  tables. Check existing startup schema settings separately.
- Preserve the actual `BOOTSTRAP_TOPOLOGY_PATH` mount and its complete
  ConfigMap (normally `srmcontroller-topology`, key `topology.yaml`).
  Keep platform/operator IDs, zones, provider name, control path refs,
  namespaces, endpoints and credential mounts. Compare persisted records
  separately. Bootstrap only creates missing records. Check federation
  partners, directional contexts, agreements, quotas, expiries, encryption
  keys, database and NATS configuration. Preserve existing RBAC bindings.
  Verify SRM can get the `kube-system` namespace and list Deployments,
  ReplicaSets and pods in workload namespaces. Review node listing and
  cluster-wide pod accounting permissions separately before granting any.
- Keep the live Portal origin and upstream, Keycloak issuer, JWKS, audience,
  roles, claims, redirect URIs and host-only `oop_session` cookie handling.
  Preserve the frontend Service and **NodePort 30083 if already configured**.
  The example frontend manifest declares ClusterIP and a fixed local image.
  Change the image via the existing deployment owner. Check the frontend
  proxy resolves the site's Portal (`portal.oop.svc.cluster.local` by default).
- For each monitored cluster, put its own actual `kube-system` UID in the
  relevant `infrastructure.monitoring.cluster_generation_uid`. Preserve the
  Prometheus URL, scrape jobs, budgets, namespace and storage exporter. Use
  `backend: prometheus` for operator history. `metrics_api` is live-only.
  Merge a trusted `openop_cluster_uid` target label into just the appropriate
  cAdvisor, kube-state-metrics and storage-exporter scrape endpoints.
  Preserve existing ServiceMonitor `relabelings` and `metricRelabelings`,
  TLS and filters. Check actual local samples for the correct UID, Helm
  annotations, owner, pod and container metadata, including init containers.
  External labels alone are insufficient. Never guess or backfill identities.

### Historical ownership collector

Review `openop-monitoring/storage-exporter/ownership.yaml` for the actual site
before applying anything. It specifies a single-replica collector for
`oop-apps`, namespace-scoped list permissions on Deployments, ReplicaSets and
pods, and get permission on `kube-system` only. It also specifies a private
Service on 9102, a Prometheus-only ingress policy and a 30-second ServiceMonitor.
Build and load the matching new exporter image into the target Kind cluster;
replace the example `openop-storage-exporter:local-ownership` image reference
with the reviewed tag (or immutable registry digest). Do not replace the
existing storage DaemonSet merely to start this separate collector.

The manifest assumes the monitoring namespace and existing Prometheus release
`openop-monitoring`. Verify the live ServiceMonitor selector, Prometheus pod
labels, namespace, and workload namespace before rendering/applying the
site-specific copy. If the namespace differs, adapt RBAC and configuration
as a unit; do not broaden permissions across the cluster. Keep one collector
per monitored namespace and verify actual query labels with the SDK's strict
source expectations (`job` and `service` = `openop-ownership-exporter`,
`openop_ownership_source` = `kubernetes-api-v1`). Verify that
`openop_ownership_deployment_observed_seconds`,
`openop_ownership_replicaset_observed_seconds` and
`openop_ownership_pod_since_seconds` are scraped with the correct cluster UID.
Preserve the KSM owner and pod/container identity series. Verify scrape health,
collector permissions, freshness and stable continuity; wait for a complete
CPU measurement window before testing historical CPU. Do not backfill.

The evidence is trustworthy only if the platform controls the telemetry path.
Before enabling developer routes, enforce collector ingress, restrict
Prometheus access to authorized components, prevent tenant modification of
scrape configuration/labels and injection of trusted-source samples (including
remote write/admin paths if enabled). Check positive access by Prometheus and
SRM and negative access from tenant pods, including direct pod IPs. ClusterIP
alone is not isolation. Site testing must verify actual controller UID evidence
and a positive historical query for a bound deployment, as well as rejection
of a different generation and pre-collection periods. Do not open developer
routes if these controls fail.

### Offline comparison

Use a private working directory and the complete reviewed site values.
Merge only intended changes into a small `DELTA` file. Check the release
name and namespace. This render is for comparison only. Inspect the live
diff, including changes to unrelated subcharts, before selecting any change.

```bash
: "${SITE:?}" "${DELTA:?}" "${NS:?}" "${RELEASE:?}"
umask 077
RENDER=$(mktemp -d)
cp -R helm/oop-platform-chart "$RENDER/chart"
helm pull nats --version 1.2.10 --repo https://nats-io.github.io/k8s/helm/charts/ \
  --destination "$RENDER/chart/charts"
args=(-n "$NS" -f "$SITE" -f "$DELTA")
helm lint "$RENDER/chart" "${args[@]}"
helm template "$RELEASE" "$RENDER/chart" "${args[@]}" > "$RENDER/candidate.yaml"
```

## Mandatory SRM isolation gate

The internal SRM router has request tracking but no caller authentication.
OEG and FM have no existing authenticated service identity on these calls.
An internal request's provider fields are claims from the caller. Portal
authentication stops at OEG. Anyone reaching SRM could submit their own scope.
ClusterIP provides routing. Kind installations vary in policy enforcement.

1. Before exposing this build, remove every external path to SRM, including
   the example NodePort 32415, external IPs, load balancers, host ports,
   gateway/Ingress routes, forwards and proxies. Verify the former endpoints
   are unreachable from outside. Restrict API proxy, exec and port-forward
   permissions. Protect FM internal routes, NATS, databases and Prometheus.
2. Require an enforcing CNI and ingress isolation for **every** SRM pod.
   Inspect live labels and all additive policies. The chart allows the
   release's `oegcontroller` and `app=federation-manager` in the same
   namespace on SRM's TCP target port. This grants both clients the whole
   port. Keep tenants in separate namespaces. Restrict admission and RBAC
   so workloads cannot acquire trusted labels, use host networking, change
   policy or create pods in the platform namespace. Check for alternate
   Services, tunnels, sidecar or node paths. If isolation cannot be proved,
   block this rollout.
3. Establish TCP controls against the existing protected service before
   replacing SRM. Validate the candidate in isolation with public developer
   routes closed. Repeat the checks below after each rollout and on both
   operators. A NetworkPolicy object alone is insufficient evidence.

### Local and VM acceptance

```bash
(cd helm && ../service-resource-manager/.venv/bin/python -m pytest -q tests/test_epic3_boundary.py)
(cd federation-manager && bash docs/loop/test-local.sh ../helm/scripts/verify-local-srm-probe.py)
```

These check actual rendered selectors and exercise the probe against a
loopback SRM, including failure when a reachable port is expected to deny.
They do not test CNI enforcement. On a disposable local cluster with the
site CNI and then on each authorized VM, use the same commands below.
Select existing OEG, FM and ordinary tenant pods with Python 3 and name the
correct containers. Use an approved equivalent client in the same pod
network context if Python is unavailable. Do not use a privileged test pod.

```bash
: "${SRM_SERVICE:?}" "${OEG_POD:?}" "${FM_POD:?}" "${TENANT_NS:?}" "${TENANT_POD:?}"
: "${OEG_CONTAINER:?}" "${FM_CONTAINER:?}" "${TENANT_CONTAINER:?}"
"${k[@]}" get pods --show-labels -o wide
"${k[@]}" get svc "$SRM_SERVICE" -o yaml
"${k[@]}" get endpointslices -l "kubernetes.io/service-name=$SRM_SERVICE" -o yaml
probe_srm_access() {
  kubectl --context "$CTX" -n "$1" exec -i "$2" -c "$3" -- \
    python3 - "$4" "$5" "$6" < helm/scripts/check-srm-access.py
}
check_srm_target() {
  probe_srm_access "$NS" "$OEG_POD" "$OEG_CONTAINER" allow "$1" "$2"
  probe_srm_access "$NS" "$FM_POD" "$FM_CONTAINER" allow "$1" "$2"
  probe_srm_access "$TENANT_NS" "$TENANT_POD" "$TENANT_CONTAINER" deny "$1" "$2"
  probe_srm_access "$NS" "$OEG_POD" "$OEG_CONTAINER" allow "$1" "$2"
}
# Supply one numeric Service IP and its HTTP port, then repeat for each
# ready EndpointSlice address and its actual backend port.
check_srm_target "${TARGET_IP:?}" "${TARGET_PORT:?}"
```

Use all IP families, replicas, workload namespaces and node paths. Repeat
the negative probe from an unrelated platform pod where available. Require
HTTP 200 on `/healthz` and 400 for empty JSON on both internal application
POST routes from the trusted callers. From workloads **any TCP connection
fails the gate**, even an HTTP denial. Confirm a working ordinary network
control from each workload and correlate failed connects with CNI policy
drops. A timeout, refused socket, broken client or missing route alone
cannot establish isolation. Record context, source, destination and result.

## Controlled rollout and rollback

1. After backups, isolation and configuration checks, apply only reviewed
   per-site prerequisites through their current owners. Verify Prometheus
   and RBAC. Coordinate a single FM migration window if required, then
   verify FM health, agreements and existing operator/federation data.
2. Roll SRM under isolation with its matched SDK and configuration. Verify
   topology, binding on an authorized activation, all controls above and
   operator overview, zones, history and quotas. Keep developer routes
   closed until every SRM replica passes. Roll OEG next, then the frontend
   image only. Wait for readiness and verify digests at each step.
3. Test through the actual Portal with two `app-provider` accounts. Check
   `/api/oeg/platform/v1/developer/applications/{public-app-uuid}/resource-usage`
   and `/history` on that path, with and without `instance_id`. Use UTC
   `start`, `end` and `step_seconds`. Expect 404 for foreign applications
   and instances, 401 for missing/expired authentication and denied operator
   access for developer-only tokens. Compare totals, verified zeros, partial
   measurements and gaps. Require a positive developer history result for a
   bound workload with fresh trusted ownership evidence, and no unverified
   developer history or remote values. Arbitrary Helm packages are outside the container collector.
   Check login, logout, renewals and the existing frontend entry point.
4. On failure stop the rollout, block developer access and retain network
   isolation. Restore only recorded compatible images and configuration in
   reverse order. Never reopen paths to a version with unsafe attribution.
   Helm rollback cannot reverse Alembic. If old binaries cannot read the new
   schema, quiesce writers and follow the rehearsed database recovery and
   reconciliation plan before restart. Verify all controls again before
   proceeding to the next site.
