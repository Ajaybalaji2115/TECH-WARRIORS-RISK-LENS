import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Info,
  Lock,
  Mail,
  Send,
  Shield,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import {
  assignCareTeam,
  evaluateAlertsWithThresholds,
  fetchCareTeamOverview,
  fetchRbacMatrix,
  getStoredRbacActor,
  markAllNotificationsRead,
  markNotificationRead,
  setStoredRbacActor,
  updateAlertStatus,
  updateCareUserRole,
} from '../api/risklensApi';

export default function AlertsCareTeamsPanel({
  activeActor: propActor,
  onSwitchActor,
  onOpenPatientProfile,
  onOverviewChanged,
}) {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Multi-select patient codes for care team assignment
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [focusedCode, setFocusedCode] = useState('');

  // Care team assignment form
  const [doctorId, setDoctorId] = useState('');
  const [includeNurse, setIncludeNurse] = useState(true);
  const [nurseId, setNurseId] = useState('');
  const [includeManager, setIncludeManager] = useState(false);
  const [careManagerId, setCareManagerId] = useState('');
  const [nextAction, setNextAction] = useState('Clinician review & follow-up check');
  const [nextActionDate, setNextActionDate] = useState('');
  const [createCarePlan, setCreateCarePlan] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Thresholds & Notification Centre & RBAC
  const [showThresholds, setShowThresholds] = useState(false);
  const [thresholds, setThresholds] = useState({
    highRiskThreshold: 65,
    escalationDeltaThreshold: 12,
    missedFollowupDays: 90,
  });
  const [rightBottomTab, setRightBottomTab] = useState('timeline');
  const [localActor, setLocalActor] = useState(() => getStoredRbacActor());
  const activeActor = propActor || localActor;
  const [rbacInfo, setRbacInfo] = useState(null);

  async function loadOverview() {
    setLoading(true);
    setErr('');
    try {
      const [data, rbac] = await Promise.all([
        fetchCareTeamOverview(),
        fetchRbacMatrix().catch(() => null),
      ]);
      setOverview(data);
      if (rbac) setRbacInfo(rbac);
      onOverviewChanged?.(data);
      if (data.thresholds) {
        setThresholds({
          highRiskThreshold: data.thresholds.highRiskThreshold ?? 65,
          escalationDeltaThreshold: data.thresholds.escalationDeltaThreshold ?? 12,
          missedFollowupDays: data.thresholds.missedFollowupDays ?? 90,
        });
      }
      const docs = data.staff?.doctors || [];
      const nurses = data.staff?.nurses || [];
      const mgrs = data.staff?.careManagers || [];
      if (!doctorId && docs.length > 0) setDoctorId(String(docs[0].id));
      if (!nurseId && nurses.length > 0) setNurseId(String(nurses[0].id));
      if (!careManagerId && mgrs.length > 0) setCareManagerId(String(mgrs[0].id));

      const openAlerts = (data.alerts || []).filter((a) => a.status !== 'RESOLVED');
      if (selectedCodes.length === 0 && openAlerts.length > 0) {
        setSelectedCodes([openAlerts[0].patientCode]);
        setFocusedCode(openAlerts[0].patientCode);
      } else if (!focusedCode && openAlerts.length > 0) {
        setFocusedCode(openAlerts[0].patientCode);
      }
    } catch (e) {
      setErr(e.message || 'Unable to load Alerts & Care Teams.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, [activeActor.role, activeActor.fullName]);

  function togglePatientSelection(code) {
    setFocusedCode(code);
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  async function handleAssignAndNotify(e) {
    e.preventDefault();
    if (selectedCodes.length === 0 || !doctorId) return;
    setSubmitting(true);
    setErr('');
    setSuccessMsg('');
    try {
      const updated = await assignCareTeam({
        patientCodes: selectedCodes,
        doctorId: Number(doctorId),
        nurseId: includeNurse && nurseId ? Number(nurseId) : null,
        careManagerId: includeManager && careManagerId ? Number(careManagerId) : null,
        nextAction,
        nextActionDate: nextActionDate || null,
        createCarePlan,
        assignedBy: `${activeActor.fullName} (${activeActor.role})`,
      });
      setOverview(updated);
      onOverviewChanged?.(updated);
      setSuccessMsg(
        `Assigned care team & dispatched in-app/email notifications for ${selectedCodes.length} patient(s).`
      );
    } catch (e2) {
      setErr(e2.message || 'Failed to assign care team.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAlertStatus(alertId, status) {
    setErr('');
    setSuccessMsg('');
    try {
      await updateAlertStatus(alertId, {
        status,
        actorName: `${activeActor.fullName} (${activeActor.role})`,
      });
      await loadOverview();
      setSuccessMsg(`Alert #${alertId} marked as ${status}.`);
    } catch (e2) {
      setErr(e2.message || `Unable to mark alert as ${status}.`);
    }
  }

  async function handleSwitchActor(userJsonOrId) {
    const users = rbacInfo?.users || [];
    const found = users.find((u) => String(u.id) === String(userJsonOrId));
    if (!found) return;
    const nextActor = { id: found.id, fullName: found.fullName, role: found.role, specialty: found.specialty || '' };
    if (onSwitchActor) {
      await onSwitchActor(found);
    } else {
      setLocalActor(nextActor);
      setStoredRbacActor(nextActor);
      await loadOverview();
    }
    setShowThresholds(false);
    setErr('');
    setSuccessMsg(`Switched active RBAC identity to ${found.fullName} (${found.role}).`);
  }

  async function handleChangeUserRole(userId, newRole) {
    setErr('');
    setSuccessMsg('');
    try {
      const updatedRbac = await updateCareUserRole(userId, newRole);
      setRbacInfo(updatedRbac);
      await loadOverview();
      setSuccessMsg(`Updated user RBAC role to ${newRole}.`);
    } catch (e2) {
      setErr(e2.message || 'Failed to update RBAC role.');
    }
  }

  async function handleApplyThresholds(e) {
    e.preventDefault();
    try {
      const updated = await evaluateAlertsWithThresholds({
        highRiskThreshold: Number(thresholds.highRiskThreshold),
        escalationDeltaThreshold: Number(thresholds.escalationDeltaThreshold),
        missedFollowupDays: Number(thresholds.missedFollowupDays),
      });
      setOverview(updated);
      onOverviewChanged?.(updated);
      setShowThresholds(false);
      setSuccessMsg('Updated alert thresholds and re-evaluated all patients.');
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function handleMarkRead(id) {
    try {
      await markNotificationRead(id);
      await loadOverview();
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function handleMarkAllRead() {
    try {
      await markAllNotificationsRead();
      await loadOverview();
    } catch (e2) {
      setErr(e2.message);
    }
  }

  if (loading && !overview) {
    return (
      <section className="card">
        <div className="trend-empty-inline">Evaluating Early Warning Alerts & Care Teams...</div>
      </section>
    );
  }

  const kpis = overview?.kpis || {};
  const alerts = overview?.alerts || [];
  const staff = overview?.staff || {};
  const assignments = overview?.assignments || [];
  const notifications = overview?.notifications || [];
  const history = overview?.history || [];

  const focusedTimeline = focusedCode
    ? history.filter((h) => h.patientCode === focusedCode)
    : history;

  const perms = rbacInfo?.activePermissions || {
    VIEW_OVERVIEW: true,
    ALERT_ACKNOWLEDGE: true,
    ALERT_RESOLVE: activeActor.role === 'ADMIN' || activeActor.role === 'DOCTOR',
    CARE_TEAM_ASSIGN: activeActor.role === 'ADMIN' || activeActor.role === 'CARE_MANAGER',
    ALERT_THRESHOLDS: activeActor.role === 'ADMIN',
    NOTIFICATION_READ: true,
    ROLE_MANAGE: activeActor.role === 'ADMIN',
  };
  const directoryUsers = rbacInfo?.users || [];
  const roleMatrix = rbacInfo?.roleMatrix || [];
  const permissionCatalog = rbacInfo?.permissionCatalog || [];

  return (
    <div className="act-shell">
      {/* Header */}
      <div className="card act-header-card">
        <div className="whatif-brand">
          <div className="whatif-icon">
            <Users size={22} />
          </div>
          <div>
            <h2>Alerts &amp; Care Team Assignment</h2>
            <p>
              Role-Based Access Control (RBAC) for early warning alerts, care team
              assignment, notifications, and audit governance.
            </p>
          </div>
        </div>

        <div className="act-header-actions">
          <button
            type="button"
            className="preset-btn"
            disabled={!perms.ALERT_THRESHOLDS}
            title={
              perms.ALERT_THRESHOLDS
                ? 'Configure early warning thresholds'
                : 'Restricted: requires ADMIN role'
            }
            onClick={() => setShowThresholds((v) => !v)}
          >
            {perms.ALERT_THRESHOLDS ? (
              <SlidersHorizontal size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />
            ) : (
              <Lock size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />
            )}
            Thresholds
          </button>
          <button
            type="button"
            className="preset-btn"
            onClick={() => setRightBottomTab('rbac')}
          >
            <Shield size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />
            RBAC Matrix
          </button>
          <button
            type="button"
            className="preset-btn"
            onClick={() => setRightBottomTab('notifications')}
          >
            <Bell size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />
            Notifications ({kpis.unreadNotificationsCount || 0})
          </button>
        </div>
      </div>

      {/* RBAC Active Session & Permission Strip */}
      <div className="card rbac-strip">
        <div className="rbac-strip-left">
          <span className="rbac-shield-icon">
            <Shield size={17} color="#0f766e" />
          </span>
          <div>
            <div className="rbac-actor-line">
              <strong>Active RBAC Session:</strong>{' '}
              <span>{activeActor.fullName}</span>
              <span className={`rbac-role-badge role-${activeActor.role}`}>
                {activeActor.role}
              </span>
            </div>
            <div className="rbac-perm-pills">
              <span className={`rbac-perm-pill ${perms.ALERT_ACKNOWLEDGE ? 'allow' : 'deny'}`}>
                {perms.ALERT_ACKNOWLEDGE ? <Check size={12} /> : <Lock size={12} />} Ack Alerts
              </span>
              <span className={`rbac-perm-pill ${perms.ALERT_RESOLVE ? 'allow' : 'deny'}`}>
                {perms.ALERT_RESOLVE ? <Check size={12} /> : <Lock size={12} />} Resolve Alerts
              </span>
              <span className={`rbac-perm-pill ${perms.CARE_TEAM_ASSIGN ? 'allow' : 'deny'}`}>
                {perms.CARE_TEAM_ASSIGN ? <Check size={12} /> : <Lock size={12} />} Assign Teams
              </span>
              <span className={`rbac-perm-pill ${perms.ALERT_THRESHOLDS ? 'allow' : 'deny'}`}>
                {perms.ALERT_THRESHOLDS ? <Check size={12} /> : <Lock size={12} />} Thresholds
              </span>
              <span className={`rbac-perm-pill ${perms.ROLE_MANAGE ? 'allow' : 'deny'}`}>
                {perms.ROLE_MANAGE ? <Check size={12} /> : <Lock size={12} />} Manage Roles
              </span>
            </div>
          </div>
        </div>

        <div className="rbac-switcher">
          <label htmlFor="rbac-role-select">Test Role As:</label>
          <select
            id="rbac-role-select"
            value={
              directoryUsers.find(
                (u) => u.fullName === activeActor.fullName && u.role === activeActor.role
              )?.id || ''
            }
            onChange={(e) => handleSwitchActor(e.target.value)}
          >
            {directoryUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName} — {u.role}
              </option>
            ))}
          </select>
        </div>
      </div>

      {showThresholds && (
        <form className="card act-thresholds-bar" onSubmit={handleApplyThresholds}>
          <div className="field">
            <label>High-Risk Score Threshold</label>
            <input
              type="number"
              min="10"
              max="99"
              step="1"
              value={thresholds.highRiskThreshold}
              onChange={(e) =>
                setThresholds((p) => ({ ...p, highRiskThreshold: e.target.value }))
              }
            />
          </div>
          <div className="field">
            <label>Risk Escalation Delta (pts)</label>
            <input
              type="number"
              min="5"
              max="80"
              step="1"
              value={thresholds.escalationDeltaThreshold}
              onChange={(e) =>
                setThresholds((p) => ({ ...p, escalationDeltaThreshold: e.target.value }))
              }
            />
          </div>
          <div className="field">
            <label>Missed Follow-up (days)</label>
            <input
              type="number"
              min="7"
              max="730"
              step="1"
              value={thresholds.missedFollowupDays}
              onChange={(e) =>
                setThresholds((p) => ({ ...p, missedFollowupDays: e.target.value }))
              }
            />
          </div>
          <button type="submit" className="new-assess-btn" style={{ alignSelf: 'end' }}>
            Apply &amp; Re-evaluate
          </button>
        </form>
      )}

      {err && <div className="alert-banner">{err}</div>}
      {successMsg && (
        <div className="trend-alert-strip info">
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 4 KPI Cards */}
      <section className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">High-Risk Alerts</div>
            <div className="kpi-value">{kpis.highRiskAlertsCount ?? 0}</div>
            <div className="kpi-sub">{kpis.activeAlertsCount ?? 0} Total Active</div>
          </div>
          <div className="kpi-icon" style={{ color: '#dc2626', background: '#fef2f2' }}>
            <AlertTriangle size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Assigned Patients</div>
            <div className="kpi-value">{kpis.assignedPatientsCount ?? 0}</div>
            <div className="kpi-sub">Care team linked</div>
          </div>
          <div className="kpi-icon">
            <Users size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Active Care Plans</div>
            <div className="kpi-value">{kpis.activeCarePlansCount ?? 0}</div>
            <div className="kpi-sub">Open clinical notes</div>
          </div>
          <div className="kpi-icon">
            <ClipboardCheck size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Follow-ups Due</div>
            <div className="kpi-value">{kpis.followUpsDueCount ?? 0}</div>
            <div className="kpi-sub">Scheduled tasks</div>
          </div>
          <div className="kpi-icon" style={{ color: '#4f46e5', background: '#eef2ff' }}>
            <Calendar size={20} />
          </div>
        </div>
      </section>

      {/* Middle 2-Column: Active Alerts + Assign Care Team */}
      <div className="act-mid-grid">
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Bell size={18} color="#dc2626" />
              Active Alerts
            </h3>
            <span className="field-tag">{alerts.length} ALERTS</span>
          </div>

          {alerts.length === 0 ? (
            <div className="trend-empty-inline">
              No early warning alerts triggered at current thresholds (High Risk ≥{' '}
              {thresholds.highRiskThreshold}, Escalation ≥ +{thresholds.escalationDeltaThreshold} pts,
              Gap ≥ {thresholds.missedFollowupDays}d).
            </div>
          ) : (
            <div className="table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th></th>
                    <th>Patient</th>
                    <th>Score</th>
                    <th>Alert Reason</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.map((a) => {
                    const isChecked = selectedCodes.includes(a.patientCode);
                    const badgeCls =
                      a.severity === 'HIGH'
                        ? 'HIGH'
                        : a.severity === 'MODERATE'
                        ? 'MODERATE'
                        : 'LOW';
                    return (
                      <tr
                        key={a.id}
                        className={focusedCode === a.patientCode ? 'selected-row' : ''}
                        onClick={() => setFocusedCode(a.patientCode)}
                      >
                        <td onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => togglePatientSelection(a.patientCode)}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="act-patient-link"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenPatientProfile?.(a.patientCode);
                            }}
                          >
                            {a.patientName}
                          </button>
                          <div className="field-tag">{a.patientCode}</div>
                        </td>
                        <td>
                          <span className={`risk-badge ${badgeCls}`}>
                            {Number(a.riskScore).toFixed(1)}
                          </span>
                        </td>
                        <td style={{ maxWidth: '210px', fontSize: '0.8rem' }}>{a.reason}</td>
                        <td>
                          <span className={`risk-badge ${badgeCls}`}>{a.severity}</span>
                        </td>
                        <td>
                          <span className="act-status-pill">{a.status}</span>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'flex', gap: '0.3rem' }}>
                            {(a.status === 'NEW' || a.status === 'ASSIGNED') && (
                              <button
                                type="button"
                                className="preset-btn"
                                disabled={!perms.ALERT_ACKNOWLEDGE}
                                title={
                                  perms.ALERT_ACKNOWLEDGE
                                    ? 'Acknowledge alert'
                                    : 'Restricted: requires ALERT_ACKNOWLEDGE permission'
                                }
                                onClick={() => handleAlertStatus(a.id, 'ACKNOWLEDGED')}
                              >
                                Ack
                              </button>
                            )}
                            {a.status !== 'RESOLVED' && (
                              <button
                                type="button"
                                className="preset-btn"
                                disabled={!perms.ALERT_RESOLVE}
                                title={
                                  perms.ALERT_RESOLVE
                                    ? 'Resolve alert'
                                    : 'Restricted: requires DOCTOR or ADMIN role'
                                }
                                onClick={() => handleAlertStatus(a.id, 'RESOLVED')}
                              >
                                {!perms.ALERT_RESOLVE && (
                                  <Lock size={11} style={{ marginRight: '0.2rem', verticalAlign: 'middle' }} />
                                )}
                                Resolve
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Assign Care Team Card */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Users size={18} color="#0f766e" />
              Assign Care Team
            </h3>
            <span className="rec-review-count">
              Selected Patients: {selectedCodes.length}
            </span>
          </div>

          <form onSubmit={handleAssignAndNotify} className="act-assign-form">
            {!perms.CARE_TEAM_ASSIGN && (
              <div className="rbac-lock-banner">
                <Lock size={15} />
                <span>
                  Read-only for <strong>{activeActor.role}</strong>: Care team assignment requires{' '}
                  <strong>ADMIN</strong> or <strong>CARE_MANAGER</strong> role.
                </span>
              </div>
            )}
            <div className="field">
              <label>Assign Doctor *</label>
              <select
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                required
              >
                {(staff.doctors || []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName} ({d.specialty})
                  </option>
                ))}
              </select>
            </div>

            <div className="act-optional-row">
              <label className="act-check-label">
                <input
                  type="checkbox"
                  checked={includeNurse}
                  onChange={(e) => setIncludeNurse(e.target.checked)}
                />
                <span>Nurse (Monitoring)</span>
              </label>
              <select
                disabled={!includeNurse}
                value={nurseId}
                onChange={(e) => setNurseId(e.target.value)}
              >
                {(staff.nurses || []).map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.fullName} ({n.specialty})
                  </option>
                ))}
              </select>
            </div>

            <div className="act-optional-row">
              <label className="act-check-label">
                <input
                  type="checkbox"
                  checked={includeManager}
                  onChange={(e) => setIncludeManager(e.target.checked)}
                />
                <span>Care Manager (Follow-up)</span>
              </label>
              <select
                disabled={!includeManager}
                value={careManagerId}
                onChange={(e) => setCareManagerId(e.target.value)}
              >
                {(staff.careManagers || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.specialty})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-grid">
              <div className="field">
                <label>Next Action</label>
                <input
                  value={nextAction}
                  onChange={(e) => setNextAction(e.target.value)}
                  placeholder="Clinician review & follow-up"
                />
              </div>
              <div className="field">
                <label>Target Date</label>
                <input
                  type="date"
                  value={nextActionDate}
                  onChange={(e) => setNextActionDate(e.target.value)}
                />
              </div>
            </div>

            <label className="act-check-label" style={{ marginTop: '0.15rem' }}>
              <input
                type="checkbox"
                checked={createCarePlan}
                onChange={(e) => setCreateCarePlan(e.target.checked)}
              />
              <span>Create follow-up care plan task automatically</span>
            </label>

            <div className="act-will-box">
              <strong>Assignment Will:</strong>
              <ul>
                <li><Check size={13} /> Notify assigned team members (In-app &amp; Email)</li>
                <li><Check size={13} /> Update alert status to Assigned</li>
                <li><Check size={13} /> Schedule care plan &amp; follow-up reminders</li>
              </ul>
            </div>

            <button
              type="submit"
              className="submit-btn"
              style={{ marginTop: '0.25rem' }}
              disabled={submitting || selectedCodes.length === 0 || !perms.CARE_TEAM_ASSIGN}
              title={
                perms.CARE_TEAM_ASSIGN
                  ? 'Assign selected team and send notifications'
                  : 'Restricted: requires ADMIN or CARE_MANAGER role'
              }
            >
              {perms.CARE_TEAM_ASSIGN ? <Send size={16} /> : <Lock size={16} />}
              {submitting
                ? 'Assigning & Notifying...'
                : perms.CARE_TEAM_ASSIGN
                ? 'Assign & Notify'
                : 'Assign Restricted (RBAC)'}
            </button>

            <div className="whatif-disclaimer" style={{ marginTop: '0.2rem' }}>
              <Info size={15} />
              <span>
                Assigning a care team prioritizes clinician review; it does not
                automatically approve or trigger a medical intervention.
              </span>
            </div>
          </form>
        </section>
      </div>

      {/* Bottom 2-Column: Assigned Patients + Timeline / Audit / Notifications */}
      <div className="act-bot-grid">
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Users size={18} color="#0f766e" />
              Assigned Patients (Care Team View)
            </h3>
            <span className="field-tag">{assignments.length} ASSIGNED</span>
          </div>

          {assignments.length === 0 ? (
            <div className="trend-empty-inline">
              Select one or more patients above and click <strong>Assign &amp; Notify</strong>{' '}
              to assign a Doctor, Nurse, and Care Manager.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Assigned Team</th>
                    <th>Next Action</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((as) => (
                    <tr
                      key={as.id}
                      onClick={() => setFocusedCode(as.patientCode)}
                    >
                      <td>
                        <button
                          type="button"
                          className="act-patient-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenPatientProfile?.(as.patientCode);
                          }}
                        >
                          {as.patientName}
                        </button>
                        <div className="field-tag">{as.patientCode}</div>
                      </td>
                      <td>
                        <div className="act-team-badges">
                          {as.doctorName && <span><strong>Dr</strong> {as.doctorName}</span>}
                          {as.nurseName && <span><strong>N</strong> {as.nurseName}</span>}
                          {as.careManagerName && <span><strong>CM</strong> {as.careManagerName}</span>}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>{as.nextAction}</div>
                        <div className="field-tag">{as.nextActionDate}</div>
                      </td>
                      <td>
                        <span className="risk-badge LOW">{as.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Timeline / Audit / Notification Centre */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Clock size={18} color="#0f766e" />
              {rightBottomTab === 'timeline'
                ? `Care Plan & Alerts Timeline${focusedCode ? ` — ${focusedCode}` : ''}`
                : rightBottomTab === 'audit'
                ? 'Assignment History (Audit Trail)'
                : rightBottomTab === 'rbac'
                ? 'RBAC Permissions & Staff Roles'
                : 'Notification Centre'}
            </h3>

            <div className="preset-row">
              <button
                type="button"
                className={`preset-btn ${rightBottomTab === 'timeline' ? 'act-tab-on' : ''}`}
                onClick={() => setRightBottomTab('timeline')}
              >
                Timeline
              </button>
              <button
                type="button"
                className={`preset-btn ${rightBottomTab === 'audit' ? 'act-tab-on' : ''}`}
                onClick={() => setRightBottomTab('audit')}
              >
                Audit ({history.length})
              </button>
              <button
                type="button"
                className={`preset-btn ${rightBottomTab === 'notifications' ? 'act-tab-on' : ''}`}
                onClick={() => setRightBottomTab('notifications')}
              >
                Notifications ({kpis.unreadNotificationsCount || 0})
              </button>
              <button
                type="button"
                className={`preset-btn ${rightBottomTab === 'rbac' ? 'act-tab-on' : ''}`}
                onClick={() => setRightBottomTab('rbac')}
              >
                RBAC ({directoryUsers.length})
              </button>
            </div>
          </div>

          {rightBottomTab === 'timeline' && (
            focusedTimeline.length === 0 ? (
              <div className="trend-empty-inline">
                No alert or assignment timeline events for this patient yet.
              </div>
            ) : (
              <div className="p360-timeline">
                {focusedTimeline.slice(0, 8).map((ev) => (
                  <div key={ev.id} className="p360-timeline-item">
                    <span className="p360-timeline-dot" />
                    <div className="p360-timeline-date">
                      {new Date(ev.createdAt).toLocaleString()} • {ev.actorName}
                    </div>
                    <strong>{ev.actionType.replaceAll('_', ' ')}</strong>
                    <div className="p360-timeline-desc">{ev.summary}</div>
                  </div>
                ))}
              </div>
            )
          )}

          {rightBottomTab === 'audit' && (
            history.length === 0 ? (
              <div className="trend-empty-inline">No assignment audit entries yet.</div>
            ) : (
              <div className="p360-notes-list">
                {history.slice(0, 10).map((h) => (
                  <div key={h.id} className="p360-note-item">
                    <div>
                      <strong>{h.patientName} ({h.patientCode})</strong> —{' '}
                      <span className="field-tag">{h.actionType}</span>
                      <p>{h.summary}</p>
                      <span className="field-tag">
                        By {h.actorName} • {new Date(h.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {rightBottomTab === 'notifications' && (
            <div>
              {notifications.length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.65rem' }}>
                  <button type="button" className="preset-btn" onClick={handleMarkAllRead}>
                    Mark all read
                  </button>
                </div>
              )}
              {notifications.length === 0 ? (
                <div className="trend-empty-inline">
                  No notifications sent yet. Assign a care team to dispatch in-app and
                  email alerts.
                </div>
              ) : (
                <div className="p360-notes-list">
                  {notifications.slice(0, 12).map((n) => (
                    <div key={n.id} className="p360-note-item">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <Mail size={14} color="#0f766e" />
                          <strong>{n.recipientName}</strong>
                          <span className="field-tag">{n.recipientRole} • {n.channel}</span>
                          <span className={`risk-badge ${n.deliveryStatus === 'SENT' ? 'MODERATE' : 'LOW'}`}>
                            {n.deliveryStatus}
                          </span>
                        </div>
                        <p>{n.message}</p>
                      </div>
                      {n.deliveryStatus === 'SENT' && (
                        <button
                          type="button"
                          className="preset-btn"
                          onClick={() => handleMarkRead(n.id)}
                        >
                          Read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {rightBottomTab === 'rbac' && (
            <div className="rbac-panel-body">
              <div className="table-wrap" style={{ marginBottom: '0.9rem' }}>
                <table className="history-table rbac-matrix-table">
                  <thead>
                    <tr>
                      <th>Role</th>
                      {permissionCatalog.map((pc) => (
                        <th key={pc.key} title={pc.description}>
                          {pc.key.replace('ALERT_', '').replace('CARE_TEAM_', '').replace('_', ' ')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {roleMatrix.map((row) => (
                      <tr
                        key={row.role}
                        className={row.role === activeActor.role ? 'selected-row' : ''}
                      >
                        <td>
                          <span className={`rbac-role-badge role-${row.role}`}>{row.role}</span>
                        </td>
                        {permissionCatalog.map((pc) => (
                          <td key={pc.key} style={{ textAlign: 'center' }}>
                            {row.permissions[pc.key] ? (
                              <CheckCircle2 size={15} color="#16a34a" />
                            ) : (
                              <Lock size={14} color="#94a3b8" />
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rbac-dir-title">
                Staff Directory &amp; Role Assignment ({perms.ROLE_MANAGE ? 'Admin Editable' : 'View Only'})
              </div>
              <div className="table-wrap">
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>Staff Member</th>
                      <th>Specialty</th>
                      <th>Assigned Role</th>
                    </tr>
                  </thead>
                  <tbody>
                    {directoryUsers.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <strong>{u.fullName}</strong>
                          <div className="field-tag">{u.email}</div>
                        </td>
                        <td>{u.specialty}</td>
                        <td>
                          <select
                            className="rbac-dir-select"
                            value={u.role}
                            disabled={!perms.ROLE_MANAGE}
                            onChange={(e) => handleChangeUserRole(u.id, e.target.value)}
                          >
                            <option value="ADMIN">ADMIN</option>
                            <option value="DOCTOR">DOCTOR</option>
                            <option value="CARE_MANAGER">CARE_MANAGER</option>
                            <option value="NURSE">NURSE</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
