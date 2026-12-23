import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  FileText,
  FolderOpen,
  HeartPulse,
  Hospital,
  LayoutGrid,
  LineChart,
  Lock,
  Pill,
  Plus,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {
  addCareNote,
  addPatientDocument,
  deleteCareNote,
  deletePatientDocument,
  fetchAccessibleMedicalPatients,
  fetchPatientInsurancePolicies,
  fetchPatientProfile,
  generateClinicalHandoff,
  toggleCareNote,
} from '../api/risklensApi';
import LongitudinalMedicalHistory from './LongitudinalMedicalHistory';

function ProfileGauge({ score, riskLevel }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const offset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    riskLevel === 'HIGH'
      ? '#dc2626'
      : riskLevel === 'MODERATE'
      ? '#f59e0b'
      : '#16a34a';

  return (
    <div className="mini-gauge-wrap">
      <svg width="112" height="112" viewBox="0 0 112 112">
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="10"
        />
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 56 56)"
        />
      </svg>
      <div className="mini-gauge-center">
        <span className="mini-gauge-num" style={{ color: strokeColor }}>
          {clamped.toFixed(1)}
        </span>
        <span className="mini-gauge-cap">/ 100</span>
      </div>
    </div>
  );
}

function MiniTrendChart({ timeline }) {
  if (!timeline || timeline.length === 0) return null;
  const w = 390;
  const h = 165;
  const padL = 32;
  const padR = 20;
  const padT = 24;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const pts = timeline.map((pt, i) => {
    const x =
      timeline.length === 1
        ? padL + plotW / 2
        : padL + (i / (timeline.length - 1)) * plotW;
    const y =
      padT + ((100 - Math.max(0, Math.min(100, pt.riskScore))) / 100) * plotH;
    return { ...pt, x, y };
  });

  const poly = pts.map((p) => `${p.x},${p.y}`).join(' ');
  const area =
    pts.length > 1
      ? `M ${pts[0].x},${padT + plotH} ` +
        pts.map((p) => `L ${p.x},${p.y}`).join(' ') +
        ` L ${pts[pts.length - 1].x},${padT + plotH} Z`
      : '';

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="trend-svg">
      <defs>
        <linearGradient id="p360Grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#16a34a" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#16a34a" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0, 50, 100].map((v) => {
        const gy = padT + ((100 - v) / 100) * plotH;
        return (
          <g key={v}>
            <line
              x1={padL}
              x2={padL + plotW}
              y1={gy}
              y2={gy}
              stroke="#e2e8f0"
              strokeDasharray="3 3"
            />
            <text x={padL - 6} y={gy + 4} fontSize="10" textAnchor="end" fill="#64748b">
              {v}
            </text>
          </g>
        );
      })}
      {area && <path d={area} fill="url(#p360Grad)" />}
      {pts.length > 1 && (
        <polyline
          fill="none"
          stroke="#0f766e"
          strokeWidth="2.6"
          points={poly}
          strokeLinecap="round"
        />
      )}
      {pts.map((p) => {
        const dotColor =
          p.riskLevel === 'HIGH'
            ? '#dc2626'
            : p.riskLevel === 'MODERATE'
            ? '#f59e0b'
            : '#16a34a';
        const dStr = new Date(p.assessedAt).toLocaleDateString(undefined, {
          month: 'short',
          day: '2-digit',
        });
        return (
          <g key={p.id}>
            <circle cx={p.x} cy={p.y} r="4.5" fill={dotColor} stroke="#fff" strokeWidth="1.5" />
            <text x={p.x} y={p.y - 9} textAnchor="middle" fontSize="10" fontWeight="700" fill="#0f172a">
              {p.riskScore.toFixed(1)}
            </text>
            <text x={p.x} y={padT + plotH + 16} textAnchor="middle" fontSize="9.5" fill="#64748b">
              {dStr}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const SUBTABS = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'assessments', label: 'Assessments', icon: ClipboardList },
  { id: 'medical', label: 'Medical History', icon: Hospital },
  { id: 'medications', label: 'Medications', icon: Pill },
  { id: 'careplan', label: 'Care Plan', icon: Calendar },
  { id: 'documents', label: 'Documents', icon: FolderOpen },
];

export default function PatientProfile360({
  patients,
  patientCode,
  perms,
  activeActor,
  onSelectPatientCode,
  onBackToPatients,
  onNewAssessmentForPatient,
  onInspectAssessment,
  onOpenRecommendations,
}) {
  const canDeleteRecord = perms ? Boolean(perms.PATIENT_RECORD_DELETE) : true;
  const canWriteCare = perms ? Boolean(perms.PATIENT_CARE_WRITE) : true;
  const isDoctor = activeActor?.role === 'DOCTOR';
  const [subTab, setSubTab] = useState('overview');
  const [profile, setProfile] = useState(null);
  const [insurancePolicies, setInsurancePolicies] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [authorizedPatients, setAuthorizedPatients] = useState([]);
  const [authLoaded, setAuthLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setAuthLoaded(false);
    fetchAccessibleMedicalPatients()
      .then((list) => {
        if (cancelled) return;
        const rows = Array.isArray(list) ? list : [];
        setAuthorizedPatients(rows);
        setAuthLoaded(true);
        if (
          isDoctor &&
          rows.length > 0 &&
          (!patientCode || !rows.some((r) => r.patientCode === patientCode))
        ) {
          onSelectPatientCode(rows[0].patientCode);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAuthorizedPatients([]);
          setAuthLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeActor?.role, activeActor?.fullName]);

  // Care note form state
  const [noteType, setNoteType] = useState('FOLLOW_UP');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteDetails, setNoteDetails] = useState('');
  const [noteDueDate, setNoteDueDate] = useState('');

  // Document form state
  const [docName, setDocName] = useState('');
  const [docType, setDocType] = useState('Clinical Summary');
  const [docSummary, setDocSummary] = useState('');
  const [docSize, setDocSize] = useState('Clinical Note');

  const [handoffLang, setHandoffLang] = useState('en-US');
  const [handoffLoading, setHandoffLoading] = useState(false);
  const [handoffData, setHandoffData] = useState(null);
  const [handoffCopied, setHandoffCopied] = useState(false);

  async function loadProfile(code) {
    if (!code) {
      setProfile(null);
      setInsurancePolicies([]);
      return;
    }
    setLoading(true);
    setErr('');
    setHandoffData(null);
    try {
      const [data, policies] = await Promise.all([
        fetchPatientProfile(code),
        fetchPatientInsurancePolicies(code).catch(() => []),
      ]);
      setProfile(data);
      setInsurancePolicies(Array.isArray(policies) ? policies : []);
    } catch (e) {
      setErr(e.message || 'Unable to load patient 360° profile.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfile(patientCode);
  }, [patientCode]);

  async function handleAddNote(e, forcedType = null) {
    e.preventDefault();
    if (!profile || !noteTitle.trim()) return;
    try {
      await addCareNote(profile.patientCode, {
        noteType: forcedType || noteType,
        title: noteTitle,
        details: noteDetails,
        dueDate: noteDueDate,
      });
      setNoteTitle('');
      setNoteDetails('');
      setNoteDueDate('');
      await loadProfile(profile.patientCode);
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function handleToggleNote(noteId) {
    if (!profile) return;
    try {
      await toggleCareNote(profile.patientCode, noteId);
      await loadProfile(profile.patientCode);
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleDeleteNote(noteId) {
    if (!profile) return;
    try {
      await deleteCareNote(profile.patientCode, noteId);
      await loadProfile(profile.patientCode);
    } catch (e) {
      setErr(e.message);
    }
  }

  function handleFilePick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocName(file.name);
    setDocSize(`${Math.max(1, Math.round(file.size / 1024))} KB`);
  }

  async function handleAddDoc(e) {
    e.preventDefault();
    if (!profile || !docName.trim()) return;
    try {
      await addPatientDocument(profile.patientCode, {
        documentName: docName,
        documentType: docType,
        summary: docSummary,
        fileSizeLabel: docSize,
      });
      setDocName('');
      setDocSummary('');
      setDocSize('Clinical Note');
      await loadProfile(profile.patientCode);
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function handleDeleteDoc(docId) {
    if (!profile) return;
    try {
      await deletePatientDocument(profile.patientCode, docId);
      await loadProfile(profile.patientCode);
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleGenerateHandoff(langOverride) {
    if (!profile) return;
    const targetLang = typeof langOverride === 'string' ? langOverride : handoffLang;
    setHandoffLoading(true);
    setErr('');
    try {
      const data = await generateClinicalHandoff(profile.patientCode, targetLang);
      setHandoffData(data);
    } catch (e) {
      setErr(e.message || 'Failed to generate AI SBAR handoff.');
    } finally {
      setHandoffLoading(false);
    }
  }

  async function handleSaveHandoffToCarePlan() {
    if (!profile || !handoffData || !canWriteCare) return;
    try {
      const details = [
        `S: ${handoffData.situation}`,
        `B: ${handoffData.background}`,
        `A: ${handoffData.assessment}`,
        `R: ${handoffData.recommendation}`,
      ].join(' | ');
      await addCareNote(profile.patientCode, {
        noteType: 'CARE_PLAN',
        title: `AI SBAR Handoff (${new Date().toLocaleDateString()})`,
        details,
        dueDate: '',
      });
      await loadProfile(profile.patientCode);
    } catch (e) {
      setErr(e.message || 'Unable to save handoff to care plan.');
    }
  }

  function handleCopyHandoff() {
    if (!handoffData || !profile) return;
    const text = [
      `RiskLens SBAR Clinical Handoff — ${profile.patientName} (${profile.patientCode})`,
      `Situation: ${handoffData.situation}`,
      `Background: ${handoffData.background}`,
      `Assessment: ${handoffData.assessment}`,
      `Recommendation: ${handoffData.recommendation}`,
      `Watchlist: ${(handoffData.watchlist || []).join('; ')}`,
      `Patient Summary: ${handoffData.patient_friendly_summary}`,
    ].join('\n\n');
    navigator.clipboard?.writeText(text).then(() => {
      setHandoffCopied(true);
      setTimeout(() => setHandoffCopied(false), 1800);
    }).catch(() => null);
  }

  if (isDoctor && authLoaded && authorizedPatients.length === 0) {
    return (
      <section className="card" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px', color: '#0f766e' }}>
          <Lock size={19} />
          <h3 style={{ margin: 0, fontSize: '1.05rem' }}>No Assigned Patients Yet</h3>
        </div>
        <p style={{ margin: 0, fontSize: '0.88rem', color: '#475569' }}>
          For patient privacy, <strong>{activeActor?.fullName}</strong> can only view 360° profiles for assigned patients.
          Once you accept a patient&apos;s request (or an Admin assigns a patient to you), their profile will appear here automatically.
        </p>
      </section>
    );
  }

  if (isDoctor && (!authLoaded || (patientCode && !authorizedPatients.some((p) => p.patientCode === patientCode)))) {
    return (
      <section className="card">
        <div className="trend-empty-inline">Loading your assigned patients...</div>
      </section>
    );
  }

  if (!patientCode) {
    return (
      <section className="card">
        <div className="trend-empty-inline">
          No patient records found yet. Create an assessment or select a patient
          in Assessment History to open their 360° Profile.
        </div>
      </section>
    );
  }

  if (loading && !profile) {
    return (
      <section className="card">
        <div className="trend-empty-inline">Loading Patient 360° Profile...</div>
      </section>
    );
  }

  if (!profile) {
    const fallbackAuth = authorizedPatients.find((p) => p.patientCode === patientCode);
    if (isDoctor && fallbackAuth) {
      return (
        <div className="p360-shell">
          <div className="p360-action-bar">
            <div className="p360-action-left">
              <button type="button" className="preset-btn" onClick={onBackToPatients}>
                <ArrowLeft size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.3rem' }} />
                Back to Patients
              </button>
              <select
                className="rec-patient-select"
                value={patientCode}
                onChange={(e) => onSelectPatientCode(e.target.value)}
              >
                {authorizedPatients.map((p) => (
                  <option key={p.patientCode} value={p.patientCode}>
                    {p.patientName} ({p.patientCode})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <section className="card" style={{ padding: '20px' }}>
            <h3 style={{ margin: '0 0 6px' }}>{fallbackAuth.patientName} ({fallbackAuth.patientCode})</h3>
            <p style={{ margin: '0 0 14px', fontSize: '0.86rem', color: '#64748b' }}>
              This patient is assigned to you. No LightGBM risk assessment has been recorded yet — you can view/update their Longitudinal Medical History below or run a new assessment.
            </p>
            <LongitudinalMedicalHistory
              patientCode={fallbackAuth.patientCode}
              activeActor={activeActor}
            />
          </section>
        </div>
      );
    }
    return (
      <section className="card">
        {err && <div className="alert-banner">{err}</div>}
      </section>
    );
  }

  const latest = profile.latestAssessment;
  const drivers = (latest.riskDrivers || []).slice(0, 5);
  const maxAbs = Math.max(0.05, ...drivers.map((d) => Math.abs(d.contribution)));
  const recs = (latest.structuredRecommendations || []).slice(0, 4);

  const conditionNotes = profile.careNotes.filter((n) => n.noteType === 'CONDITION');
  const medNotes = profile.careNotes.filter((n) => n.noteType === 'MEDICATION');
  const carePlanNotes = profile.careNotes.filter(
    (n) => n.noteType === 'CARE_PLAN' || n.noteType === 'FOLLOW_UP'
  );
  const dropdownPatients = isDoctor ? authorizedPatients : patients;

  return (
    <div className="p360-shell">
      {err && <div className="alert-banner">{err}</div>}

      {/* Top Action Strip */}
      <div className="p360-action-bar">
        <div className="p360-action-left">
          <button type="button" className="preset-btn" onClick={onBackToPatients}>
            <ArrowLeft size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.3rem' }} />
            Back to Patients
          </button>
          {dropdownPatients.length > 0 && (
            <select
              aria-label="Switch patient profile"
              className="rec-patient-select"
              value={profile.patientCode}
              onChange={(e) => onSelectPatientCode(e.target.value)}
            >
              {dropdownPatients.map((p) => (
                <option key={p.patientCode} value={p.patientCode}>
                  {p.patientName} ({p.patientCode})
                </option>
              ))}
            </select>
          )}
        </div>

        <button
          type="button"
          className="new-assess-btn"
          onClick={() => onNewAssessmentForPatient(profile)}
        >
          <Plus size={15} />
          New Assessment
        </button>
      </div>

      {/* Patient Overview Banner */}
      <section className="card p360-banner">
        <div className="p360-identity">
          <div className="p360-avatar">
            <User size={26} />
          </div>
          <div>
            <h2>{profile.patientName}</h2>
            <div className="p360-id-sub">
              Patient ID: <strong>{profile.patientCode}</strong>
            </div>
            <div className="p360-id-sub">
              {profile.age} Years • {profile.gender === 'F' ? 'Female' : 'Male'}
            </div>
          </div>
        </div>

        <div className="p360-banner-meta">
          <div className="p360-meta-item">
            <HeartPulse size={18} color="#0f766e" />
            <div>
              <span>Active Conditions</span>
              <strong>{latest.conditionCount} Documented</strong>
            </div>
          </div>
          <div className="p360-meta-item">
            <Pill size={18} color="#0f766e" />
            <div>
              <span>Active Medications</span>
              <strong>{latest.medicationCount} Medications</strong>
            </div>
          </div>
          <div className="p360-meta-item">
            <Calendar size={18} color="#0f766e" />
            <div>
              <span>Last Visit</span>
              <strong>
                {new Date(latest.createdAt).toLocaleDateString()} ({latest.daysSinceLastVisit}d gap)
              </strong>
            </div>
          </div>
          <div className="p360-meta-risk">
            <span>Risk Level</span>
            <span className={`risk-badge ${latest.riskLevel}`}>{latest.riskLevel}</span>
          </div>
        </div>
      </section>

      {/* 6 Sub-Tabs */}
      <nav className="p360-subtabs" aria-label="Patient 360 sections">
        {SUBTABS.map((t) => {
          const Icon = t.icon;
          const dynamicLabel =
            t.id === 'medical'
              ? isDoctor
                ? 'Longitudinal Medical History'
                : 'Medical History'
              : t.label;
          return (
            <button
              key={t.id}
              type="button"
              className={`p360-subtab ${subTab === t.id ? 'active' : ''}`}
              onClick={() => setSubTab(t.id)}
            >
              <Icon size={15} />
              {dynamicLabel}
            </button>
          );
        })}
      </nav>

      {/* TAB 1: OVERVIEW (6-Card Bento Grid + AI SBAR Handoff) */}
      {subTab === 'overview' && (
        <>
          <section className="card ai-sbar-card">
            <div className="card-header" style={{ marginBottom: '0.65rem' }}>
              <div>
                <h3 className="card-title">
                  <Sparkles size={18} color="#0f766e" />
                  AI Clinical SBAR Handoff &amp; Patient Brief
                </h3>
                <p className="whatif-helper" style={{ margin: '0.2rem 0 0' }}>
                  Synthesizes LightGBM risk, TreeSHAP drivers, care notes &amp; documents via NVIDIA NIM.
                </p>
              </div>
              <div className="ai-sbar-controls">
                <select
                  aria-label="Patient summary language"
                  value={handoffLang}
                  onChange={(e) => {
                    const nextLang = e.target.value;
                    setHandoffLang(nextLang);
                    if (handoffData) {
                      handleGenerateHandoff(nextLang);
                    }
                  }}
                >
                  <option value="en-US">English Summary</option>
                  <option value="ta-IN">தமிழ் (Tamil) Summary</option>
                  <option value="hi-IN">हिन्दी (Hindi) Summary</option>
                </select>
                <button
                  type="button"
                  className="new-assess-btn"
                  disabled={handoffLoading}
                  onClick={() => handleGenerateHandoff(handoffLang)}
                >
                  <Sparkles size={14} />
                  {handoffLoading ? 'Generating...' : handoffData ? 'Regenerate Brief' : 'Generate AI Handoff'}
                </button>
              </div>
            </div>

            {handoffData && (
              <div className="ai-sbar-body">
                <div className="ai-sbar-grid">
                  <div className="ai-sbar-cell">
                    <span className="ai-sbar-tag">
                      {handoffLang === 'ta-IN'
                        ? 'S — நிலை (Situation)'
                        : handoffLang === 'hi-IN'
                        ? 'S — स्थिति (Situation)'
                        : 'S — Situation'}
                    </span>
                    <p>{handoffData.situation}</p>
                  </div>
                  <div className="ai-sbar-cell">
                    <span className="ai-sbar-tag">
                      {handoffLang === 'ta-IN'
                        ? 'B — பின்னணி (Background)'
                        : handoffLang === 'hi-IN'
                        ? 'B — पृष्ठभूमि (Background)'
                        : 'B — Background'}
                    </span>
                    <p>{handoffData.background}</p>
                  </div>
                  <div className="ai-sbar-cell">
                    <span className="ai-sbar-tag">
                      {handoffLang === 'ta-IN'
                        ? 'A — மதிப்பீடு (SHAP Assessment)'
                        : handoffLang === 'hi-IN'
                        ? 'A — आकलन (SHAP Assessment)'
                        : 'A — Assessment (SHAP)'}
                    </span>
                    <p>{handoffData.assessment}</p>
                  </div>
                  <div className="ai-sbar-cell">
                    <span className="ai-sbar-tag">
                      {handoffLang === 'ta-IN'
                        ? 'R — பரிந்துரை (Recommendation)'
                        : handoffLang === 'hi-IN'
                        ? 'R — सिफारिश (Recommendation)'
                        : 'R — Recommendation'}
                    </span>
                    <p>{handoffData.recommendation}</p>
                  </div>
                </div>

                {handoffData.watchlist?.length > 0 && (
                  <div className="ai-sbar-watchlist">
                    <strong>
                      {handoffLang === 'ta-IN'
                        ? 'கவனிக்க வேண்டிய எச்சரிக்கைகள் (Red-Flag Watchlist):'
                        : handoffLang === 'hi-IN'
                        ? 'चेतावनी बिंदु (Red-Flag Watchlist):'
                        : 'Red-Flag Watchlist:'}
                    </strong>
                    <ul>
                      {handoffData.watchlist.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="ai-sbar-patient-box">
                  <div className="ai-sbar-patient-head">
                    <strong>
                      {handoffLang === 'ta-IN'
                        ? 'நோயாளிக்கான எளிய சுருக்கம் (Patient Summary)'
                        : handoffLang === 'hi-IN'
                        ? 'रोगी के लिए सरल सारांश (Patient Summary)'
                        : 'Patient-Friendly Take-Home Summary'}
                    </strong>
                    <span className="field-tag">{handoffData.engine_source}</span>
                  </div>
                  <p>{handoffData.patient_friendly_summary}</p>
                </div>

                <div className="ai-sbar-actions">
                  <button type="button" className="preset-btn" onClick={handleCopyHandoff}>
                    <Copy size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }} />
                    {handoffCopied ? 'Copied!' : 'Copy SBAR & Summary'}
                  </button>
                  <button
                    type="button"
                    className="preset-btn"
                    disabled={!canWriteCare}
                    title={canWriteCare ? 'Save as Care Plan note' : 'Restricted: requires PATIENT_CARE_WRITE'}
                    onClick={handleSaveHandoffToCarePlan}
                  >
                    <Plus size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }} />
                    Save Handoff to Care Plan
                  </button>
                </div>
              </div>
            )}
          </section>

          <div className="p360-bento-grid">
          {/* Card 1: Current Risk Assessment */}
          <div className="card p360-bento-card">
            <h3 className="card-title">
              <BarChart3 size={17} color="#0f766e" />
              Current Risk Assessment
            </h3>
            <div className="rec-gauge-panel" style={{ marginTop: '0.85rem' }}>
              <ProfileGauge score={latest.riskScore} riskLevel={latest.riskLevel} />
              <div className="rec-gauge-meta">
                <span className={`risk-badge ${latest.riskLevel}`}>
                  {latest.riskLevel} RISK
                </span>
                <div className="rec-kv-row">
                  <span>Model Probability</span>
                  <strong>{(latest.riskProbability * 100).toFixed(2)}%</strong>
                </div>
                <div className="rec-kv-row">
                  <span>Assessed On</span>
                  <strong>{new Date(latest.createdAt).toLocaleDateString()}</strong>
                </div>
                <button
                  type="button"
                  className="preset-btn"
                  style={{ marginTop: '0.25rem' }}
                  onClick={() => onInspectAssessment(latest)}
                >
                  View Full Assessment →
                </button>
              </div>
            </div>
          </div>

          {/* Card 2: Risk Trend Over Time */}
          <div className="card p360-bento-card">
            <h3 className="card-title">
              <LineChart size={17} color="#0f766e" />
              Risk Trend Over Time
            </h3>
            <div style={{ marginTop: '0.65rem' }}>
              <MiniTrendChart timeline={profile.trend?.timeline || []} />
            </div>
            <div className="whatif-helper" style={{ marginBottom: 0 }}>
              {profile.trend?.alertReason}
            </div>
          </div>

          {/* Card 3: Key Details */}
          <div className="card p360-bento-card">
            <h3 className="card-title">
              <User size={17} color="#0f766e" />
              Key Details
            </h3>
            <div className="p360-kv-list">
              <div>
                <span>Age</span>
                <strong>{profile.age} Years</strong>
              </div>
              <div>
                <span>Gender</span>
                <strong>{profile.gender === 'F' ? 'Female' : 'Male'}</strong>
              </div>
              <div>
                <span>Total Visits</span>
                <strong>{profile.totalVisitsReported}</strong>
              </div>
              <div>
                <span>Inpatient Stays</span>
                <strong>{profile.totalInpatientStaysReported}</strong>
              </div>
              <div>
                <span>Days Since Last Visit</span>
                <strong>{latest.daysSinceLastVisit} days</strong>
              </div>
            </div>
          </div>

          {/* Card 4: Top Risk Drivers (SHAP) */}
          <div className="card p360-bento-card">
            <h3 className="card-title">
              <BarChart3 size={17} color="#0f766e" />
              Top Risk Drivers (SHAP)
            </h3>
            <div className="rec-shap-bars" style={{ marginTop: '0.85rem' }}>
              {drivers.map((d) => {
                const w = Math.min(100, Math.max(4, Math.round((Math.abs(d.contribution) / maxAbs) * 100)));
                const cls = d.contribution > 0.001 ? 'pos' : d.contribution < -0.001 ? 'neg' : 'neu';
                return (
                  <div key={d.feature} className="rec-shap-row">
                    <span className="rec-shap-label">{d.label}</span>
                    <div className="rec-shap-track">
                      <div className={`rec-shap-fill ${cls}`} style={{ width: `${w}%` }} />
                    </div>
                    <span className="rec-shap-val">
                      {d.contribution > 0 ? '+' : ''}
                      {d.contribution.toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="rec-shap-legend">
              <span><span className="rec-leg-swatch pos" /> Increases risk</span>
              <span><span className="rec-leg-swatch neg" /> Decreases risk</span>
            </div>
          </div>

          {/* Card 5: Clinical Recommendations */}
          <div className="card p360-bento-card">
            <div className="card-header" style={{ marginBottom: '0.65rem' }}>
              <h3 className="card-title">
                <Stethoscope size={17} color="#0f766e" />
                Clinical Recommendations
              </h3>
              <button
                type="button"
                className="preset-btn"
                onClick={() => onOpenRecommendations(latest)}
              >
                Open Engine <ArrowRight size={13} style={{ verticalAlign: 'middle' }} />
              </button>
            </div>
            <div className="p360-mini-recs">
              {recs.map((r) => (
                <div key={r.id} className={`p360-mini-rec prio-${r.priority}`}>
                  <div>
                    <strong>{r.title}</strong>
                    <p>{r.description}</p>
                  </div>
                  <span className={`rec-prio-pill prio-${r.priority}`}>
                    {r.priority}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Card 6: Recent Activity */}
          <div className="card p360-bento-card">
            <h3 className="card-title">
              <Clock size={17} color="#0f766e" />
              Recent Activity
            </h3>
            <div className="p360-timeline" style={{ marginTop: '0.85rem' }}>
              {profile.recentActivity.slice(0, 5).map((act) => (
                <div key={act.id} className="p360-timeline-item">
                  <span className="p360-timeline-dot" />
                  <div>
                    <div className="p360-timeline-date">
                      {new Date(act.timestamp).toLocaleDateString()}
                    </div>
                    <strong>{act.title}</strong>
                    <div className="p360-timeline-desc">{act.description}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Card 7: Insurance Policy Details */}
          <div className="card p360-bento-card" style={{ gridColumn: '1 / -1' }}>
            <h3 className="card-title">
              <ShieldCheck size={17} color="#0f766e" />
              Insurance Policy Details ({insurancePolicies.length})
            </h3>
            {insurancePolicies.length === 0 ? (
              <p style={{ margin: '0.75rem 0 0', fontSize: '0.84rem', color: '#64748b' }}>
                No insurance policy details submitted by this patient yet.
              </p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '12px', marginTop: '0.85rem' }}>
                {insurancePolicies.map((pol) => (
                  <div
                    key={pol.id}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '12px 14px',
                      background: '#f8fafc',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>{pol.providerName}</strong>
                      <span className="risk-badge LOW" style={{ fontSize: '0.7rem' }}>{pol.status || 'ACTIVE'}</span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#0f766e', fontWeight: 600 }}>
                      Policy #: {pol.policyNumber}
                    </div>
                    {pol.planName && <div style={{ fontSize: '0.78rem', color: '#334155' }}>Plan: {pol.planName}</div>}
                    <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                      Type: {pol.coverageType || 'Individual'}
                      {pol.coverageAmount ? ` • Coverage: ${pol.coverageAmount}` : ''}
                    </div>
                    {pol.policyHolderName && (
                      <div style={{ fontSize: '0.76rem', color: '#475569' }}>Holder: {pol.policyHolderName}</div>
                    )}
                    {(pol.validFrom || pol.validUntil) && (
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                        Validity: {pol.validFrom || '—'} to {pol.validUntil || '—'}
                      </div>
                    )}
                    {pol.tpaOrGroupId && (
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>TPA / Group ID: {pol.tpaOrGroupId}</div>
                    )}
                    {pol.notes && (
                      <div style={{ fontSize: '0.76rem', color: '#64748b' }}>Notes: {pol.notes}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        </>
      )}

      {/* TAB 2: ASSESSMENTS */}
      {subTab === 'assessments' && (
        <section className="card">
          <h3 className="card-title" style={{ marginBottom: '0.85rem' }}>
            <ClipboardList size={18} color="#0f766e" />
            Previous Assessments ({profile.assessments.length})
          </h3>
          <div className="table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Visits</th>
                  <th>Inpatients</th>
                  <th>Conditions</th>
                  <th>Medications</th>
                  <th>Days Gap</th>
                  <th>Score</th>
                  <th>Tier</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {profile.assessments.map((a) => (
                  <tr key={a.id} onClick={() => onInspectAssessment(a)}>
                    <td>{new Date(a.createdAt).toLocaleString()}</td>
                    <td>{a.previousVisits}</td>
                    <td>{a.previousInpatients}</td>
                    <td>{a.conditionCount}</td>
                    <td>{a.medicationCount}</td>
                    <td>{a.daysSinceLastVisit}d</td>
                    <td><strong>{a.riskScore.toFixed(1)}</strong></td>
                    <td><span className={`risk-badge ${a.riskLevel}`}>{a.riskLevel}</span></td>
                    <td>
                      <button type="button" className="preset-btn">Inspect</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: LONGITUDINAL MEDICAL HISTORY */}
      {subTab === 'medical' && (
        <LongitudinalMedicalHistory
          patientCode={profile.patientCode}
          activeActor={activeActor}
        />
      )}

      {/* TAB 4: MEDICATIONS */}
      {subTab === 'medications' && (
        <div className="p360-two-col">
          <section className="card">
            <h3 className="card-title" style={{ marginBottom: '0.85rem' }}>
              <Pill size={18} color="#0f766e" />
              Medication Profile & History
            </h3>
            <div className="p360-kv-list">
              <div><span>Current Active Medications</span><strong>{latest.medicationCount}</strong></div>
              <div><span>SHAP Medication Impact</span><strong>{(latest.riskDrivers || []).find((d) => d.feature === 'MEDICATION_COUNT')?.contribution?.toFixed(3) ?? '0.000'}</strong></div>
            </div>
            <div className="section-heading">Logged Medication Entries ({medNotes.length})</div>
            {medNotes.length === 0 ? (
              <div className="trend-empty-inline">No medication entries logged yet.</div>
            ) : (
              <div className="p360-notes-list">
                {medNotes.map((n) => (
                  <div key={n.id} className="p360-note-item">
                    <div>
                      <strong>{n.title}</strong>
                      {n.details && <p>{n.details}</p>}
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={!canDeleteRecord}
                      title={
                        canDeleteRecord
                          ? 'Delete record'
                          : 'Restricted: requires ADMIN or DOCTOR role'
                      }
                      onClick={() => handleDeleteNote(n.id)}
                    >
                      {canDeleteRecord ? <Trash2 size={14} /> : <Lock size={13} />}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h3 className="card-title" style={{ marginBottom: '0.85rem' }}>
              Log Medication Record
            </h3>
            <form onSubmit={(e) => handleAddNote(e, 'MEDICATION')} className="p360-form">
              <input
                placeholder="Medication name & dosage (e.g. Metformin 500mg BID)"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                required
              />
              <textarea
                rows={3}
                placeholder="Prescriber notes, adherence, or reconciliation remarks..."
                value={noteDetails}
                onChange={(e) => setNoteDetails(e.target.value)}
              />
              <button type="submit" className="submit-btn">Save Medication Entry</button>
            </form>
          </section>
        </div>
      )}

      {/* TAB 5: CARE PLAN & FOLLOW-UPS */}
      {subTab === 'careplan' && (
        <div className="p360-two-col">
          <section className="card">
            <h3 className="card-title" style={{ marginBottom: '0.85rem' }}>
              <Activity size={18} color="#0f766e" />
              Follow-up & Care Plan Records ({carePlanNotes.length})
            </h3>
            {carePlanNotes.length === 0 ? (
              <div className="trend-empty-inline">
                No follow-up tasks scheduled yet. Add one on the right to save it to MySQL.
              </div>
            ) : (
              <div className="p360-notes-list">
                {carePlanNotes.map((n) => (
                  <div key={n.id} className="p360-note-item">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <strong>{n.title}</strong>
                        <span className={`risk-badge ${n.status === 'COMPLETED' ? 'LOW' : 'MODERATE'}`}>
                          {n.status}
                        </span>
                      </div>
                      {n.details && <p>{n.details}</p>}
                      {n.dueDate && <span className="field-tag">Due: {n.dueDate}</span>}
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        className="preset-btn"
                        disabled={!canWriteCare}
                        onClick={() => handleToggleNote(n.id)}
                      >
                        <CheckCircle2 size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.2rem' }} />
                        {n.status === 'COMPLETED' ? 'Reopen' : 'Done'}
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={!canDeleteRecord}
                        title={
                          canDeleteRecord
                            ? 'Delete care plan item'
                            : 'Restricted: requires ADMIN or DOCTOR role'
                        }
                        onClick={() => handleDeleteNote(n.id)}
                      >
                        {canDeleteRecord ? <Trash2 size={14} /> : <Lock size={13} />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h3 className="card-title" style={{ marginBottom: '0.85rem' }}>
              Schedule Follow-up / Care Plan Task
            </h3>
            <form onSubmit={(e) => handleAddNote(e, noteType)} className="p360-form">
              <select value={noteType} onChange={(e) => setNoteType(e.target.value)}>
                <option value="FOLLOW_UP">Follow-up Visit</option>
                <option value="CARE_PLAN">Care Plan Action</option>
              </select>
              <input
                placeholder="Task title (e.g. Cardiology follow-up & HbA1c lab)"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                required
              />
              <input
                type="date"
                value={noteDueDate}
                onChange={(e) => setNoteDueDate(e.target.value)}
              />
              <textarea
                rows={3}
                placeholder="Care coordinator instructions..."
                value={noteDetails}
                onChange={(e) => setNoteDetails(e.target.value)}
              />
              <button type="submit" className="submit-btn">Save Care Plan Record</button>
            </form>
          </section>
        </div>
      )}

      {/* TAB 6: DOCUMENTS */}
      {subTab === 'documents' && (
        <div className="p360-two-col">
          <section className="card">
            <h3 className="card-title" style={{ marginBottom: '0.85rem' }}>
              <FileText size={18} color="#0f766e" />
              Patient Documents ({profile.documents.length})
            </h3>
            {profile.documents.length === 0 ? (
              <div className="trend-empty-inline">
                No documents attached yet. Add a discharge summary, lab report, or PDF record on the right.
              </div>
            ) : (
              <div className="p360-notes-list">
                {profile.documents.map((d) => (
                  <div key={d.id} className="p360-note-item">
                    <div>
                      <strong>{d.documentName}</strong>
                      <div className="field-tag">
                        {d.documentType} • {d.fileSizeLabel} • {new Date(d.uploadedAt).toLocaleDateString()}
                      </div>
                      {d.summary && <p>{d.summary}</p>}
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={!canDeleteRecord}
                      title={
                        canDeleteRecord
                          ? 'Delete document'
                          : 'Restricted: requires ADMIN or DOCTOR role'
                      }
                      onClick={() => handleDeleteDoc(d.id)}
                    >
                      {canDeleteRecord ? <Trash2 size={14} /> : <Lock size={13} />}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <h3 className="card-title" style={{ marginBottom: '0.85rem' }}>
              <Upload size={18} color="#0f766e" />
              Add Patient Document
            </h3>
            <form onSubmit={handleAddDoc} className="p360-form">
              <input type="file" onChange={handleFilePick} />
              <input
                placeholder="Document title (e.g. Discharge_Summary_Dec2026.pdf)"
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                required
              />
              <select value={docType} onChange={(e) => setDocType(e.target.value)}>
                <option value="Clinical Summary">Clinical Summary</option>
                <option value="Lab Report">Lab Report</option>
                <option value="Discharge Summary">Discharge Summary</option>
                <option value="Medication List">Medication List</option>
              </select>
              <textarea
                rows={3}
                placeholder="Document summary or key clinical findings..."
                value={docSummary}
                onChange={(e) => setDocSummary(e.target.value)}
              />
              <button type="submit" className="submit-btn">Save Document Record</button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
