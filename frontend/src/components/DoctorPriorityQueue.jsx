import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BrainCircuit,
  Calculator,
  Clock,
  GitCompare,
  HeartPulse,
  Hospital,
  Pill,
  RefreshCw,
  ShieldAlert,
  Stethoscope,
} from 'lucide-react';
import { fetchPriorityQueue } from '../api/risklensApi';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function buildPriorityAudit(item) {
  const score = round2(item.riskScore);
  const inpatients = Number(item.previousInpatients) || 0;
  const visits = Number(item.previousVisits) || 0;
  const conditions = Number(item.conditionCount) || 0;
  const meds = Number(item.medicationCount) || 0;
  const days = Number(item.daysSinceLastVisit) || 0;
  const age = Number(item.age) || 0;
  const delta = Number(item.latestDelta) || 0;
  const activeAlerts = Number(item.activeAlertsCount) || 0;
  const openNotes = Number(item.openCareNotesCount) || 0;
  const teamAssigned = Boolean(item.careTeamAssigned);

  const steps = [
    {
      label: 'Previous Inpatients',
      input: String(inpatients),
      rule: 'min(30, inpatients × 10)',
      pts: inpatients > 0 ? Math.min(30, inpatients * 10) : 0,
    },
    {
      label: 'Post-Discharge / Gap',
      input: `${days}d, ${inpatients} inp, ${conditions} cond`,
      rule:
        inpatients >= 1 && days <= 14
          ? 'inpatients ≥ 1 && days ≤ 14 → +12'
          : days >= 90 && conditions >= 3
          ? 'days ≥ 90 && conditions ≥ 3 → +8'
          : 'No gap trigger → 0',
      pts:
        inpatients >= 1 && days <= 14
          ? 12
          : days >= 90 && conditions >= 3
          ? 8
          : 0,
    },
    {
      label: 'Active Conditions',
      input: String(conditions),
      rule: 'min(18, conditions × 2)',
      pts: conditions > 0 ? Math.min(18, conditions * 2) : 0,
    },
    {
      label: 'Active Medications',
      input: String(meds),
      rule:
        meds >= 10
          ? 'min(16, 10 + (meds − 10) × 0.8)'
          : 'min(16, meds × 1.0)',
      pts:
        meds > 0
          ? Math.min(16, meds >= 10 ? 10 + (meds - 10) * 0.8 : meds * 1.0)
          : 0,
    },
    {
      label: 'Risk Score Delta',
      input: `${delta >= 0 ? '+' : ''}${delta.toFixed(1)} pts`,
      rule:
        delta > 0
          ? 'min(14, delta × 0.65)'
          : delta <= -5
          ? 'delta ≤ −5 → −4'
          : 'No delta trigger → 0',
      pts:
        delta > 0 ? Math.min(14, delta * 0.65) : delta <= -5 ? -4 : 0,
    },
    {
      label: 'Senior Age',
      input: `${Math.round(age)}y`,
      rule: 'age ≥ 65 → min(8, (age − 60) × 0.35)',
      pts: age >= 65 ? Math.min(8, (age - 60) * 0.35) : 0,
    },
    {
      label: 'Visit Utilization',
      input: `${visits} visits`,
      rule: 'visits ≥ 8 → min(6, (visits − 6) × 0.6)',
      pts: visits >= 8 ? Math.min(6, (visits - 6) * 0.6) : 0,
    },
    {
      label: 'Unresolved Alerts',
      input: String(activeAlerts),
      rule: 'min(6, activeAlerts × 3)',
      pts: activeAlerts > 0 ? Math.min(6, activeAlerts * 3) : 0,
    },
    {
      label: 'Open Care Notes',
      input: String(openNotes),
      rule: 'min(6, openNotes × 2)',
      pts: openNotes > 0 ? Math.min(6, openNotes * 2) : 0,
    },
    {
      label: 'Unassigned High-Risk',
      input: `${teamAssigned ? 'Assigned' : 'Unassigned'}, score ${score.toFixed(1)}`,
      rule: '!teamAssigned && score ≥ 65 → +4',
      pts: !teamAssigned && score >= 65 ? 4 : 0,
    },
  ];

  const rawSum = steps.reduce((acc, s) => acc + s.pts, 0);
  const acuity = Math.max(0, Math.min(100, round2(rawSum)));
  const composite = round2(score * 0.65 + acuity * 0.35);

  let tier = 'ROUTINE';
  let tierRule = 'Default (score < 35)';
  if (score >= 65 && acuity >= 45) {
    tier = 'IMMEDIATE';
    tierRule = 'score ≥ 65 && acuity ≥ 45';
  } else if (inpatients >= 2 && days <= 14) {
    tier = 'IMMEDIATE';
    tierRule = 'inpatients ≥ 2 && days ≤ 14';
  } else if (delta >= 15) {
    tier = 'IMMEDIATE';
    tierRule = 'delta ≥ 15';
  } else if (score >= 65) {
    tier = 'URGENT';
    tierRule = 'score ≥ 65';
  } else if (score >= 35 && acuity >= 45) {
    tier = 'URGENT';
    tierRule = 'score ≥ 35 && acuity ≥ 45';
  } else if (score >= 35) {
    tier = 'ELEVATED';
    tierRule = 'score ≥ 35';
  }

  const backendAcuity = round2(item.clinicalAcuityScore);
  const matched = Math.abs(acuity - backendAcuity) <= 0.05;

  return {
    steps,
    rawSum: round2(rawSum),
    acuity,
    backendAcuity,
    composite,
    score,
    tier,
    tierRule,
    matched,
  };
}

export default function DoctorPriorityQueue({
  activeActor,
  refreshTrigger,
  onOpenProfile,
  onOpenRecommendations,
  onOpenAiLab,
}) {
  const [mode, setMode] = useState('tie_break');
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [expandedCode, setExpandedCode] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);

  async function loadQueue(activeMode = mode, isManual = false) {
    setLoading(true);
    setErr('');
    const startedAt = Date.now();
    try {
      const rows = await fetchPriorityQueue(activeMode);
      setQueue(Array.isArray(rows) ? rows : []);
      setLastUpdated(new Date());
    } catch (e) {
      setErr(e.message || 'Unable to load prioritized triage queue.');
    } finally {
      if (isManual) {
        const elapsed = Date.now() - startedAt;
        if (elapsed < 300) {
          await new Promise((r) => setTimeout(r, 300 - elapsed));
        }
      }
      setLoading(false);
    }
  }

  useEffect(() => {
    loadQueue(mode);
  }, [mode, refreshTrigger]);

  const immediateCount = queue.filter((q) => q.urgencyTier === 'IMMEDIATE').length;

  return (
    <section className="card priority-board-card">
      <div className="card-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div>
            <h3 className="card-title">
              <ShieldAlert size={19} color="#dc2626" />
              Patient Priority Queue
            </h3>
            {activeActor?.role !== 'DOCTOR' && (
              <p className="whatif-helper" style={{ margin: '0.2rem 0 0' }}>
                Breaks equal LightGBM risk score ties using inpatient admissions, post-discharge window, multi-morbidity, polypharmacy, velocity &amp; active alerts.
              </p>
            )}
          </div>
          {immediateCount > 0 && (
            <span className="priority-stat-chip urgent">
              <AlertTriangle size={13} /> {immediateCount} Immediate Attention
            </span>
          )}
        </div>

        <div className="priority-controls">
          <div className="priority-mode-pills">
            <button
              type="button"
              className={`preset-btn ${mode === 'tie_break' ? 'act-tab-on' : ''}`}
              onClick={() => setMode('tie_break')}
            >
              Risk Score
            </button>
            <button
              type="button"
              className={`preset-btn ${mode === 'acuity_weighted' ? 'act-tab-on' : ''}`}
              onClick={() => setMode('acuity_weighted')}
            >
              Acuity-Weighted
            </button>
          </div>
          {lastUpdated && (
            <span className="priority-updated-text">
              Updated {lastUpdated.toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            className="preset-btn"
            onClick={() => loadQueue(mode, true)}
            disabled={loading}
          >
            <RefreshCw
              size={14}
              className={loading ? 'priority-spin' : ''}
              style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }}
            />
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {err && <div className="alert-banner">{err}</div>}

      {loading && queue.length === 0 ? (
        <div className="trend-empty-inline">Loading patient priority queue...</div>
      ) : queue.length === 0 ? (
        <div className="trend-empty-inline">No patients recorded yet. Score a patient assessment to populate the Physician Priority Queue.</div>
      ) : (
        <div className="priority-list">
          {queue.map((item) => {
            const isOpen = expandedCode === item.patientCode;
            const audit = isOpen ? buildPriorityAudit(item) : null;
            return (
            <div
              key={item.patientCode}
              className={`priority-row-card tier-${item.urgencyTier} ${item.hasSameScoreTie ? 'has-tie' : ''}`}
            >
              <div className="priority-rank-col">
                <div className="priority-rank-num">#{item.priorityRank}</div>
                <span className={`priority-tier-pill tier-${item.urgencyTier}`}>
                  {item.urgencyTier}
                </span>
              </div>

              <div className="priority-main-col">
                <div className="priority-patient-top">
                  <div>
                    <button
                      type="button"
                      className="act-patient-link"
                      onClick={() => onOpenProfile?.(item.patientCode)}
                    >
                      {item.patientName}
                    </button>
                    <span className="field-tag" style={{ marginLeft: '0.45rem' }}>
                      {item.patientCode} • {Math.round(item.age)}y {item.gender}
                    </span>
                    {item.hasSameScoreTie && (
                      <span className="priority-tie-badge">
                        <GitCompare size={11} /> Score Tie ({item.riskScore.toFixed(1)}) Broken
                      </span>
                    )}
                  </div>

                  <div className="priority-scores-pair">
                    <div className="priority-score-box">
                      <span>Predicted Risk</span>
                      <strong className={`risk-badge ${item.riskLevel}`}>
                        {item.riskScore.toFixed(1)} ({item.riskLevel})
                      </strong>
                    </div>
                    <div className="priority-score-box">
                      <span>Clinical Acuity</span>
                      <div className="acuity-bar-wrap">
                        <div className="acuity-bar-track">
                          <div
                            className="acuity-bar-fill"
                            style={{ width: `${Math.min(100, item.clinicalAcuityScore)}%` }}
                          />
                        </div>
                        <strong>{item.clinicalAcuityScore.toFixed(1)}</strong>
                      </div>
                    </div>
                    {mode === 'acuity_weighted' && (
                      <div className="priority-score-box">
                        <span>Composite</span>
                        <strong>{item.compositePriorityScore.toFixed(1)}</strong>
                      </div>
                    )}
                  </div>
                </div>

                <div className="priority-metrics-pills">
                  <span><Hospital size={12} /> {item.previousInpatients} inpatient{item.previousInpatients === 1 ? '' : 's'}</span>
                  <span><HeartPulse size={12} /> {item.conditionCount} conditions</span>
                  <span><Pill size={12} /> {item.medicationCount} meds</span>
                  <span><Clock size={12} /> {item.daysSinceLastVisit}d since visit</span>
                  {item.latestDelta !== 0 && (
                    <span className={item.latestDelta > 0 ? 'delta-up' : 'delta-down'}>
                      <ArrowUpRight size={12} /> {item.latestDelta > 0 ? '+' : ''}{item.latestDelta.toFixed(1)} pts
                    </span>
                  )}
                  {item.activeAlertsCount > 0 && (
                    <span className="delta-up">{item.activeAlertsCount} active alert(s)</span>
                  )}
                </div>

                <div className="priority-rationale-line">
                  <strong>Clinical Tie-Break Rationale:</strong> {item.tieBreakerReason}
                </div>

                {isOpen && audit && (
                  <div className="priority-audit-box">
                    <div className="priority-audit-head">
                      <span>
                        {activeActor?.role === 'DOCTOR' ? (
                          <strong>Calculation Breakdown</strong>
                        ) : (
                          <>
                            <strong>Calculation Source:</strong>{' '}
                            <code>GET /api/assessments/priority-queue</code> →{' '}
                            <code>RiskAssessmentService.buildPriorityItem()</code>
                          </>
                        )}
                      </span>
                      <span
                        className={`priority-audit-badge ${
                          audit.matched ? 'ok' : 'diff'
                        }`}
                      >
                        {audit.matched
                          ? `Verified: ${audit.backendAcuity.toFixed(2)}`
                          : `Backend: ${audit.backendAcuity.toFixed(2)}`}
                      </span>
                    </div>

                    <div className="priority-audit-table-wrap">
                      <table className="priority-audit-table">
                        <thead>
                          <tr>
                            <th>Factor</th>
                            <th>Patient Input</th>
                            <th>Formula</th>
                            <th style={{ textAlign: 'right' }}>Points</th>
                          </tr>
                        </thead>
                        <tbody>
                          {audit.steps.map((step) => (
                            <tr
                              key={step.label}
                              className={step.pts !== 0 ? 'active-row' : 'zero-row'}
                            >
                              <td>{step.label}</td>
                              <td>{step.input}</td>
                              <td>
                                <code>{step.rule}</code>
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 700 }}>
                                {step.pts > 0 ? `+${step.pts.toFixed(2)}` : step.pts.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="priority-audit-summary">
                      <div>
                        <strong>Acuity:</strong> clamp(0, 100, {audit.rawSum.toFixed(2)}) ={' '}
                        <strong>{audit.acuity.toFixed(2)}</strong>
                      </div>
                      <div>
                        <strong>Composite:</strong> (0.65 × {audit.score.toFixed(2)}) + (0.35 ×{' '}
                        {audit.acuity.toFixed(2)}) ={' '}
                        <strong>{audit.composite.toFixed(2)}</strong>
                      </div>
                      <div>
                        <strong>Urgency Tier:</strong>{' '}
                        <span className={`priority-tier-pill tier-${audit.tier}`}>
                          {audit.tier}
                        </span>{' '}
                        <code>({audit.tierRule})</code>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="priority-actions-col">
                <button
                  type="button"
                  className="preset-btn"
                  onClick={() => onOpenProfile?.(item.patientCode)}
                >
                  360° Profile
                </button>
                <button
                  type="button"
                  className="preset-btn"
                  onClick={() => onOpenRecommendations?.(item.patientCode)}
                >
                  <Stethoscope size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.2rem' }} />
                  Orders
                </button>
                <button
                  type="button"
                  className="preset-btn"
                  onClick={() => onOpenAiLab?.(item.patientCode)}
                >
                  <BrainCircuit size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.2rem' }} />
                  AI Lab
                </button>
                <button
                  type="button"
                  className={`preset-btn ${isOpen ? 'act-tab-on' : ''}`}
                  onClick={() =>
                    setExpandedCode((cur) =>
                      cur === item.patientCode ? '' : item.patientCode
                    )
                  }
                >
                  <Calculator size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.2rem' }} />
                  {isOpen ? 'Hide Calc' : 'Calc'}
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
