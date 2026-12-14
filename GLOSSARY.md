# Developer Application Management

This context lets application developers register their software and understand where its instances are running across operators.

## Language

**Application**:
A registered software profile, identified by its application ID and version, that describes an application available for deployment and groups its **Instances**.
_Avoid_: Workload (when referring to the registered software profile), inventory group

**Application registration**:
The act of adding an **Application** profile to the platform before deploying it.
_Avoid_: Workload deployment (registration does not run the application)

**Application Provider**:
The provider name recorded as metadata on an **Application**; it is distinct from the authenticated identity that owns the registration.
_Avoid_: Signed-in developer identity

**Deployment**:
A request to run an **Application** in one or more zones, represented by the resulting placement and its **Instances**.
_Avoid_: Application registration

**Instance**:
A running or starting copy of an **Application** in a zone.
_Avoid_: Service instance, workload (when referring to one running copy)

**Access endpoint**:
A network address through which a user can reach an **Instance**.
_Avoid_: Deployment URL (a **Deployment** can have multiple endpoints)

**Termination**:
The stopping of an active **Instance** or all **Instances** in a **Deployment**; the operation history remains available afterward.
_Avoid_: Deletion (when referring to stopping a workload)

**Application unregistration**:
The removal of an **Application** from the active catalog after it has no active **Deployments** or **Instances**, while retaining enough historical information to understand past operations.
_Avoid_: Application deletion (when historical records are retained)

**Notification delivery failure**:
A status notification the platform did not deliver to a developer's endpoint, including notifications that failed, were skipped, or had a gone endpoint. It is distinct from the deployment, scaling, or termination request whose status it reports.
_Avoid_: Operation failure (the delivery may fail even when the operation succeeds)

**Zone**:
A deployment location offered by an operator where an **Application** can run.
_Avoid_: Cluster (when referring to the developer-selectable deployment location)
