import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  FileText,
  Filter,
  HeartPulse,
  Hospital,
  Lock,
  MessageSquarePlus,
  Pill,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import {
  addMedicalCondition,
  addMedicalEvent,
  askSafeMedicationAdvisor,
  fetchLongitudinalHistory,
  reviewMedicalAmendment,
  submitMedicalAmendment,
  updateMedicalCondition,
} from '../api/risklensApi';

function StatusBadge({ status }) {
  const up = String(status || 'ACTIVE').toUpperCase();
  const cls =
    up === 'ACTIVE'
      ? 'lmh-status-active'
      : up === 'IN_REMISSION'
      ? 'lmh-status-remission'
      : up === 'RESOLVED'
      ? 'lmh-status-resolved'
      : 'lmh-status-historical';
  return <span className={`lmh-status-pill ${cls}`}>{up.replace('_', ' ')}</span>;
}

function SeverityPill({ severity }) {
  const s = String(severity || 'MODERATE').toUpperCase();
  const cls =
    s === 'CRITICAL' || s === 'HIGH'
      ? 'HIGH'
      : s === 'MODERATE'
      ? 'MODERATE'
      : 'LOW';
  return <span className={`risk-badge ${cls}`}>{s}</span>;
}

export default function LongitudinalMedicalHistory({ patientCode, activeActor }) {
  const role = activeActor?.role || 'PATIENT';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Search & Filters
  const [yearFilter, setYearFilter] = useState('');
  const [conditionFilter, setConditionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionTab, setSectionTab] = useState('timeline'); // timeline | medications | hospitalizations | complications | notes | reports | amendments

  // AI Safe Medication Advisor (for new disease vs past medical history)
  const [advCondition, setAdvCondition] = useState('');
  const [advExtraHistory, setAdvExtraHistory] = useState('');
  const [advExtraAllergies, setAdvExtraAllergies] = useState('');
  const [advQuestion, setAdvQuestion] = useState('');
  const [advLoading, setAdvLoading] = useState(false);
  const [advError, setAdvError] = useState('');
  const [advResult, setAdvResult] = useState(null);

  async function handleAskSafeMeds(e) {
    if (e) e.preventDefault();
    if (!advCondition.trim() && !advQuestion.trim()) {
      setAdvError('Enter a new disease/symptom or question.');
      return;
    }
    setAdvLoading(true);
    setAdvError('');
    try {
      const res = await askSafeMedicationAdvisor(patientCode, {
        newCondition: advCondition.trim(),
        extraHistory: advExtraHistory.trim(),
        extraAllergies: advExtraAllergies.trim(),
        question: advQuestion.trim(),
      });
      setAdvResult(res);
    } catch (err2) {
      setAdvError(err2.message || 'Unable to get medication guidance right now.');
    } finally {
      setAdvLoading(false);
    }
  }

  // Doctor: Add New Diagnosis form (preserves all prior diagnoses!)
  const [showAddDiag, setShowAddDiag] = useState(false);
  const [diagForm, setDiagForm] = useState({
    diseaseName: '',
    icdCategory: '',
    diagnosisDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    status: 'ACTIVE',
    severityLevel: 'MODERATE',
    diagnosingDoctor: activeActor?.fullName || '',
    treatmentHistory: '',
    medicationHistory: '',
    previousComplications: '',
    hospitalizationDetails: '',
    clinicalNotes: '',
    allergies: '',
  });

  // Doctor: Update Condition Status/Details inline
  const [editingCond, setEditingCond] = useState(null);
  const [editForm, setEditForm] = useState({
    status: 'ACTIVE',
    endDate: '',
    severityLevel: 'MODERATE',
    treatmentHistory: '',
    medicationHistory: '',
    previousComplications: '',
    hospitalizationDetails: '',
    clinicalNotes: '',
  });

  // Event / Observation / Care Coordination Form
  const [eventForm, setEventForm] = useState({
    conditionCode: '',
    eventDate: new Date().toISOString().slice(0, 10),
    eventType:
      role === 'NURSE'
        ? 'NURSING_OBSERVATION'
        : role === 'CARE_MANAGER'
        ? 'CARE_COORDINATION'
        : 'CLINICAL_NOTE',
    title: '',
    description: '',
    medicationDelta: '',
    hospitalizationFacility: '',
    vitalsSnapshot: '',
    severityLevel: 'MODERATE',
  });

  // Patient: Amendment Request Form
  const [amendForm, setAmendForm] = useState({
    conditionCode: '',
    targetField: 'Medication History / Allergy',
    requestedChange: '',
    reason: '',
  });

  async function loadHistory() {
    if (!patientCode) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr('');
    try {
      const res = await fetchLongitudinalHistory(patientCode, {
        year: yearFilter || undefined,
        condition: conditionFilter || undefined,
        status: statusFilter,
        q: searchQuery || undefined,
      });
      setData(res);
    } catch (e) {
      setErr(e.message || 'Unable to load longitudinal medical history.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setYearFilter('');
    setConditionFilter('');
    setStatusFilter('ALL');
    setSearchQuery('');
  }, [patientCode]);

  useEffect(() => {
    loadHistory();
  }, [patientCode, yearFilter, conditionFilter, statusFilter, searchQuery]);

  async function handleCreateDiagnosis(e) {
    e.preventDefault();
    setErr('');
    setActionMsg('');
    try {
      await addMedicalCondition(patientCode, {
        ...diagForm,
        endDate: diagForm.endDate || null,
      });
      setShowAddDiag(false);
      setDiagForm({
        diseaseName: '',
        icdCategory: '',
        diagnosisDate: new Date().toISOString().slice(0, 10),
        endDate: '',
        status: 'ACTIVE',
        severityLevel: 'MODERATE',
        diagnosingDoctor: activeActor?.fullName || '',
        treatmentHistory: '',
        medicationHistory: '',
        previousComplications: '',
        hospitalizationDetails: '',
        clinicalNotes: '',
        allergies: '',
      });
      setActionMsg('New diagnosis recorded cleanly while preserving all prior diagnoses.');
      await loadHistory();
    } catch (e2) {
      setErr(e2.message || 'Failed to add diagnosis.');
    }
  }

  async function handleSaveConditionEdit(e) {
    e.preventDefault();
    if (!editingCond) return;
    setErr('');
    setActionMsg('');
    try {
      await updateMedicalCondition(patientCode, editingCond.conditionCode, {
        ...editForm,
        endDate: editForm.endDate || null,
      });
      setEditingCond(null);
      setActionMsg(`Updated condition ${editingCond.diseaseName} (${editForm.status}).`);
      await loadHistory();
    } catch (e2) {
      setErr(e2.message || 'Failed to update condition.');
    }
  }

  async function handleAddEvent(e) {
    e.preventDefault();
    if (!eventForm.title.trim()) return;
    setErr('');
    setActionMsg('');
    try {
      await addMedicalEvent(patientCode, eventForm);
      setEventForm((prev) => ({
        ...prev,
        title: '',
        description: '',
        medicationDelta: '',
        hospitalizationFacility: '',
        vitalsSnapshot: '',
      }));
      setActionMsg('Chronological event appended to longitudinal medical timeline.');
      await loadHistory();
    } catch (e2) {
      setErr(e2.message || 'Unable to log medical event.');
    }
  }

  async function handleSubmitAmendment(e) {
    e.preventDefault();
    if (!amendForm.requestedChange.trim()) return;
    setErr('');
    setActionMsg('');
    try {
      await submitMedicalAmendment(patientCode, amendForm);
      setAmendForm({
        conditionCode: '',
        targetField: 'Medication History / Allergy',
        requestedChange: '',
        reason: '',
      });
      setActionMsg('Correction / amendment request sent to your Doctor for review.');
      await loadHistory();
    } catch (e2) {
      setErr(e2.message || 'Unable to submit amendment request.');
    }
  }

  async function handleReviewAmendment(id, decision) {
    setErr('');
    setActionMsg('');
    try {
      await reviewMedicalAmendment(id, {
        status: decision,
        reviewNote:
          decision === 'APPROVED'
            ? `Approved by ${activeActor?.fullName || 'Doctor'}`
            : `Declined by ${activeActor?.fullName || 'Doctor'}`,
      });
      setActionMsg(`Amendment #${id} marked ${decision}.`);
      await loadHistory();
    } catch (e2) {
      setErr(e2.message || 'Failed to review amendment.');
    }
  }

  if (loading && !data) {
    return (
      <section className="card">
        <div className="trend-empty-inline">
          Loading multi-year Longitudinal Medical History for {patientCode}...
        </div>
      </section>
    );
  }

  if (err && !data) {
    return (
      <section className="card">
        <div className="alert-banner">
          <Lock size={17} />
          <span>{err}</span>
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="card">
        <div className="trend-empty-inline">
          Select an authorized patient to view their Longitudinal Medical History.
        </div>
      </section>
    );
  }

  const caps = data.roleCapabilities || {};
  const rc = data.riskContext || {};
  const sum = data.summary || {};

  const medItems = data.allConditions.filter((c) => c.medicationHistory);
  const hospEvents = data.timeline.filter(
    (ev) => ev.eventType === 'HOSPITALIZATION' || ev.hospitalizationFacility
  );
  const compEvents = data.timeline.filter((ev) => ev.eventType === 'COMPLICATION');
  const noteEvents = data.timeline.filter((ev) =>
    ['CLINICAL_NOTE', 'NURSING_OBSERVATION', 'VITAL_SIGN', 'CARE_COORDINATION', 'FOLLOW_UP'].includes(
      ev.eventType
    )
  );

  return (
    <div className="lmh-shell">
      {err && (
        <div className="alert-banner">
          <AlertTriangle size={16} />
          <span>{err}</span>
        </div>
      )}
      {actionMsg && (
        <div className="trend-alert-strip info" style={{ marginBottom: 0 }}>
          <CheckCircle2 size={16} />
          <span>{actionMsg}</span>
        </div>
      )}

      {/* 1. MEDICAL SUMMARY */}
      <section className="card lmh-summary-card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <HeartPulse size={19} color="#0f766e" />
              {role === 'PATIENT'
                ? `${data.patientName} (${data.patientCode})`
                : `Longitudinal Medical Summary — ${data.patientName} (${data.patientCode})`}
            </h3>
          </div>
          {role !== 'PATIENT' && (
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span className={`rbac-role-badge role-${role}`}>{role} ACCESS</span>
              {caps.canEditDiagnosis && (
                <button
                  type="button"
                  className="new-assess-btn"
                  onClick={() => setShowAddDiag((v) => !v)}
                >
                  <Plus size={14} />
                  {showAddDiag ? 'Close Diagnosis Form' : 'Add New Diagnosis'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Allergies Highlight Strip */}
        <div className="lmh-allergy-bar">
          <AlertTriangle size={15} color="#b45309" />
          <strong>Allergies:</strong>
          <span>{data.allergiesSummary}</span>
        </div>

        {/* Summary Counters — Clean 4 KPIs for Patient, full 6 for Staff */}
        <div className="lmh-kpi-row">
          <div className="lmh-kpi">
            <span>Active Diseases</span>
            <strong>{sum.activeConditions ?? 0}</strong>
          </div>
          <div className="lmh-kpi">
            <span>Past / Resolved</span>
            <strong>{(sum.resolvedOrHistorical ?? 0) + (sum.inRemission ?? 0)}</strong>
          </div>
          {role !== 'PATIENT' && (
            <div className="lmh-kpi">
              <span>Longest Duration</span>
              <strong>{rc.longestDiseaseDuration || 'N/A'}</strong>
            </div>
          )}
          <div className="lmh-kpi">
            <span>Hospitalizations</span>
            <strong>{sum.hospitalizationEvents ?? 0}</strong>
          </div>
          {role !== 'PATIENT' && (
            <div className="lmh-kpi">
              <span>Complications</span>
              <strong>{sum.complicationsCount ?? 0}</strong>
            </div>
          )}
          <div className="lmh-kpi">
            <span>Risk Score</span>
            <strong>
              {rc.latestRiskScore != null ? `${rc.latestRiskScore.toFixed(1)}` : 'N/A'}
            </strong>
          </div>
        </div>

        {role !== 'PATIENT' && (
          <div className="lmh-guard-banner">
            <ShieldCheck size={16} color="#0f766e" />
            <div>
              <strong>Risk Score Isolation Guard:</strong> {rc.doubleCountGuardNote}{' '}
              <span className="field-tag" style={{ marginLeft: '0.35rem' }}>
                Active LightGBM conditionCount = {rc.activeAssessmentConditionCount ?? 'N/A'} | Longitudinal Active = {rc.activeHistoryConditionCount} | Historical Preserved = {rc.historicalOrResolvedCount}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* DOCTOR ONLY: ADD NEW DIAGNOSIS PANEL */}
      {caps.canEditDiagnosis && showAddDiag && (
        <section className="card lmh-add-card">
          <div className="card-header">
            <h3 className="card-title">
              <Stethoscope size={18} color="#0f766e" />
              Add New Diagnosis (Preserves Existing Historical &amp; Active Conditions)
            </h3>
            <span className="risk-badge LOW">NO OVERWRITE</span>
          </div>
          <form onSubmit={handleCreateDiagnosis} className="lmh-form-grid">
            <label>
              Disease / Condition Name *
              <input
                required
                placeholder="e.g. Type 2 Diabetes Mellitus"
                value={diagForm.diseaseName}
                onChange={(e) => setDiagForm((p) => ({ ...p, diseaseName: e.target.value }))}
              />
            </label>
            <label>
              ICD / Clinical Category
              <input
                placeholder="e.g. Endocrine (E11)"
                value={diagForm.icdCategory}
                onChange={(e) => setDiagForm((p) => ({ ...p, icdCategory: e.target.value }))}
              />
            </label>
            <label>
              Diagnosis Date *
              <input
                type="date"
                required
                value={diagForm.diagnosisDate}
                onChange={(e) => setDiagForm((p) => ({ ...p, diagnosisDate: e.target.value }))}
              />
            </label>
            <label>
              End Date (if Resolved)
              <input
                type="date"
                value={diagForm.endDate}
                onChange={(e) => setDiagForm((p) => ({ ...p, endDate: e.target.value }))}
              />
            </label>
            <label>
              Status
              <select
                value={diagForm.status}
                onChange={(e) => setDiagForm((p) => ({ ...p, status: e.target.value }))}
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="IN_REMISSION">IN REMISSION</option>
                <option value="RESOLVED">RESOLVED</option>
                <option value="HISTORICAL">HISTORICAL</option>
              </select>
            </label>
            <label>
              Severity Level
              <select
                value={diagForm.severityLevel}
                onChange={(e) => setDiagForm((p) => ({ ...p, severityLevel: e.target.value }))}
              >
                <option value="LOW">LOW</option>
                <option value="MODERATE">MODERATE</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </label>
            <label>
              Diagnosing Doctor
              <input
                value={diagForm.diagnosingDoctor}
                onChange={(e) => setDiagForm((p) => ({ ...p, diagnosingDoctor: e.target.value }))}
              />
            </label>
            <label>
              Allergies
              <input
                placeholder="e.g. Penicillin (Rash)"
                value={diagForm.allergies}
                onChange={(e) => setDiagForm((p) => ({ ...p, allergies: e.target.value }))}
              />
            </label>
            <label className="lmh-span-2">
              Treatment History
              <textarea
                rows={2}
                placeholder="Procedures, structured therapies, rehabilitation..."
                value={diagForm.treatmentHistory}
                onChange={(e) => setDiagForm((p) => ({ ...p, treatmentHistory: e.target.value }))}
              />
            </label>
            <label className="lmh-span-2">
              Medication History
              <textarea
                rows={2}
                placeholder="Medications started, titrated, or stopped..."
                value={diagForm.medicationHistory}
                onChange={(e) => setDiagForm((p) => ({ ...p, medicationHistory: e.target.value }))}
              />
            </label>
            <label>
              Previous Complications
              <input
                placeholder="e.g. Neuropathy, acute exacerbation..."
                value={diagForm.previousComplications}
                onChange={(e) =>
                  setDiagForm((p) => ({ ...p, previousComplications: e.target.value }))
                }
              />
            </label>
            <label>
              Hospitalization Details
              <input
                placeholder="e.g. Facility & days admitted"
                value={diagForm.hospitalizationDetails}
                onChange={(e) =>
                  setDiagForm((p) => ({ ...p, hospitalizationDetails: e.target.value }))
                }
              />
            </label>
            <label className="lmh-span-2">
              Clinical Notes
              <textarea
                rows={2}
                value={diagForm.clinicalNotes}
                onChange={(e) => setDiagForm((p) => ({ ...p, clinicalNotes: e.target.value }))}
              />
            </label>
            <div className="lmh-span-2">
              <button type="submit" className="submit-btn">
                Save Verified Diagnosis to Longitudinal History
              </button>
            </div>
          </form>
        </section>
      )}

      {/* SEARCH & MULTI-DIMENSIONAL FILTERS */}
      <section className="card lmh-filter-bar">
        <div className="lmh-filter-row">
          <div className="search-box" style={{ flex: 1, minWidth: '210px' }}>
            <Search size={15} color="#64748b" />
            <input
              placeholder="Search conditions, medications, complications, facilities, notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <label className="lmh-inline-filter">
            <Calendar size={14} />
            <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>
              <option value="">All Years</option>
              {(data.availableYears || []).map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
          <label className="lmh-inline-filter">
            <Filter size={14} />
            <select value={conditionFilter} onChange={(e) => setConditionFilter(e.target.value)}>
              <option value="">All Conditions (Simultaneous)</option>
              {(data.availableConditionNames || []).map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
          <div className="lmh-status-pills">
            {['ALL', 'ACTIVE', 'RESOLVED', 'IN_REMISSION', 'HISTORICAL'].map((st) => (
              <button
                key={st}
                type="button"
                className={`preset-btn ${statusFilter === st ? 'act-tab-on' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2. ACTIVE CONDITIONS vs 3. HISTORICAL CONDITIONS */}
      <div className="lmh-cond-split">
        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Activity size={18} color="#0f766e" />
              Active Conditions ({data.activeConditions.length})
            </h3>
            <span className="field-tag">COEXISTING OVER TIME</span>
          </div>
          {data.activeConditions.length === 0 ? (
            <div className="trend-empty-inline">No matching active conditions.</div>
          ) : (
            <div className="lmh-cond-list">
              {data.activeConditions.map((c) => (
                <article key={c.conditionCode} className="lmh-cond-card active">
                  <div className="lmh-cond-top">
                    <div>
                      <strong>{c.diseaseName}</strong>
                      <div className="lmh-cond-meta">
                        <span>{c.conditionCode}</span> • <span>{c.icdCategory || 'Clinical'}</span> •{' '}
                        <span>Diagnosed {c.diagnosisDate}</span> • <strong>{c.diseaseDuration}</strong>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                      <StatusBadge status={c.status} />
                      <SeverityPill severity={c.severityLevel} />
                      {caps.canEditDiagnosis && (
                        <button
                          type="button"
                          className="preset-btn"
                          onClick={() => {
                            setEditingCond(c);
                            setEditForm({
                              status: c.status,
                              endDate: c.endDate || '',
                              severityLevel: c.severityLevel,
                              treatmentHistory: c.treatmentHistory || '',
                              medicationHistory: c.medicationHistory || '',
                              previousComplications: c.previousComplications || '',
                              hospitalizationDetails: c.hospitalizationDetails || '',
                              clinicalNotes: c.clinicalNotes || '',
                            });
                          }}
                        >
                          <Edit3 size={12} /> Update
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="lmh-cond-details">
                    <div><strong>Diagnosing Doctor:</strong> {c.diagnosingDoctor || 'N/A'}</div>
                    {c.treatmentHistory && <div><strong>Treatment History:</strong> {c.treatmentHistory}</div>}
                    {c.medicationHistory && <div><strong>Medications:</strong> {c.medicationHistory}</div>}
                    {c.previousComplications && <div><strong>Complications:</strong> {c.previousComplications}</div>}
                    {c.hospitalizationDetails && <div><strong>Hospitalizations:</strong> {c.hospitalizationDetails}</div>}
                    {c.clinicalNotes && <div><strong>Clinical Notes:</strong> {c.clinicalNotes}</div>}
                  </div>
                  <div className="lmh-cond-foot">
                    Updated by {c.updatedBy || c.createdBy} ({c.updatedRole || c.createdRole}) •{' '}
                    {new Date(c.lastUpdatedAt).toLocaleString()}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Clock size={18} color="#475569" />
              Historical, Resolved &amp; In-Remission ({data.historicalConditions.length})
            </h3>
            <span className="field-tag">PRESERVED ARCHIVE</span>
          </div>
          {data.historicalConditions.length === 0 ? (
            <div className="trend-empty-inline">No historical or resolved conditions recorded.</div>
          ) : (
            <div className="lmh-cond-list">
              {data.historicalConditions.map((c) => (
                <article key={c.conditionCode} className="lmh-cond-card historical">
                  <div className="lmh-cond-top">
                    <div>
                      <strong>{c.diseaseName}</strong>
                      <div className="lmh-cond-meta">
                        <span>{c.conditionCode}</span> • Diagnosed {c.diagnosisDate}
                        {c.endDate ? ` → Ended ${c.endDate}` : ''} • <strong>{c.diseaseDuration}</strong>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                      <StatusBadge status={c.status} />
                      <SeverityPill severity={c.severityLevel} />
                    </div>
                  </div>
                  <div className="lmh-cond-details">
                    <div><strong>Diagnosing Doctor:</strong> {c.diagnosingDoctor || 'N/A'}</div>
                    {c.treatmentHistory && <div><strong>Prior Treatment:</strong> {c.treatmentHistory}</div>}
                    {c.medicationHistory && <div><strong>Prior Medications:</strong> {c.medicationHistory}</div>}
                    {c.previousComplications && <div><strong>Past Complications:</strong> {c.previousComplications}</div>}
                    {c.hospitalizationDetails && <div><strong>Past Hospitalization:</strong> {c.hospitalizationDetails}</div>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* DOCTOR INLINE UPDATE CONDITION PANEL */}
      {caps.canEditDiagnosis && editingCond && (
        <section className="card lmh-add-card">
          <div className="card-header">
            <h3 className="card-title">
              Update Verified Condition — {editingCond.diseaseName} ({editingCond.conditionCode})
            </h3>
            <button type="button" className="preset-btn" onClick={() => setEditingCond(null)}>
              Cancel
            </button>
          </div>
          <form onSubmit={handleSaveConditionEdit} className="lmh-form-grid">
            <label>
              Status
              <select
                value={editForm.status}
                onChange={(e) => setEditForm((p) => ({ ...p, status: e.target.value }))}
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="IN_REMISSION">IN REMISSION</option>
                <option value="RESOLVED">RESOLVED</option>
                <option value="HISTORICAL">HISTORICAL</option>
              </select>
            </label>
            <label>
              End Date (if Resolved)
              <input
                type="date"
                value={editForm.endDate}
                onChange={(e) => setEditForm((p) => ({ ...p, endDate: e.target.value }))}
              />
            </label>
            <label>
              Severity Level
              <select
                value={editForm.severityLevel}
                onChange={(e) => setEditForm((p) => ({ ...p, severityLevel: e.target.value }))}
              >
                <option value="LOW">LOW</option>
                <option value="MODERATE">MODERATE</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </label>
            <label className="lmh-span-2">
              Updated Treatment History
              <textarea
                rows={2}
                value={editForm.treatmentHistory}
                onChange={(e) => setEditForm((p) => ({ ...p, treatmentHistory: e.target.value }))}
              />
            </label>
            <label className="lmh-span-2">
              Updated Medication History
              <textarea
                rows={2}
                value={editForm.medicationHistory}
                onChange={(e) => setEditForm((p) => ({ ...p, medicationHistory: e.target.value }))}
              />
            </label>
            <label>
              Previous Complications
              <input
                value={editForm.previousComplications}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, previousComplications: e.target.value }))
                }
              />
            </label>
            <label>
              Hospitalization Details
              <input
                value={editForm.hospitalizationDetails}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, hospitalizationDetails: e.target.value }))
                }
              />
            </label>
            <label className="lmh-span-2">
              Clinical Notes
              <textarea
                rows={2}
                value={editForm.clinicalNotes}
                onChange={(e) => setEditForm((p) => ({ ...p, clinicalNotes: e.target.value }))}
              />
            </label>
            <div className="lmh-span-2">
              <button type="submit" className="submit-btn">
                Save Condition Update &amp; Record Immutable Audit Entry
              </button>
            </div>
          </form>
        </section>
      )}

      {/* DETAIL SUB-NAVIGATION FOR 4..9 SECTIONS */}
      <div className="p360-subtabs">
        {[
          { id: 'timeline', label: `Chronological Timeline (${data.timeline.length})` },
          { id: 'medications', label: `Medication History (${medItems.length})` },
          { id: 'hospitalizations', label: `Hospitalizations (${hospEvents.length})` },
          { id: 'complications', label: `Complications (${compEvents.length})` },
          { id: 'notes', label: `Clinical & Nursing Notes (${noteEvents.length})` },
          { id: 'reports', label: `Medical Reports (${data.reports.length})` },
          { id: 'amendments', label: `Corrections & Amendments (${data.amendmentRequests.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            className={`p360-subtab ${sectionTab === t.id ? 'active' : ''}`}
            onClick={() => setSectionTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 4. CHRONOLOGICAL MEDICAL TIMELINE + ROLE-AUTHORIZED EVENT LOGGING */}
      {sectionTab === 'timeline' && (
        <div className="p360-two-col">
          <section className="card">
            <div className="card-header">
              <h3 className="card-title">
                <Calendar size={18} color="#0f766e" />
                Chronological Medical Timeline
              </h3>
              <span className="field-tag">{data.timeline.length} EVENTS</span>
            </div>
            {data.timeline.length === 0 ? (
              <div className="trend-empty-inline">No timeline events match the active filters.</div>
            ) : (
              <div className="lmh-timeline">
                {data.timeline.map((ev) => (
                  <div key={ev.id} className="lmh-tl-item">
                    <div className="lmh-tl-year-col">
                      <span className="lmh-tl-year">{ev.eventYear}</span>
                      <span className="lmh-tl-date">{ev.eventDate}</span>
                    </div>
                    <div className="lmh-tl-dot" />
                    <div className="lmh-tl-body">
                      <div className="lmh-tl-head">
                        <span className="field-tag">{ev.eventType.replace('_', ' ')}</span>
                        {ev.conditionName && <span className="lmh-cond-tag">{ev.conditionName}</span>}
                        {ev.severityLevel && <SeverityPill severity={ev.severityLevel} />}
                      </div>
                      <strong>{ev.title}</strong>
                      {ev.description && <p>{ev.description}</p>}
                      <div className="lmh-tl-chips">
                        {ev.medicationDelta && <span><Pill size={11} /> {ev.medicationDelta}</span>}
                        {ev.hospitalizationFacility && <span><Hospital size={11} /> {ev.hospitalizationFacility}</span>}
                        {ev.vitalsSnapshot && <span><Activity size={11} /> Vitals: {ev.vitalsSnapshot}</span>}
                      </div>
                      <small>Recorded by {ev.recordedBy} ({ev.recordedRole})</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* RIGHT SIDE: AI SAFE MEDICATION ADVISOR (New Disease vs Past Medical History) */}
          <section className="card safe-med-card">
            <div className="card-header" style={{ marginBottom: '0.65rem' }}>
              <div>
                <h3 className="card-title">
                  <Sparkles size={18} color="#0f766e" />
                  AI Safe Medication Advisor
                </h3>
                <p className="whatif-helper" style={{ margin: '0.2rem 0 0' }}>
                  Checks safer medications for a new disease against your past history ({data.allConditions.length} recorded condition{data.allConditions.length === 1 ? '' : 's'}).
                </p>
              </div>
            </div>

            <div className="preset-row" style={{ marginBottom: '0.7rem' }}>
              {['Joint Pain', 'Migraine', 'Acidity / GERD', 'Fever & Cold'].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  className="preset-btn"
                  onClick={() => {
                    setAdvCondition(sample);
                    setAdvError('');
                  }}
                >
                  {sample}
                </button>
              ))}
            </div>

            <form onSubmit={handleAskSafeMeds} className="safe-med-form">
              <label>
                New Disease / Symptom *
                <input
                  type="text"
                  placeholder="e.g. Joint pain, Migraine, Type 2 Diabetes..."
                  value={advCondition}
                  onChange={(e) => setAdvCondition(e.target.value)}
                />
              </label>
              <label>
                Extra Past History (optional)
                <input
                  type="text"
                  placeholder="e.g. Kidney issue, BP, Gastritis, Asthma"
                  value={advExtraHistory}
                  onChange={(e) => setAdvExtraHistory(e.target.value)}
                />
              </label>
              <label>
                Allergies (optional)
                <input
                  type="text"
                  placeholder="e.g. Penicillin, Sulfa, NSAIDs"
                  value={advExtraAllergies}
                  onChange={(e) => setAdvExtraAllergies(e.target.value)}
                />
              </label>
              <label>
                Your Question (optional)
                <textarea
                  rows={2}
                  placeholder="e.g. Which medicine is safer without harming my past conditions?"
                  value={advQuestion}
                  onChange={(e) => setAdvQuestion(e.target.value)}
                />
              </label>

              <button
                type="submit"
                className="score-cta-primary"
                disabled={advLoading}
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {advLoading ? (
                  <RefreshCw size={15} className="priority-spin" />
                ) : (
                  <Sparkles size={15} />
                )}
                {advLoading ? 'Checking Past History...' : 'Check Safe Medications'}
              </button>
            </form>

            {advError && (
              <div className="alert-banner" style={{ marginTop: '0.75rem' }}>
                <AlertTriangle size={15} />
                <span>{advError}</span>
              </div>
            )}

            {advResult && (
              <div className="safe-med-results">
                <div className="safe-med-answer">
                  <strong>Answer</strong>
                  <p>{advResult.direct_answer}</p>
                </div>

                {(advResult.suggested_medications || []).length > 0 && (
                  <div className="safe-med-group">
                    <div className="safe-med-group-title safe">
                      <CheckCircle2 size={14} /> Safer Options
                    </div>
                    <div className="safe-med-cards">
                      {advResult.suggested_medications.map((m, idx) => (
                        <div key={idx} className="safe-med-item safe">
                          <strong>{m.name}</strong>
                          {m.purpose && <span className="safe-med-purpose">{m.purpose}</span>}
                          {m.why_safe_for_history && <p>{m.why_safe_for_history}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(advResult.avoid_medications || []).length > 0 && (
                  <div className="safe-med-group">
                    <div className="safe-med-group-title avoid">
                      <ShieldAlert size={14} /> Avoid / Use Caution
                    </div>
                    <div className="safe-med-cards">
                      {advResult.avoid_medications.map((m, idx) => (
                        <div key={idx} className="safe-med-item avoid">
                          <strong>{m.name}</strong>
                          {m.conflict_with && (
                            <span className="safe-med-conflict">Conflict: {m.conflict_with}</span>
                          )}
                          {m.side_effect_risk && <p>{m.side_effect_risk}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(advResult.precautions || []).length > 0 && (
                  <div className="safe-med-group">
                    <div className="safe-med-group-title info">Precautions</div>
                    <ul className="safe-med-precautions">
                      {advResult.precautions.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {advResult.when_to_see_doctor && (
                  <div className="safe-med-redflag">
                    <AlertTriangle size={14} />
                    <span>{advResult.when_to_see_doctor}</span>
                  </div>
                )}

                <p className="safe-med-disclaimer">
                  {advResult.disclaimer ||
                    'Educational AI guidance only — confirm with your doctor before taking any medication.'}
                </p>
              </div>
            )}

            {(caps.canAddNursingObservation || caps.canAddCoordinationNote || caps.canEditDiagnosis) && (
              <details className="safe-med-log-details">
                <summary>
                  <ClipboardList size={14} /> Record Clinical Timeline Event
                </summary>
                <form onSubmit={handleAddEvent} className="p360-form" style={{ marginTop: '0.65rem' }}>
                  <select
                    value={eventForm.eventType}
                    onChange={(e) => setEventForm((p) => ({ ...p, eventType: e.target.value }))}
                  >
                    {role === 'DOCTOR' && (
                      <>
                        <option value="CLINICAL_NOTE">Clinical Note</option>
                        <option value="TREATMENT_CHANGE">Treatment Change</option>
                        <option value="MEDICATION_CHANGE">Medication Change</option>
                        <option value="HOSPITALIZATION">Hospitalization</option>
                        <option value="COMPLICATION">Complication</option>
                        <option value="FOLLOW_UP">Follow-Up Review</option>
                      </>
                    )}
                    {role === 'CARE_MANAGER' && (
                      <>
                        <option value="CARE_COORDINATION">Care Coordination Note</option>
                        <option value="FOLLOW_UP">Follow-Up Tracking</option>
                      </>
                    )}
                    {role === 'NURSE' && (
                      <>
                        <option value="NURSING_OBSERVATION">Nursing Observation</option>
                        <option value="VITAL_SIGN">Vital Signs Check</option>
                      </>
                    )}
                  </select>
                  <select
                    value={eventForm.conditionCode}
                    onChange={(e) => setEventForm((p) => ({ ...p, conditionCode: e.target.value }))}
                  >
                    <option value="">General / All Conditions</option>
                    {data.allConditions.map((c) => (
                      <option key={c.conditionCode} value={c.conditionCode}>
                        {c.diseaseName} ({c.status})
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={eventForm.eventDate}
                    onChange={(e) => setEventForm((p) => ({ ...p, eventDate: e.target.value }))}
                  />
                  <input
                    required
                    placeholder="Event title"
                    value={eventForm.title}
                    onChange={(e) => setEventForm((p) => ({ ...p, title: e.target.value }))}
                  />
                  <textarea
                    rows={2}
                    placeholder="Notes..."
                    value={eventForm.description}
                    onChange={(e) => setEventForm((p) => ({ ...p, description: e.target.value }))}
                  />
                  <button type="submit" className="submit-btn">
                    Append to Timeline
                  </button>
                </form>
              </details>
            )}
          </section>
        </div>
      )}

      {/* 5. MEDICATION HISTORY */}
      {sectionTab === 'medications' && (
        <section className="card">
          <h3 className="card-title" style={{ marginBottom: '0.75rem' }}>
            <Pill size={18} color="#0f766e" /> Longitudinal Medication History
          </h3>
          {medItems.length === 0 ? (
            <div className="trend-empty-inline">No medication history documented yet.</div>
          ) : (
            <div className="lmh-cond-list">
              {medItems.map((c) => (
                <div key={c.conditionCode} className="lmh-cond-card">
                  <div className="lmh-cond-top">
                    <strong>{c.diseaseName}</strong>
                    <StatusBadge status={c.status} />
                  </div>
                  <p style={{ margin: '0.35rem 0 0', fontSize: '0.84rem' }}>{c.medicationHistory}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 6. HOSPITALIZATION HISTORY */}
      {sectionTab === 'hospitalizations' && (
        <section className="card">
          <h3 className="card-title" style={{ marginBottom: '0.75rem' }}>
            <Hospital size={18} color="#dc2626" /> Hospitalization History
          </h3>
          {hospEvents.length === 0 && data.allConditions.every((c) => !c.hospitalizationDetails) ? (
            <div className="trend-empty-inline">No hospitalization events logged.</div>
          ) : (
            <div className="lmh-cond-list">
              {hospEvents.map((ev) => (
                <div key={ev.id} className="lmh-cond-card">
                  <div className="lmh-cond-top">
                    <strong>{ev.title}</strong>
                    <span className="field-tag">{ev.eventDate}</span>
                  </div>
                  <p style={{ margin: '0.3rem 0', fontSize: '0.84rem' }}>{ev.description}</p>
                  {ev.hospitalizationFacility && (
                    <small>Facility: {ev.hospitalizationFacility}</small>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 7. PREVIOUS COMPLICATIONS */}
      {sectionTab === 'complications' && (
        <section className="card">
          <h3 className="card-title" style={{ marginBottom: '0.75rem' }}>
            <AlertTriangle size={18} color="#d97706" /> Previous Complications
          </h3>
          <div className="lmh-cond-list">
            {data.allConditions
              .filter((c) => c.previousComplications && c.previousComplications !== 'None')
              .map((c) => (
                <div key={c.conditionCode} className="lmh-cond-card">
                  <div className="lmh-cond-top">
                    <strong>{c.diseaseName}</strong>
                    <StatusBadge status={c.status} />
                  </div>
                  <p style={{ margin: '0.3rem 0 0', fontSize: '0.84rem' }}>
                    {c.previousComplications}
                  </p>
                </div>
              ))}
            {compEvents.map((ev) => (
              <div key={ev.id} className="lmh-cond-card">
                <div className="lmh-cond-top">
                  <strong>{ev.title}</strong>
                  <span className="field-tag">{ev.eventDate}</span>
                </div>
                <p style={{ margin: '0.3rem 0 0', fontSize: '0.84rem' }}>{ev.description}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 8. CLINICAL & NURSING NOTES */}
      {sectionTab === 'notes' && (
        <section className="card">
          <h3 className="card-title" style={{ marginBottom: '0.75rem' }}>
            <MessageSquarePlus size={18} color="#0f766e" /> Clinical, Care-Coordination &amp; Nursing Observations
          </h3>
          {noteEvents.length === 0 ? (
            <div className="trend-empty-inline">No clinical or nursing observations recorded yet.</div>
          ) : (
            <div className="lmh-cond-list">
              {noteEvents.map((ev) => (
                <div key={ev.id} className="lmh-cond-card">
                  <div className="lmh-cond-top">
                    <strong>{ev.title}</strong>
                    <span className="field-tag">{ev.eventType.replace('_', ' ')} • {ev.eventDate}</span>
                  </div>
                  <p style={{ margin: '0.3rem 0', fontSize: '0.84rem' }}>{ev.description}</p>
                  {ev.vitalsSnapshot && (
                    <div className="lmh-tl-chips">
                      <span><Activity size={11} /> Vitals: {ev.vitalsSnapshot}</span>
                    </div>
                  )}
                  <small>Recorded by {ev.recordedBy} ({ev.recordedRole})</small>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 9. MEDICAL REPORTS */}
      {sectionTab === 'reports' && (
        <section className="card">
          <h3 className="card-title" style={{ marginBottom: '0.75rem' }}>
            <FileText size={18} color="#0f766e" /> Verified Medical Reports &amp; Historical Documents
          </h3>
          {data.reports.length === 0 ? (
            <div className="trend-empty-inline">
              No uploaded historical reports yet. Clinicians can upload reports from the Patient 360° Documents tab.
            </div>
          ) : (
            <div className="lmh-cond-list">
              {data.reports.map((doc) => (
                <div key={doc.id} className="lmh-cond-card">
                  <div className="lmh-cond-top">
                    <strong>{doc.documentName}</strong>
                    <span className="field-tag">{doc.documentType} • {doc.fileSizeLabel}</span>
                  </div>
                  {doc.summary && <p style={{ margin: '0.3rem 0 0', fontSize: '0.84rem' }}>{doc.summary}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* CORRECTIONS & AMENDMENTS WORKFLOW (Patient submits, Doctor reviews) */}
      {sectionTab === 'amendments' && (
        <div className="p360-two-col">
          <section className="card">
            <h3 className="card-title" style={{ marginBottom: '0.75rem' }}>
              Record Correction &amp; Amendment Requests ({data.amendmentRequests.length})
            </h3>
            {data.amendmentRequests.length === 0 ? (
              <div className="trend-empty-inline">No correction or amendment requests filed.</div>
            ) : (
              <div className="lmh-cond-list">
                {data.amendmentRequests.map((am) => (
                  <div key={am.id} className="lmh-cond-card">
                    <div className="lmh-cond-top">
                      <strong>{am.targetField}</strong>
                      <span className={`risk-badge ${am.status === 'APPROVED' ? 'LOW' : am.status === 'REJECTED' ? 'HIGH' : 'MODERATE'}`}>
                        {am.status}
                      </span>
                    </div>
                    <p style={{ margin: '0.3rem 0', fontSize: '0.84rem' }}>{am.requestedChange}</p>
                    {am.reason && <small>Reason: {am.reason}</small>}
                    <div className="lmh-cond-foot">
                      Requested by {am.requestedBy} • {new Date(am.createdAt).toLocaleString()}
                    </div>
                    {caps.canReviewAmendments && am.status === 'PENDING' && (
                      <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.45rem' }}>
                        <button
                          type="button"
                          className="preset-btn"
                          onClick={() => handleReviewAmendment(am.id, 'APPROVED')}
                        >
                          <CheckCircle2 size={13} /> Approve
                        </button>
                        <button
                          type="button"
                          className="preset-btn"
                          onClick={() => handleReviewAmendment(am.id, 'REJECTED')}
                        >
                          <XCircle size={13} /> Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            {caps.canRequestAmendment ? (
              <>
                <h3 className="card-title" style={{ marginBottom: '0.75rem' }}>
                  Request Medical Record Correction
                </h3>
                <form onSubmit={handleSubmitAmendment} className="p360-form">
                  <select
                    value={amendForm.conditionCode}
                    onChange={(e) => setAmendForm((p) => ({ ...p, conditionCode: e.target.value }))}
                  >
                    <option value="">General Medical Record</option>
                    {data.allConditions.map((c) => (
                      <option key={c.conditionCode} value={c.conditionCode}>
                        {c.diseaseName} ({c.conditionCode})
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    placeholder="Field to review (e.g. Allergy list, Medication dosage)"
                    value={amendForm.targetField}
                    onChange={(e) => setAmendForm((p) => ({ ...p, targetField: e.target.value }))}
                  />
                  <textarea
                    required
                    rows={3}
                    placeholder="Describe the requested correction..."
                    value={amendForm.requestedChange}
                    onChange={(e) =>
                      setAmendForm((p) => ({ ...p, requestedChange: e.target.value }))
                    }
                  />
                  <input
                    placeholder="Supporting context / reason"
                    value={amendForm.reason}
                    onChange={(e) => setAmendForm((p) => ({ ...p, reason: e.target.value }))}
                  />
                  <button type="submit" className="submit-btn">
                    Submit Correction Request for Doctor Review
                  </button>
                </form>
              </>
            ) : (
              <div className="trend-empty-inline">
                Patients (on their own record) and Doctors may log formal amendment requests here.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
