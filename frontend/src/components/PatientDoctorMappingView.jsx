import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Calendar,
  ChevronRight,
  ClipboardList,
  Clock,
  HeartPulse,
  Hospital,
  Link2,
  Mail,
  Phone,
  Pill,
  Search,
  Stethoscope,
  User,
  UserCheck,
  UserX,
} from 'lucide-react';
import { fetchCareTeamOverview } from '../api/risklensApi';

function latestByPatient(assessments = []) {
  const map = new Map();
  for (const item of assessments) {
    const code = (item.patientCode || '').trim().toUpperCase();
    const key = code || (item.patientName || '').trim().toLowerCase();
    if (!key) continue;
    const prev = map.get(key);
    const currTime = item.createdAt ? new Date(item.createdAt).getTime() : 0;
    const prevTime = prev?.createdAt ? new Date(prev.createdAt).getTime() : -1;
    if (!prev) {
      map.set(key, { ...item, totalVisitsCount: 1 });
    } else if (currTime >= prevTime) {
      map.set(key, { ...item, totalVisitsCount: prev.totalVisitsCount + 1 });
    } else {
      map.set(key, { ...prev, totalVisitsCount: prev.totalVisitsCount + 1 });
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    String(a.patientName || '').localeCompare(String(b.patientName || ''))
  );
}

export default function PatientDoctorMappingView({
  assessments = [],
  onOpenFullProfile,
}) {
  const [search, setSearch] = useState('');
  const [assignments, setAssignments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loadingMap, setLoadingMap] = useState(true);
  const [selectedCode, setSelectedCode] = useState('');

  useEffect(() => {
    let active = true;
    setLoadingMap(true);
    fetchCareTeamOverview()
      .then((data) => {
        if (!active) return;
        setAssignments(Array.isArray(data?.assignments) ? data.assignments : []);
        setDoctors(Array.isArray(data?.staff?.doctors) ? data.staff.doctors : []);
      })
      .catch(() => {
        if (!active) return;
        setAssignments([]);
        setDoctors([]);
      })
      .finally(() => {
        if (active) setLoadingMap(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const patients = useMemo(() => latestByPatient(assessments), [assessments]);

  const assignmentByCode = useMemo(() => {
    const map = new Map();
    for (const a of assignments) {
      const code = (a.patientCode || '').trim().toUpperCase();
      if (code && !map.has(code)) {
        map.set(code, a);
      }
    }
    return map;
  }, [assignments]);

  const doctorById = useMemo(() => {
    const map = new Map();
    for (const d of doctors) {
      map.set(String(d.id), d);
    }
    return map;
  }, [doctors]);

  const doctorByName = useMemo(() => {
    const map = new Map();
    for (const d of doctors) {
      if (d.fullName) map.set(d.fullName.trim().toLowerCase(), d);
    }
    return map;
  }, [doctors]);

  function getMapping(patient) {
    const code = (patient?.patientCode || '').trim().toUpperCase();
    const assignment = assignmentByCode.get(code) || null;
    let doctor = null;
    if (assignment?.doctorId != null) {
      doctor = doctorById.get(String(assignment.doctorId)) || null;
    }
    if (!doctor && assignment?.doctorName) {
      doctor = doctorByName.get(assignment.doctorName.trim().toLowerCase()) || null;
    }
    return { assignment, doctor };
  }

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter((p) => {
      const { assignment, doctor } = getMapping(p);
      return (
        String(p.patientName || '').toLowerCase().includes(q) ||
        String(p.patientCode || '').toLowerCase().includes(q) ||
        String(doctor?.fullName || assignment?.doctorName || '').toLowerCase().includes(q)
      );
    });
  }, [patients, search, assignmentByCode, doctorById, doctorByName]);

  const selectedPatient = useMemo(
    () =>
      patients.find(
        (p) => (p.patientCode || '').trim().toUpperCase() === selectedCode
      ) || null,
    [patients, selectedCode]
  );

  // Detail Mapping View when a patient row is clicked
  if (selectedPatient) {
    const { assignment, doctor } = getMapping(selectedPatient);
    const hasDoctor = Boolean(assignment?.doctorName || doctor?.fullName);
    const riskLevel = selectedPatient.riskLevel || 'LOW';
    const docName = doctor?.fullName || assignment?.doctorName || '';

    return (
      <div className="pmap-shell">
        <div className="pmap-topbar card">
          <div className="pmap-topbar-left">
            <button
              type="button"
              className="score-cta-secondary"
              onClick={() => setSelectedCode('')}
            >
              <ArrowLeft size={15} />
              Back to Patients
            </button>
            <div>
              <h2 className="pmap-detail-title">{selectedPatient.patientName}</h2>
              <span className="pmap-detail-sub">
                Patient ↔ Assigned Doctor Mapping • {selectedPatient.patientCode}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="score-cta-primary"
            onClick={() => onOpenFullProfile?.(selectedPatient.patientCode)}
          >
            <ClipboardList size={15} />
            Open Full 360° Profile
          </button>
        </div>

        {/* Visual Mapping Diagram */}
        <div className="pmap-diagram">
          {/* Left: Patient Details Card */}
          <section className={`pmap-entity-card patient level-${riskLevel.toLowerCase()}`}>
            <div className="pmap-entity-header">
              <div className="pmap-entity-icon patient">
                <User size={22} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <span className="pmap-entity-role">PATIENT</span>
                <h3>{selectedPatient.patientName}</h3>
                <span className="pmap-code-pill">{selectedPatient.patientCode}</span>
              </div>
              <div className="pmap-score-chip">
                <span className={`risk-badge ${riskLevel}`}>
                  {Number(selectedPatient.riskScore || 0).toFixed(1)} {riskLevel}
                </span>
              </div>
            </div>

            <div className="pmap-kv-grid">
              <div className="pmap-kv">
                <span>Age / Gender</span>
                <strong>{Math.round(selectedPatient.age)} yrs • {selectedPatient.gender}</strong>
              </div>
              <div className="pmap-kv">
                <span><Hospital size={13} /> Inpatient Stays</span>
                <strong>{selectedPatient.previousInpatients}</strong>
              </div>
              <div className="pmap-kv">
                <span><HeartPulse size={13} /> Active Conditions</span>
                <strong>{selectedPatient.conditionCount}</strong>
              </div>
              <div className="pmap-kv">
                <span><Pill size={13} /> Active Medications</span>
                <strong>{selectedPatient.medicationCount}</strong>
              </div>
              <div className="pmap-kv">
                <span><Calendar size={13} /> Previous Visits</span>
                <strong>{selectedPatient.previousVisits}</strong>
              </div>
              <div className="pmap-kv">
                <span><Clock size={13} /> Days Since Visit</span>
                <strong>{selectedPatient.daysSinceLastVisit} days</strong>
              </div>
            </div>

            <div className="pmap-footer-meta">
              <span>
                Latest assessment:{' '}
                <strong>
                  {selectedPatient.createdAt
                    ? new Date(selectedPatient.createdAt).toLocaleDateString()
                    : 'N/A'}
                </strong>
              </span>
              <span>
                Assessments saved: <strong>{selectedPatient.totalVisitsCount}</strong>
              </span>
            </div>
          </section>

          {/* Center: Mapping Connector */}
          <div className={`pmap-connector ${hasDoctor ? 'linked' : 'unlinked'}`}>
            <div className="pmap-line" />
            <div className="pmap-link-node">
              {hasDoctor ? <Link2 size={18} /> : <ArrowLeftRight size={18} />}
              <span>{hasDoctor ? (assignment?.status || 'MAPPED') : 'UNASSIGNED'}</span>
            </div>
            <div className="pmap-line" />
            {hasDoctor && assignment && (
              <div className="pmap-link-meta">
                {assignment.assignedBy && (
                  <div>
                    <small>Assigned by</small>
                    <strong>{assignment.assignedBy}</strong>
                  </div>
                )}
                {assignment.nextAction && (
                  <div>
                    <small>Next Action</small>
                    <strong>{assignment.nextAction}</strong>
                  </div>
                )}
                {assignment.nextActionDate && (
                  <div>
                    <small>Due Date</small>
                    <strong>{assignment.nextActionDate}</strong>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Assigned Doctor Details Card */}
          <section className={`pmap-entity-card doctor ${hasDoctor ? '' : 'empty'}`}>
            {hasDoctor ? (
              <>
                <div className="pmap-entity-header">
                  <div className="pmap-entity-icon doctor">
                    <Stethoscope size={22} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <span className="pmap-entity-role doctor">ASSIGNED DOCTOR</span>
                    <h3>{docName}</h3>
                    <span className="pmap-code-pill">
                      {doctor?.specialty || 'General Physician'}
                    </span>
                  </div>
                  {doctor?.availabilityStatus && (
                    <span className="mon-status-chip good">
                      {doctor.availabilityStatus}
                    </span>
                  )}
                </div>

                <div className="pmap-kv-grid">
                  <div className="pmap-kv">
                    <span><Mail size={13} /> Email</span>
                    <strong className="pmap-break">{doctor?.email || 'Not listed'}</strong>
                  </div>
                  <div className="pmap-kv">
                    <span><Phone size={13} /> Phone</span>
                    <strong>{doctor?.phoneNumber || 'Not listed'}</strong>
                  </div>
                  <div className="pmap-kv">
                    <span><UserCheck size={13} /> Specialty</span>
                    <strong>{doctor?.specialty || 'Not listed'}</strong>
                  </div>
                  <div className="pmap-kv">
                    <span>Experience</span>
                    <strong>
                      {doctor?.experienceYears != null
                        ? `${doctor.experienceYears} years`
                        : 'Not listed'}
                    </strong>
                  </div>
                  <div className="pmap-kv">
                    <span>Account Status</span>
                    <strong>{doctor?.status || assignment?.status || 'ACTIVE'}</strong>
                  </div>
                  <div className="pmap-kv">
                    <span>Assigned Date</span>
                    <strong>
                      {assignment?.updatedAt
                        ? new Date(assignment.updatedAt).toLocaleDateString()
                        : 'N/A'}
                    </strong>
                  </div>
                </div>

                {doctor?.bio && (
                  <div className="pmap-bio-box">
                    <small>Clinical Profile</small>
                    <p>{doctor.bio}</p>
                  </div>
                )}
              </>
            ) : (
              <div className="pmap-unassigned-state">
                <div className="pmap-entity-icon empty">
                  <UserX size={26} />
                </div>
                <h3>No Doctor Assigned</h3>
                <p>This patient is not currently mapped to an active doctor.</p>
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // Default View: Clean line-by-line patient list
  return (
    <section className="card pmap-list-card">
      <div className="card-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <h2 className="card-title">
            <UserCheck size={19} color="#0f766e" />
            Patient Profiles
          </h2>
          <span className="mon-version-pill">{filteredPatients.length} patients</span>
        </div>

        <div className="search-box">
          <Search size={15} color="#64748b" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search patient or doctor..."
          />
        </div>
      </div>

      {filteredPatients.length === 0 ? (
        <div className="trend-empty-inline">
          No patient records found.
        </div>
      ) : (
        <div className="pmap-rows">
          {filteredPatients.map((patient) => {
            const { assignment, doctor } = getMapping(patient);
            const docName = doctor?.fullName || assignment?.doctorName || '';
            const code = (patient.patientCode || '').trim().toUpperCase();
            return (
              <button
                key={code || patient.patientName}
                type="button"
                className="pmap-row"
                onClick={() => setSelectedCode(code)}
              >
                <div className="pmap-row-patient">
                  <div className="pmap-row-avatar">
                    <User size={16} />
                  </div>
                  <div className="pmap-row-name-wrap">
                    <strong>{patient.patientName}</strong>
                    <span>{patient.patientCode}</span>
                  </div>
                </div>

                <div className="pmap-row-info">
                  <span>{Math.round(patient.age)}y • {patient.gender}</span>
                  <span>{patient.conditionCount} cond</span>
                  <span>{patient.medicationCount} meds</span>
                  <span>{patient.previousInpatients} inpatient</span>
                </div>

                <div className="pmap-row-right">
                  <span className={`risk-badge ${patient.riskLevel || 'LOW'}`}>
                    {Number(patient.riskScore || 0).toFixed(1)} {patient.riskLevel}
                  </span>
                  {!loadingMap && (
                    <span className={`pmap-doc-tag ${docName ? 'assigned' : 'none'}`}>
                      <Stethoscope size={12} />
                      {docName || 'Unassigned'}
                    </span>
                  )}
                  <ChevronRight size={17} className="pmap-row-chevron" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
