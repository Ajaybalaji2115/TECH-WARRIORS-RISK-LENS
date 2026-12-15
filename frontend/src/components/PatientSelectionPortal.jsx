import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Mail,
  MessageSquare,
  Phone,
  Search,
  Sparkles,
  Stethoscope,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  fetchScopedSelectionRequests,
  fetchSelectionProfessionals,
  fetchSmsGatewayStatus,
  markNotificationRead,
  sendTestPhoneSms,
  submitPatientSelection,
} from '../api/risklensApi';

function ProfessionalAvatar({ name, role }) {
  const initials = (name || 'PR')
    .replace(/^Dr\.\s*/i, '')
    .replace(/^Nurse\s*/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');
  const tone =
    role === 'DOCTOR'
      ? 'linear-gradient(135deg, #2563eb, #1e40af)'
      : 'linear-gradient(135deg, #0d9488, #0f766e)';
  return (
    <div className="psel-avatar" style={{ background: tone }}>
      {initials || 'MD'}
    </div>
  );
}

function StatusBadge({ status }) {
  const up = String(status || 'PENDING').toUpperCase();
  const cls =
    up === 'ACCEPTED'
      ? 'LOW'
      : up === 'REJECTED'
      ? 'HIGH'
      : 'MODERATE';
  return (
    <span className={`risk-badge ${cls}`}>
      {up === 'ACCEPTED' && <CheckCircle2 size={11} style={{ marginRight: '0.2rem', verticalAlign: 'text-bottom' }} />}
      {up === 'REJECTED' && <XCircle size={11} style={{ marginRight: '0.2rem', verticalAlign: 'text-bottom' }} />}
      {up === 'PENDING' && <Clock size={11} style={{ marginRight: '0.2rem', verticalAlign: 'text-bottom' }} />}
      {up}
    </span>
  );
}

function ChannelPill({ channel }) {
  const ch = String(channel || 'IN_APP').toUpperCase();
  if (ch === 'EMAIL') {
    return (
      <span className="psel-channel email">
        <Mail size={11} /> Email
      </span>
    );
  }
  if (ch === 'SMS') {
    return (
      <span className="psel-channel sms">
        <Phone size={11} /> SMS
      </span>
    );
  }
  return (
    <span className="psel-channel inapp">
      <Bell size={11} /> In-App
    </span>
  );
}

export default function PatientSelectionPortal({
  activeActor,
  mode = 'full', // 'dashboard' | 'full'
  onNavigateTab,
  onRequestsChanged,
}) {
  const [nurses, setNurses] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [requests, setRequests] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [patientCode, setPatientCode] = useState(activeActor?.patientCode || 'RL-1042');

  const [selectedNurse, setSelectedNurse] = useState(null);
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [requestNote, setRequestNote] = useState('');
  const [patientEmail, setPatientEmail] = useState(activeActor?.email || '');
  const [patientPhone, setPatientPhone] = useState('');

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [smsStatus, setSmsStatus] = useState(null);
  const [testSmsPhone, setTestSmsPhone] = useState('');
  const [sendingTestSms, setSendingTestSms] = useState(false);

  async function loadAll() {
    setLoading(true);
    setErr('');
    try {
      const [pros, dash, sms] = await Promise.all([
        fetchSelectionProfessionals(),
        fetchScopedSelectionRequests(),
        fetchSmsGatewayStatus().catch(() => null),
      ]);
      setNurses(pros.nurseCareManagers || []);
      setDoctors(pros.doctors || []);
      setRequests(dash.requests || []);
      setSelectedTeam(dash.selectedTeam || null);
      setNotifications(dash.notifications || []);
      if (sms) setSmsStatus(sms);
      if (dash.patientCode) setPatientCode(dash.patientCode);
    } catch (e) {
      setErr(e.message || 'Unable to load healthcare professionals.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [activeActor?.fullName, activeActor?.patientCode]);

  async function handleConfirmSubmit() {
    if (!selectedNurse || !selectedDoctor) return;
    setSubmitting(true);
    setErr('');
    setSuccessMsg('');
    try {
      const res = await submitPatientSelection({
        patientCode,
        patientName: activeActor?.fullName || 'Patient',
        patientEmail: patientEmail || activeActor?.email || '',
        patientPhone,
        nurseId: selectedNurse.id,
        doctorId: selectedDoctor.id,
        requestNote,
      });
      setConfirmOpen(false);
      setSuccessMsg(
        res.message ||
          'Two independent requests sent! Notifications dispatched via In-App, Email, and SMS.'
      );
      setSelectedNurse(null);
      setSelectedDoctor(null);
      setRequestNote('');
      await loadAll();
      onRequestsChanged?.();
    } catch (e) {
      setErr(e.message || 'Unable to submit team selection.');
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkNotifRead(id) {
    try {
      await markNotificationRead(id);
      await loadAll();
      onRequestsChanged?.();
    } catch {
      // ignore
    }
  }

  async function handleSendTestSms() {
    if (!testSmsPhone.trim() || sendingTestSms) return;
    setSendingTestSms(true);
    setErr('');
    setSuccessMsg('');
    try {
      const res = await sendTestPhoneSms(
        testSmsPhone.trim(),
        `RiskLens SMS Alert: Test notification for ${patientCode}.`
      );
      if (res.deliveryStatus === 'DELIVERED') {
        setSuccessMsg(`Phone SMS delivered to ${res.recipientPhone || testSmsPhone} via TextBee.`);
      } else {
        setErr(res.errorDetail || `SMS status: ${res.deliveryStatus}`);
      }
      await loadAll();
      onRequestsChanged?.();
    } catch (e) {
      setErr(e.message || 'Failed to send test SMS.');
    } finally {
      setSendingTestSms(false);
    }
  }

  const filterFn = (u) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      u.fullName?.toLowerCase().includes(q) ||
      u.specialty?.toLowerCase().includes(q) ||
      u.bio?.toLowerCase().includes(q)
    );
  };

  const nurseRequest = requests.find(
    (r) => r.professionalRole === 'NURSE' || r.professionalRole === 'CARE_MANAGER'
  );
  const doctorRequest = requests.find((r) => r.professionalRole === 'DOCTOR');

  const unreadCount = notifications.filter((n) => n.deliveryStatus === 'SENT').length;

  return (
    <div className="psel-shell">
      {err && (
        <div className="alert-banner">
          <AlertCircle size={17} />
          <span>{err}</span>
        </div>
      )}
      {successMsg && (
        <div className="trend-alert-strip info">
          <CheckCircle2 size={17} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Selected Healthcare Team & Independent Request Status */}
      <section className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Nurse Care Manager</div>
            <div className="kpi-value" style={{ fontSize: '1.08rem' }}>
              {nurseRequest?.professionalName || selectedTeam?.nurseName || 'Not Selected'}
            </div>
            <div className="kpi-sub">
              {nurseRequest ? <StatusBadge status={nurseRequest.status} /> : 'Choose below'}
            </div>
          </div>
          <div className="kpi-icon">
            <Users size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Primary Doctor</div>
            <div className="kpi-value" style={{ fontSize: '1.08rem' }}>
              {doctorRequest?.professionalName || selectedTeam?.doctorName || 'Not Selected'}
            </div>
            <div className="kpi-sub">
              {doctorRequest ? <StatusBadge status={doctorRequest.status} /> : 'Choose below'}
            </div>
          </div>
          <div className="kpi-icon">
            <Stethoscope size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Assignment Requests</div>
            <div className="kpi-value">{requests.length}</div>
            <div className="kpi-sub">
              {requests.filter((r) => r.status === 'ACCEPTED').length} Accepted •{' '}
              {requests.filter((r) => r.status === 'PENDING').length} Pending
            </div>
          </div>
          <div className="kpi-icon">
            <UserCheck size={20} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Notifications</div>
            <div className="kpi-value">{notifications.length}</div>
            <div className="kpi-sub">{unreadCount} unread • In-App / Email / SMS</div>
          </div>
          <div className="kpi-icon">
            <Bell size={20} />
          </div>
        </div>
      </section>

      {/* Selection Bar & Search */}
      {(mode === 'full' || requests.length === 0) && (
        <>
          <section className="card psel-toolbar">
            <div>
              <h3 className="card-title">
                <Sparkles size={18} color="#0f766e" />
                Select Your Healthcare Team (Patient: {patientCode})
              </h3>
              <p className="whatif-helper" style={{ margin: '0.2rem 0 0' }}>
                Choose 1 Nurse Care Manager and 1 Doctor independently. Both receive instant In-App, Email, and SMS requests.
              </p>
            </div>

            <div className="psel-toolbar-right">
              <div className="search-box">
                <Search size={15} color="#64748b" />
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search specialization or name..."
                />
              </div>

              <button
                type="button"
                className="new-assess-btn"
                disabled={!selectedNurse || !selectedDoctor}
                onClick={() => setConfirmOpen(true)}
              >
                <Check size={15} />
                Review &amp; Confirm Selection ({(selectedNurse ? 1 : 0) + (selectedDoctor ? 1 : 0)}/2)
              </button>
            </div>
          </section>

          {loading ? (
            <div className="card trend-empty-inline">Loading authorized professionals...</div>
          ) : (
            <div className="psel-two-col">
              {/* Find a Nurse Care Manager */}
              <section className="card">
                <div className="card-header">
                  <h3 className="card-title">
                    <Users size={18} color="#0f766e" />
                    Find a Nurse Care Manager
                  </h3>
                  <span className="field-tag">{nurses.filter(filterFn).length} AVAILABLE</span>
                </div>
                <div className="psel-cards-list">
                  {nurses.filter(filterFn).map((n) => {
                    const isPicked = selectedNurse?.id === n.id;
                    return (
                      <div
                        key={n.id}
                        className={`psel-pro-card ${isPicked ? 'selected' : ''}`}
                      >
                        <div className="psel-pro-top">
                          <ProfessionalAvatar name={n.fullName} role={n.role} />
                          <div className="psel-pro-meta">
                            <div className="psel-pro-name">
                              <strong>{n.fullName}</strong>
                              <span className={`rbac-role-badge role-${n.role}`}>{n.role}</span>
                            </div>
                            <div className="psel-pro-spec">
                              {n.specialty} • {n.experienceYears || 8} yrs exp
                            </div>
                            <span className={`psel-avail ${n.availabilityStatus === 'AVAILABLE' ? 'on' : 'busy'}`}>
                              ● {n.availabilityStatus || 'AVAILABLE'}
                            </span>
                          </div>
                        </div>
                        <p className="psel-pro-bio">{n.bio}</p>
                        <button
                          type="button"
                          className={isPicked ? 'new-assess-btn' : 'preset-btn'}
                          onClick={() => setSelectedNurse(isPicked ? null : n)}
                        >
                          {isPicked ? '✓ Selected Nurse Care Manager' : 'Select Nurse Care Manager'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Find a Doctor */}
              <section className="card">
                <div className="card-header">
                  <h3 className="card-title">
                    <Stethoscope size={18} color="#2563eb" />
                    Find a Doctor
                  </h3>
                  <span className="field-tag">{doctors.filter(filterFn).length} AVAILABLE</span>
                </div>
                <div className="psel-cards-list">
                  {doctors.filter(filterFn).map((d) => {
                    const isPicked = selectedDoctor?.id === d.id;
                    return (
                      <div
                        key={d.id}
                        className={`psel-pro-card ${isPicked ? 'selected' : ''}`}
                      >
                        <div className="psel-pro-top">
                          <ProfessionalAvatar name={d.fullName} role="DOCTOR" />
                          <div className="psel-pro-meta">
                            <div className="psel-pro-name">
                              <strong>{d.fullName}</strong>
                              <span className="rbac-role-badge role-DOCTOR">DOCTOR</span>
                            </div>
                            <div className="psel-pro-spec">
                              {d.specialty} • {d.experienceYears || 11} yrs exp
                            </div>
                            <span className={`psel-avail ${d.availabilityStatus === 'AVAILABLE' ? 'on' : 'busy'}`}>
                              ● {d.availabilityStatus || 'AVAILABLE'}
                            </span>
                          </div>
                        </div>
                        <p className="psel-pro-bio">{d.bio}</p>
                        <button
                          type="button"
                          className={isPicked ? 'new-assess-btn' : 'preset-btn'}
                          onClick={() => setSelectedDoctor(isPicked ? null : d)}
                        >
                          {isPicked ? '✓ Selected Doctor' : 'Select Doctor'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}
        </>
      )}

      {/* Assignment Request Status & Multi-Channel Notification History */}
      <div className="psel-two-col">
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <UserCheck size={18} color="#0f766e" />
              Assignment Request Status
            </h3>
            {mode === 'dashboard' && onNavigateTab && (
              <button
                type="button"
                className="preset-btn"
                onClick={() => onNavigateTab('teamselect')}
              >
                Browse Professionals →
              </button>
            )}
          </div>
          {requests.length === 0 ? (
            <div className="trend-empty-inline">
              No selection requests submitted yet. Select one Nurse Care Manager and one Doctor above to get started.
            </div>
          ) : (
            <div className="p360-notes-list">
              {requests.map((r) => (
                <div key={r.id} className="p360-note-item">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <strong>{r.professionalName}</strong>
                      <span className={`rbac-role-badge role-${r.professionalRole}`}>
                        {r.professionalRole}
                      </span>
                      <StatusBadge status={r.status} />
                    </div>
                    <div className="field-tag" style={{ marginTop: '0.25rem' }}>
                      {r.professionalSpecialty} • Sent {new Date(r.createdAt).toLocaleString()}
                    </div>
                    {r.responseNote && <p style={{ marginTop: '0.3rem' }}>Response: {r.responseNote}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Bell size={18} color="#0f766e" />
              Multi-Channel Notification History
            </h3>
            <span className="field-tag">{notifications.length} EVENTS</span>
          </div>

          {smsStatus && (
            <div
              className="psel-req-card"
              style={{ marginBottom: '0.75rem', background: smsStatus.ready ? '#f0fdfa' : '#fffbeb', borderColor: smsStatus.ready ? '#99f6e4' : '#fde68a' }}
            >
              <div className="psel-req-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <Phone size={14} color="#0f766e" />
                  <strong>Phone SMS Gateway ({smsStatus.provider})</strong>
                  <span className={`risk-badge ${smsStatus.ready ? 'LOW' : 'MODERATE'}`}>
                    {smsStatus.ready ? 'CONNECTED' : 'PAIR PHONE'}
                  </span>
                </div>
                <span className="field-tag">
                  Devices: {smsStatus.pairedDevicesCount ?? 0}
                </span>
              </div>
              <div className="psel-req-meta">{smsStatus.message}</div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                <input
                  type="tel"
                  className="psel-note-input"
                  style={{ flex: '1 1 180px' }}
                  value={testSmsPhone}
                  onChange={(e) => setTestSmsPhone(e.target.value)}
                  placeholder="Enter mobile number (+919876543210)"
                />
                <button
                  type="button"
                  className="preset-btn"
                  disabled={!testSmsPhone.trim() || sendingTestSms}
                  onClick={handleSendTestSms}
                >
                  <Phone size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }} />
                  {sendingTestSms ? 'Sending SMS...' : 'Send Test SMS'}
                </button>
              </div>
            </div>
          )}

          {notifications.length === 0 ? (
            <div className="trend-empty-inline">
              Notifications (In-App, Email, SMS) will appear here when requests are submitted or responded to.
            </div>
          ) : (
            <div className="p360-notes-list">
              {notifications.slice(0, 12).map((n) => (
                <div key={n.id} className="p360-note-item">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <ChannelPill channel={n.channel} />
                      <span className={`risk-badge ${n.deliveryStatus === 'FAILED' ? 'HIGH' : n.deliveryStatus === 'SENT' ? 'MODERATE' : 'LOW'}`}>
                        {n.deliveryStatus}
                      </span>
                      <span className="field-tag">{new Date(n.createdAt).toLocaleString()}</span>
                    </div>
                    <p style={{ marginTop: '0.3rem' }}>{n.message}</p>
                    {n.errorDetail && (
                      <div className="field-tag" style={{ marginTop: '0.2rem', color: n.deliveryStatus === 'FAILED' ? '#b91c1c' : '#475569' }}>
                        {n.errorDetail}
                      </div>
                    )}
                  </div>
                  {n.channel === 'IN_APP' && n.deliveryStatus === 'SENT' && (
                    <button
                      type="button"
                      className="preset-btn"
                      onClick={() => handleMarkNotifRead(n.id)}
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && selectedNurse && selectedDoctor && (
        <div
          className="rbac-modal-backdrop"
          onClick={() => setConfirmOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Healthcare Team Selection"
        >
          <div className="rbac-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="rbac-modal-head">
              <div>
                <h3>Confirm Your Healthcare Team Selection</h3>
                <p>
                  Submitting creates <strong>two independent requests</strong> and notifies both professionals via In-App, Email, and SMS.
                </p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setConfirmOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="rbac-modal-body">
              <div className="psel-two-col">
                <div className="psel-pro-card selected">
                  <span className="field-tag">SELECTED NURSE CARE MANAGER</span>
                  <div className="psel-pro-top" style={{ marginTop: '0.4rem' }}>
                    <ProfessionalAvatar name={selectedNurse.fullName} role={selectedNurse.role} />
                    <div>
                      <strong>{selectedNurse.fullName}</strong>
                      <div className="psel-pro-spec">{selectedNurse.specialty}</div>
                    </div>
                  </div>
                </div>

                <div className="psel-pro-card selected">
                  <span className="field-tag">SELECTED DOCTOR</span>
                  <div className="psel-pro-top" style={{ marginTop: '0.4rem' }}>
                    <ProfessionalAvatar name={selectedDoctor.fullName} role="DOCTOR" />
                    <div>
                      <strong>{selectedDoctor.fullName}</strong>
                      <div className="psel-pro-spec">{selectedDoctor.specialty}</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="form-grid" style={{ marginTop: '0.35rem' }}>
                <div className="field">
                  <label>Notification Email (Optional)</label>
                  <input
                    type="email"
                    value={patientEmail}
                    onChange={(e) => setPatientEmail(e.target.value)}
                    placeholder="patient@example.com"
                  />
                </div>
                <div className="field">
                  <label>SMS Number (Optional, PHI-free alerts)</label>
                  <input
                    type="tel"
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    placeholder="+15551234567"
                  />
                </div>
              </div>

              <div className="field">
                <label>Message / Care Note for Team</label>
                <textarea
                  className="ai-extract-textarea"
                  rows={2}
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  placeholder="Optional: share scheduling preference or reason for care request..."
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="preset-btn" onClick={() => setConfirmOpen(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="new-assess-btn"
                  disabled={submitting}
                  onClick={handleConfirmSubmit}
                >
                  <MessageSquare size={14} />
                  {submitting ? 'Submitting Requests...' : 'Confirm & Send Requests'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
