import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Mail,
  Phone,
  Search,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  fetchMyInsurancePolicies,
  fetchScopedSelectionRequests,
  fetchSelectionProfessionals,
  submitPatientSelection,
} from '../api/risklensApi';

function DoctorAvatar({ name }) {
  const initials = (name || 'DR')
    .replace(/^Dr\.\s*/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');
  return (
    <div
      className="psel-avatar"
      style={{ background: 'linear-gradient(135deg, #2563eb, #1e40af)' }}
    >
      {initials || 'DR'}
    </div>
  );
}

function StatusBadge({ status }) {
  const up = String(status || 'PENDING').toUpperCase();
  const cls = up === 'ACCEPTED' ? 'LOW' : up === 'REJECTED' ? 'HIGH' : 'MODERATE';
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
  const [availableDoctors, setAvailableDoctors] = useState([]);
  const [allDoctors, setAllDoctors] = useState([]);
  const [maxPatients, setMaxPatients] = useState(15);
  const [requests, setRequests] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [patientCode, setPatientCode] = useState(activeActor?.patientCode || '');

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
  const [insuranceCount, setInsuranceCount] = useState(0);

  async function loadAll() {
    setLoading(true);
    setErr('');
    try {
      const [pros, dash, policies] = await Promise.all([
        fetchSelectionProfessionals(),
        fetchScopedSelectionRequests(),
        fetchMyInsurancePolicies().catch(() => []),
      ]);
      setAvailableDoctors(pros.doctors || []);
      setAllDoctors(pros.allDoctors || pros.doctors || []);
      setMaxPatients(pros.maxPatientsPerDoctor || 15);
      setRequests(dash.requests || []);
      setSelectedTeam(dash.selectedTeam || null);
      setNotifications(dash.notifications || []);
      setInsuranceCount(Array.isArray(policies) ? policies.length : 0);
      if (dash.patientCode) setPatientCode(dash.patientCode);
    } catch (e) {
      setErr(e.message || 'Unable to load doctors.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [activeActor?.fullName, activeActor?.patientCode]);

  const activeRequestByDocId = useMemo(() => {
    const map = {};
    requests.forEach((r) => {
      if (r.status === 'PENDING' || r.status === 'ACCEPTED') {
        map[r.professionalId] = r;
      }
    });
    return map;
  }, [requests]);

  // Default: hide unavailable/full doctors.
  // When searching: check ALL doctors so unavailable ones explicitly show "Not Available".
  const displayedDoctors = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) {
      return availableDoctors;
    }
    return allDoctors.filter(
      (d) =>
        (d.fullName || '').toLowerCase().includes(q) ||
        (d.specialty || '').toLowerCase().includes(q) ||
        (d.email || '').toLowerCase().includes(q)
    );
  }, [searchTerm, availableDoctors, allDoctors]);

  async function handleConfirmSubmit() {
    if (!selectedDoctor) return;
    setSubmitting(true);
    setErr('');
    setSuccessMsg('');
    try {
      const res = await submitPatientSelection({
        patientCode,
        patientName: activeActor?.fullName || 'Patient',
        patientEmail: patientEmail || activeActor?.email || '',
        patientPhone,
        doctorId: selectedDoctor.id,
        requestNote,
      });
      setConfirmOpen(false);
      setSelectedDoctor(null);
      setRequestNote('');
      setSuccessMsg(
        res?.message ||
          `Request sent to ${selectedDoctor.fullName}. You will be assigned once the doctor accepts.`
      );
      await loadAll();
      if (onRequestsChanged) onRequestsChanged();
    } catch (e) {
      setErr(e.message || 'Could not submit doctor request.');
    } finally {
      setSubmitting(false);
    }
  }

  const acceptedDocRequest = requests.find((r) => r.status === 'ACCEPTED');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Current Doctor Status Summary */}
      <section className="card" style={{ padding: '18px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.12rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Stethoscope size={19} color="#0f766e" />
              Find &amp; Select a Doctor
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
              Only available doctors with open slots (max <strong>{maxPatients} patients per doctor</strong>) are listed. You are carried into a doctor&apos;s care panel only after they <strong>accept</strong> your request.
            </p>
          </div>
          {mode === 'dashboard' && onNavigateTab && (
            <button type="button" className="new-assess-btn" onClick={() => onNavigateTab('teamselect')}>
              Browse Doctors →
            </button>
          )}
        </div>

        {(selectedTeam?.doctorName || acceptedDocRequest) && (
          <div style={{ marginTop: '12px', padding: '10px 14px', borderRadius: '10px', background: '#ecfdf5', border: '1px solid #6ee7b7', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.86rem', color: '#065f46' }}>
            <UserCheck size={17} />
            <span>
              Assigned Doctor:{' '}
              <strong>{selectedTeam?.doctorName || acceptedDocRequest?.professionalName}</strong>{' '}
              (Accepted)
            </span>
          </div>
        )}
      </section>

      {err && (
        <div className="hl-error-pill" style={{ margin: 0 }}>
          <AlertCircle size={15} />
          <span>{err}</span>
        </div>
      )}
      {successMsg && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#ecfdf5', border: '1px solid #6ee7b7', color: '#065f46', padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem' }}>
          <CheckCircle2 size={15} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Search & Browse Doctors */}
      {mode !== 'dashboard' && (
        <section className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
            <div className="search-box" style={{ flex: 1, minWidth: '240px', maxWidth: '420px' }}>
              <Search size={15} color="#64748b" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search doctor by name or specialty..."
              />
              {searchTerm && (
                <button type="button" onClick={() => setSearchTerm('')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}>
                  <X size={14} />
                </button>
              )}
            </div>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              {searchTerm.trim()
                ? `${displayedDoctors.length} match(es)`
                : `${availableDoctors.length} available doctor(s)`}
            </span>
          </div>

          {loading ? (
            <p style={{ color: '#64748b', fontSize: '0.86rem' }}>Loading doctors...</p>
          ) : displayedDoctors.length === 0 ? (
            <div style={{ padding: '20px', textAlign: 'center', borderRadius: '10px', background: '#f8fafc', border: '1px dashed #cbd5e1', color: '#475569', fontSize: '0.88rem' }}>
              {searchTerm.trim()
                ? `No doctor found matching "${searchTerm}".`
                : 'No doctors are currently available with open slots.'}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '12px' }}>
              {displayedDoctors.map((doc) => {
                const isAvailable = Boolean(doc.available);
                const existingReq = activeRequestByDocId[doc.id];
                const isSelected = selectedDoctor?.id === doc.id;
                return (
                  <div
                    key={doc.id}
                    style={{
                      border: isSelected ? '2px solid #0f766e' : isAvailable ? '1px solid #e2e8f0' : '1px solid #fecaca',
                      background: isAvailable ? '#fff' : '#fef2f2',
                      borderRadius: '12px',
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                      opacity: isAvailable ? 1 : 0.85,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <DoctorAvatar name={doc.fullName} />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0f172a' }}>{doc.fullName}</div>
                        <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                          {doc.specialty || 'General Medicine'}
                          {doc.experienceYears ? ` • ${doc.experienceYears} yrs exp` : ''}
                        </div>
                      </div>
                    </div>

                    {doc.bio && (
                      <div style={{ fontSize: '0.78rem', color: '#64748b', lineHeight: 1.4 }}>{doc.bio}</div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                      {isAvailable ? (
                        <span style={{ fontSize: '0.73rem', fontWeight: 700, color: '#166534', background: '#dcfce7', padding: '3px 8px', borderRadius: '999px' }}>
                          AVAILABLE • {doc.assignedPatientsCount ?? 0}/{doc.maxPatients ?? maxPatients} patients
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.73rem', fontWeight: 700, color: '#991b1b', background: '#fee2e2', padding: '3px 8px', borderRadius: '999px' }}>
                          NOT AVAILABLE
                        </span>
                      )}
                      {isAvailable && (
                        <span style={{ fontSize: '0.73rem', color: '#0f766e', fontWeight: 600 }}>
                          {doc.remainingSlots ?? maxPatients} slots left
                        </span>
                      )}
                    </div>

                    {!isAvailable && (
                      <div style={{ fontSize: '0.76rem', color: '#991b1b', fontWeight: 500 }}>
                        {doc.unavailableReason || 'This doctor is currently not available.'}
                      </div>
                    )}

                    {existingReq ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '4px' }}>
                        <span style={{ fontSize: '0.78rem', color: '#475569' }}>Request Status:</span>
                        <StatusBadge status={existingReq.status} />
                      </div>
                    ) : isAvailable ? (
                      <button
                        type="button"
                        className="new-assess-btn"
                        style={{ width: '100%', justifyContent: 'center', marginTop: '2px' }}
                        onClick={() => {
                          setSelectedDoctor(doc);
                          setConfirmOpen(true);
                          setErr('');
                        }}
                      >
                        <Check size={14} />
                        Request This Doctor
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="preset-btn"
                        style={{ width: '100%', justifyContent: 'center', cursor: 'not-allowed', opacity: 0.6 }}
                      >
                        Not Available
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Request History Table */}
      <section className="card" style={{ padding: '18px 20px' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: '0.96rem' }}>My Doctor Requests ({requests.length})</h3>
        {requests.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
            You haven&apos;t sent any doctor selection requests yet.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {requests.map((r) => (
              <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '10px 12px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem', color: '#0f172a' }}>{r.professionalName}</div>
                  <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                    {r.requestNote || 'Patient doctor selection request'}
                    {r.responseNote ? ` • Doctor reply: ${r.responseNote}` : ''}
                  </div>
                </div>
                <StatusBadge status={r.status} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Scoped Notifications */}
      {notifications.length > 0 && (
        <section className="card" style={{ padding: '18px 20px' }}>
          <h3 style={{ margin: '0 0 10px', fontSize: '0.96rem' }}>Recent Updates</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {notifications.slice(0, 6).map((n) => (
              <div key={n.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', padding: '8px 12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.82rem', color: '#334155' }}>{n.message}</span>
                <ChannelPill channel={n.channel} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add Insurance Policy Card (bottom of Patient Dashboard) */}
      {mode === 'dashboard' && onNavigateTab && (
        <section className="card" style={{ padding: '18px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheck size={19} color="#0f766e" />
                Health Insurance Policy
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
                {insuranceCount > 0
                  ? `You have ${insuranceCount} insurance ${insuranceCount === 1 ? 'policy' : 'policies'} on file. Add or review your coverage details.`
                  : 'Add details about your health insurance policy so administrators can verify your coverage.'}
              </p>
            </div>
            <button
              type="button"
              className="new-assess-btn"
              onClick={() => onNavigateTab('insurance')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <ShieldCheck size={15} />
              Add Insurance Policy
            </button>
          </div>
        </section>
      )}

      {/* Confirmation Modal */}
      {confirmOpen && selectedDoctor && (
        <div className="rbac-modal-backdrop" onClick={() => !submitting && setConfirmOpen(false)}>
          <div className="rbac-modal-card" style={{ maxWidth: '460px' }} onClick={(e) => e.stopPropagation()}>
            <div className="rbac-modal-head">
              <div>
                <h3 style={{ margin: 0 }}>Confirm Doctor Request</h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                  Send request to <strong>{selectedDoctor.fullName}</strong> ({selectedDoctor.specialty || 'Doctor'})
                </p>
              </div>
              <button type="button" className="icon-btn" onClick={() => !submitting && setConfirmOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="rbac-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Your Email</label>
                <input
                  type="email"
                  value={patientEmail}
                  onChange={(e) => setPatientEmail(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Phone (Optional)</label>
                <input
                  type="tel"
                  value={patientPhone}
                  onChange={(e) => setPatientPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Note for Doctor (Optional)</label>
                <textarea
                  rows={3}
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  placeholder="Reason for visit or brief note..."
                  style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.84rem' }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
                <button type="button" className="preset-btn" onClick={() => setConfirmOpen(false)} disabled={submitting}>
                  Cancel
                </button>
                <button type="button" className="new-assess-btn" onClick={handleConfirmSubmit} disabled={submitting}>
                  {submitting ? 'Sending...' : 'Send Request'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
