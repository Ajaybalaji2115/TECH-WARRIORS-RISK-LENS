import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  Users,
} from 'lucide-react';
import {
  createAccessGrant,
  fetchGovernanceOverview,
  revokeAccessGrant,
  updatePatientAssociation,
} from '../api/risklensApi';

export default function MedicalRecordGovernance({ activeActor }) {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const [grantForm, setGrantForm] = useState({
    patientCode: '',
    userId: '',
    accessScope: 'GOVERNANCE_APPROVED',
    grantReason: '',
  });

  const [assocForm, setAssocForm] = useState({
    patientCode: '',
    patientName: '',
    doctorId: '',
    nurseId: '',
    careManagerId: '',
    nextAction: '',
  });

  async function loadGovernance() {
    setLoading(true);
    setErr('');
    try {
      const data = await fetchGovernanceOverview();
      setOverview(data);
      if (!grantForm.patientCode && data.allPatients?.length > 0) {
        setGrantForm((p) => ({ ...p, patientCode: data.allPatients[0].patientCode }));
      }
      if (!assocForm.patientCode && data.allPatients?.length > 0) {
        const first = data.allPatients[0];
        setAssocForm((p) => ({
          ...p,
          patientCode: first.patientCode,
          patientName: first.patientName,
        }));
      }
    } catch (e) {
      setErr(e.message || 'Unable to load Medical Record Governance.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadGovernance();
  }, [activeActor?.role]);

  async function handleGrantSubmit(e) {
    e.preventDefault();
    if (!grantForm.patientCode || !grantForm.userId) return;
    const chosenUser = (overview?.users || []).find(
      (u) => String(u.id) === String(grantForm.userId)
    );
    if (!chosenUser) return;
    setErr('');
    setMsg('');
    try {
      await createAccessGrant({
        patientCode: grantForm.patientCode,
        userId: chosenUser.id,
        userName: chosenUser.fullName,
        userRole: chosenUser.role,
        accessScope: grantForm.accessScope,
        grantReason: grantForm.grantReason,
      });
      setGrantForm((p) => ({ ...p, grantReason: '' }));
      setMsg(`Issued ${grantForm.accessScope} grant for ${chosenUser.fullName} on ${grantForm.patientCode}.`);
      await loadGovernance();
    } catch (e2) {
      setErr(e2.message || 'Failed to issue grant.');
    }
  }

  async function handleRevoke(grantId) {
    setErr('');
    setMsg('');
    try {
      await revokeAccessGrant(grantId);
      setMsg(`Revoked medical record access grant #${grantId}.`);
      await loadGovernance();
    } catch (e2) {
      setErr(e2.message || 'Failed to revoke grant.');
    }
  }

  async function handleAssocSubmit(e) {
    e.preventDefault();
    if (!assocForm.patientCode || !assocForm.patientName) return;
    setErr('');
    setMsg('');
    try {
      await updatePatientAssociation({
        patientCode: assocForm.patientCode,
        patientName: assocForm.patientName,
        doctorId: assocForm.doctorId ? Number(assocForm.doctorId) : null,
        nurseId: assocForm.nurseId ? Number(assocForm.nurseId) : null,
        careManagerId: assocForm.careManagerId ? Number(assocForm.careManagerId) : null,
        nextAction: assocForm.nextAction,
      });
      setMsg(`Updated patient-clinician association for ${assocForm.patientCode}.`);
      await loadGovernance();
    } catch (e2) {
      setErr(e2.message || 'Failed to update association.');
    }
  }

  if (loading && !overview) {
    return (
      <section className="card">
        <div className="trend-empty-inline">Loading Patient Management &amp; Medical Record Governance...</div>
      </section>
    );
  }

  if (err && !overview) {
    return (
      <section className="card">
        <div className="alert-banner">{err}</div>
      </section>
    );
  }

  const stats = overview?.stats || {};
  const users = overview?.users || [];
  const doctors = users.filter((u) => u.role === 'DOCTOR');
  const nurses = users.filter((u) => u.role === 'NURSE');
  const careManagers = users.filter((u) => u.role === 'CARE_MANAGER');

  return (
    <div className="lmh-shell">
      <section className="card mon-header-bar">
        <div className="whatif-brand">
          <div className="whatif-icon">
            <ShieldCheck size={22} />
          </div>
          <div>
            <h2>Patient Management → Medical Record Governance</h2>
            <p>
              Manage record access grants, clinician-patient associations, and immutable medical audit trails. Admin does <strong>not</strong> receive automatic clinical record access without an explicit authorized grant.
            </p>
          </div>
        </div>
        <button type="button" className="preset-btn" onClick={loadGovernance} disabled={loading}>
          <RefreshCw size={14} style={{ marginRight: '0.35rem', verticalAlign: 'text-bottom' }} />
          Refresh Governance
        </button>
      </section>

      {err && <div className="alert-banner">{err}</div>}
      {msg && (
        <div className="trend-alert-strip info" style={{ marginBottom: 0 }}>
          <CheckCircle2 size={16} />
          <span>{msg}</span>
        </div>
      )}

      <div className="lmh-kpi-row">
        <div className="lmh-kpi">
          <span>Verified Diagnoses</span>
          <strong>{stats.totalConditionRecords ?? 0}</strong>
          <small>Protected from deletion</small>
        </div>
        <div className="lmh-kpi">
          <span>Chronological Events</span>
          <strong>{stats.totalTimelineEvents ?? 0}</strong>
          <small>Multi-year events</small>
        </div>
        <div className="lmh-kpi">
          <span>Active Access Grants</span>
          <strong>{stats.activeAccessGrants ?? 0}</strong>
          <small>Explicit authorizations</small>
        </div>
        <div className="lmh-kpi">
          <span>Audit Trail Entries</span>
          <strong>{stats.auditLogCount ?? 0}</strong>
          <small>Immutable record log</small>
        </div>
        <div className="lmh-kpi">
          <span>Admin Clinical Access</span>
          <strong>RESTRICTED</strong>
          <small>Requires explicit grant</small>
        </div>
      </div>

      {/* Patient-Record Associations + Explicit Access Grants */}
      <div className="p360-two-col">
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Users size={18} color="#0f766e" />
              Patient-Record Associations ({overview?.allPatients?.length ?? 0})
            </h3>
          </div>
          <div className="table-wrap" style={{ marginBottom: '1rem' }}>
            <table className="history-table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Assigned Doctor</th>
                  <th>Conditions</th>
                </tr>
              </thead>
              <tbody>
                {(overview?.allPatients || []).map((p) => (
                  <tr
                    key={p.patientCode}
                    onClick={() => {
                      setAssocForm((f) => ({
                        ...f,
                        patientCode: p.patientCode,
                        patientName: p.patientName,
                      }));
                      setGrantForm((f) => ({ ...f, patientCode: p.patientCode }));
                    }}
                  >
                    <td>
                      <strong>{p.patientName}</strong>
                      <div style={{ fontSize: '0.73rem', color: '#64748b' }}>{p.patientCode}</div>
                    </td>
                    <td>{p.assignedDoctor || <span className="field-tag">Unassigned</span>}</td>
                    <td>
                      {p.activeConditions} active / {p.totalConditions} total
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleAssocSubmit} className="p360-form">
            <div className="section-heading">Update Clinician-Patient Record Association</div>
            <div className="lmh-form-grid">
              <label>
                Patient ID
                <input
                  required
                  value={assocForm.patientCode}
                  onChange={(e) => setAssocForm((p) => ({ ...p, patientCode: e.target.value }))}
                />
              </label>
              <label>
                Patient Name
                <input
                  required
                  value={assocForm.patientName}
                  onChange={(e) => setAssocForm((p) => ({ ...p, patientName: e.target.value }))}
                />
              </label>
              <label>
                Doctor
                <select
                  value={assocForm.doctorId}
                  onChange={(e) => setAssocForm((p) => ({ ...p, doctorId: e.target.value }))}
                >
                  <option value="">Select Doctor</option>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>{d.fullName}</option>
                  ))}
                </select>
              </label>
              <label>
                Care Directive
                <input
                  placeholder="Optional transition note"
                  value={assocForm.nextAction}
                  onChange={(e) => setAssocForm((p) => ({ ...p, nextAction: e.target.value }))}
                />
              </label>
            </div>
            <button type="submit" className="submit-btn">Save Record Association</button>
          </form>
        </section>

        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <KeyRound size={18} color="#0f766e" />
              Explicit Medical Record Access Grants
            </h3>
          </div>
          <form onSubmit={handleGrantSubmit} className="p360-form" style={{ marginBottom: '1rem' }}>
            <div className="lmh-form-grid">
              <label>
                Patient ID
                <select
                  required
                  value={grantForm.patientCode}
                  onChange={(e) => setGrantForm((p) => ({ ...p, patientCode: e.target.value }))}
                >
                  {(overview?.allPatients || []).map((p) => (
                    <option key={p.patientCode} value={p.patientCode}>
                      {p.patientName} ({p.patientCode})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Staff / User Account
                <select
                  required
                  value={grantForm.userId}
                  onChange={(e) => setGrantForm((p) => ({ ...p, userId: e.target.value }))}
                >
                  <option value="">Select User</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.role})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Access Scope
                <select
                  value={grantForm.accessScope}
                  onChange={(e) => setGrantForm((p) => ({ ...p, accessScope: e.target.value }))}
                >
                  <option value="GOVERNANCE_APPROVED">GOVERNANCE APPROVED (Read Clinical)</option>
                  <option value="NURSING_ASSIGNED">NURSING ASSIGNED</option>
                  <option value="CARE_COORDINATION">CARE COORDINATION</option>
                  <option value="FULL_CLINICAL">FULL CLINICAL (Explicit Break-Glass)</option>
                </select>
              </label>
              <label>
                Authorization Reason
                <input
                  required
                  placeholder="e.g. Cross-coverage consultation / Audit"
                  value={grantForm.grantReason}
                  onChange={(e) => setGrantForm((p) => ({ ...p, grantReason: e.target.value }))}
                />
              </label>
            </div>
            <button type="submit" className="submit-btn">Issue Explicit Access Grant</button>
          </form>

          <div className="section-heading">Active &amp; Historical Grants ({overview?.accessGrants?.length ?? 0})</div>
          <div className="lmh-cond-list">
            {(overview?.accessGrants || []).map((g) => (
              <div key={g.id} className="lmh-cond-card">
                <div className="lmh-cond-top">
                  <div>
                    <strong>{g.userName}</strong> ({g.userRole}) → <span>{g.patientCode}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                    <span className={`risk-badge ${g.active ? 'LOW' : 'MODERATE'}`}>
                      {g.active ? 'ACTIVE' : 'REVOKED'}
                    </span>
                    {g.active && (
                      <button type="button" className="preset-btn" onClick={() => handleRevoke(g.id)}>
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
                <small>Scope: {g.accessScope} • Reason: {g.grantReason}</small>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Immutable Audit Trail */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Lock size={18} color="#0f766e" />
            Immutable Medical History Audit Trail ({overview?.auditLogs?.length ?? 0})
          </h3>
          <span className="field-tag">APPEND-ONLY • TAMPER-EVIDENT</span>
        </div>
        <div className="table-wrap">
          <table className="history-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Role</th>
                <th>Patient</th>
                <th>Action</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {(overview?.auditLogs || []).slice(0, 40).map((log) => (
                <tr key={log.id}>
                  <td>{new Date(log.occurredAt).toLocaleString()}</td>
                  <td><strong>{log.actorName}</strong></td>
                  <td><span className="field-tag">{log.actorRole}</span></td>
                  <td>{log.patientCode}</td>
                  <td>
                    <span className={`risk-badge ${log.actionType === 'ACCESS_DENIED' ? 'HIGH' : log.actionType.includes('DIAGNOSIS') ? 'MODERATE' : 'LOW'}`}>
                      {log.actionType}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.8rem' }}>{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
