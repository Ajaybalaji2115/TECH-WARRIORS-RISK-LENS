import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  Mail,
  Phone,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  fetchScopedSelectionRequests,
  markNotificationRead,
  respondToSelectionRequest,
} from '../api/risklensApi';

export default function IncomingRequestsPanel({
  activeActor,
  onOpenPatientProfile,
  onChanged,
}) {
  const [incoming, setIncoming] = useState([]);
  const [assigned, setAssigned] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [notesById, setNotesById] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [err, setErr] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  async function loadData() {
    setErr('');
    try {
      const data = await fetchScopedSelectionRequests();
      setIncoming(data.incomingRequests || []);
      setAssigned(data.assignedPatients || []);
      setNotifications(data.notifications || []);
    } catch (e) {
      setErr(e.message || 'Unable to load incoming patient requests.');
    }
  }

  useEffect(() => {
    loadData();
  }, [activeActor?.id, activeActor?.role, activeActor?.fullName]);

  async function handleRespond(requestId, decision) {
    setBusyId(requestId);
    setErr('');
    setSuccessMsg('');
    try {
      const note = notesById[requestId] || '';
      await respondToSelectionRequest(requestId, decision, note);
      setSuccessMsg(
        `Request ${decision === 'ACCEPTED' ? 'accepted' : 'rejected'} — Patient notified via In-App, Email, and SMS.`
      );
      await loadData();
      onChanged?.();
    } catch (e) {
      setErr(e.message || 'Failed to respond to selection request.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkRead(id) {
    try {
      await markNotificationRead(id);
      await loadData();
      onChanged?.();
    } catch {
      // ignore
    }
  }

  return (
    <div className="psel-shell" style={{ marginTop: '0.25rem' }}>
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

      <div className="psel-two-col">
        {/* Incoming Patient Requests */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Clock size={18} color="#d97706" />
              Incoming Patient Selection Requests ({incoming.length})
            </h3>
            <span className="field-tag">{activeActor?.fullName}</span>
          </div>

          {incoming.length === 0 ? (
            <div className="trend-empty-inline">
              No pending patient selection requests assigned to you right now.
            </div>
          ) : (
            <div className="p360-notes-list">
              {incoming.map((req) => (
                <div key={req.id} className="psel-req-card">
                  <div className="psel-req-top">
                    <div>
                      <strong>{req.patientName}</strong>{' '}
                      <span className="field-tag">{req.patientCode}</span>
                      {req.patientRiskLevel && (
                        <span className={`risk-badge ${req.patientRiskLevel}`} style={{ marginLeft: '0.4rem' }}>
                          {Number(req.patientRiskScore || 0).toFixed(1)} {req.patientRiskLevel}
                        </span>
                      )}
                    </div>
                    <span className="field-tag">{new Date(req.createdAt).toLocaleString()}</span>
                  </div>

                  <div className="psel-req-meta">
                    {req.patientAge ? `Age ${req.patientAge}` : 'Authorized Profile'}{' '}
                    {req.patientGender ? `• ${req.patientGender}` : ''}
                  </div>
                  {req.requestNote && <p className="psel-req-note">“{req.requestNote}”</p>}

                  <input
                    type="text"
                    className="psel-note-input"
                    placeholder="Optional response note to patient..."
                    value={notesById[req.id] || ''}
                    onChange={(e) =>
                      setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))
                    }
                  />

                  <div className="psel-req-actions">
                    <button
                      type="button"
                      className="rec-btn approve"
                      disabled={busyId === req.id}
                      onClick={() => handleRespond(req.id, 'ACCEPTED')}
                    >
                      <CheckCircle2 size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }} />
                      Accept Request
                    </button>
                    <button
                      type="button"
                      className="rec-btn defer"
                      disabled={busyId === req.id}
                      onClick={() => handleRespond(req.id, 'REJECTED')}
                    >
                      <XCircle size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }} />
                      Reject Request
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Assigned Patients + Notification History */}
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <UserCheck size={18} color="#0f766e" />
              Assigned Patients ({assigned.length})
            </h3>
            <span className="field-tag">ACCEPTED</span>
          </div>

          {assigned.length === 0 ? (
            <div className="trend-empty-inline">
              Accepted patient requests will appear here.
            </div>
          ) : (
            <div className="p360-notes-list" style={{ marginBottom: '0.9rem' }}>
              {assigned.map((a) => (
                <div key={a.id} className="p360-note-item">
                  <div>
                    <strong>{a.patientName}</strong>{' '}
                    <span className="field-tag">{a.patientCode}</span>
                    <div className="field-tag" style={{ marginTop: '0.2rem' }}>
                      Accepted {a.respondedAt ? new Date(a.respondedAt).toLocaleString() : ''}
                    </div>
                  </div>
                  {onOpenPatientProfile && (
                    <button
                      type="button"
                      className="preset-btn"
                      onClick={() => onOpenPatientProfile(a.patientCode)}
                    >
                      View 360° →
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="section-heading">
            <Bell size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.3rem' }} />
            Notification History ({notifications.length})
          </div>
          {notifications.length === 0 ? (
            <div className="trend-empty-inline">No multi-channel notifications logged yet.</div>
          ) : (
            <div className="p360-notes-list">
              {notifications.slice(0, 6).map((n) => (
                <div key={n.id} className="p360-note-item">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <span className="field-tag">
                        {n.channel === 'EMAIL' ? <Mail size={10} /> : n.channel === 'SMS' ? <Phone size={10} /> : <Users size={10} />}{' '}
                        {n.channel}
                      </span>
                      <span className={`risk-badge ${n.deliveryStatus === 'FAILED' ? 'HIGH' : n.deliveryStatus === 'SENT' ? 'MODERATE' : 'LOW'}`}>
                        {n.deliveryStatus}
                      </span>
                    </div>
                    <p style={{ marginTop: '0.25rem' }}>{n.message}</p>
                    {n.errorDetail && (
                      <div className="field-tag" style={{ marginTop: '0.15rem', color: n.deliveryStatus === 'FAILED' ? '#b91c1c' : '#475569' }}>
                        {n.errorDetail}
                      </div>
                    )}
                  </div>
                  {n.channel === 'IN_APP' && n.deliveryStatus === 'SENT' && (
                    <button type="button" className="preset-btn" onClick={() => handleMarkRead(n.id)}>
                      Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
