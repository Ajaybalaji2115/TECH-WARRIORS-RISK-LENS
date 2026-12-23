import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BrainCircuit,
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

function computeLocalAcuity(p) {
  let acuity = 0;
  const factors = [];
  const inp = Number(p.previousInpatients) || 0;
  const cond = Number(p.conditionCount) || 0;
  const meds = Number(p.medicationCount) || 0;
  const days = Number(p.daysSinceLastVisit) || 0;
  const delta = Number(p.latestDelta) || 0;
  const age = Number(p.age) || 0;
  const visits = Number(p.previousVisits) || 0;

  if (inp > 0) {
    const pts = Math.min(30, inp * 10);
    acuity += pts;
    factors.push(`${inp} inpatient stay${inp > 1 ? 's' : ''} (+${pts})`);
  }
  if (inp >= 1 && days <= 14) {
    acuity += 12;
    factors.push(`Post-discharge window ${days}d (+12)`);
  } else if (days >= 90 && cond >= 3) {
    acuity += 8;
    factors.push(`Overdue follow-up ${days}d (+8)`);
  }
  if (cond > 0) {
    const pts = Math.min(18, cond * 2);
    acuity += pts;
    factors.push(`${cond} active conditions (+${pts})`);
  }
  if (meds > 0) {
    const pts = Math.min(16, meds >= 10 ? 10 + (meds - 10) * 0.8 : meds);
    acuity += pts;
    factors.push(`${meds} active meds (+${Math.round(pts)})`);
  }
  if (delta > 0) {
    const pts = Math.min(14, delta * 0.65);
    acuity += pts;
    factors.push(`+${delta.toFixed(1)} pt surge (+${Math.round(pts)})`);
  }
  if (age >= 65) {
    const pts = Math.min(8, (age - 60) * 0.35);
    acuity += pts;
    factors.push(`Age ${age}y (+${Math.round(pts)})`);
  }
  if (visits >= 8) {
    const pts = Math.min(6, (visits - 6) * 0.6);
    acuity += pts;
  }
  return {
    acuity: Math.max(0, Math.min(100, Math.round(acuity * 10) / 10)),
    factors,
  };
}

export default function DoctorPriorityQueue({
  refreshTrigger,
  onOpenProfile,
  onOpenRecommendations,
  onOpenAiLab,
}) {
  const [mode, setMode] = useState('tie_break');
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [showCompareSim, setShowCompareSim] = useState(false);

  const [simA, setSimA] = useState({
    name: 'Patient A (Post-Discharge Surge)',
    riskScore: 74.0,
    previousInpatients: 3,
    conditionCount: 8,
    medicationCount: 14,
    daysSinceLastVisit: 5,
    latestDelta: 22.0,
    age: 72,
    previousVisits: 12,
  });
  const [simB, setSimB] = useState({
    name: 'Patient B (Stable Chronic)',
    riskScore: 74.0,
    previousInpatients: 0,
    conditionCount: 2,
    medicationCount: 3,
    daysSinceLastVisit: 110,
    latestDelta: 0.0,
    age: 56,
    previousVisits: 4,
  });

  async function loadQueue(activeMode = mode) {
    setLoading(true);
    setErr('');
    try {
      const rows = await fetchPriorityQueue(activeMode);
      setQueue(Array.isArray(rows) ? rows : []);
    } catch (e) {
      setErr(e.message || 'Unable to load prioritized triage queue.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadQueue(mode);
  }, [mode, refreshTrigger]);

  const tieCount = queue.filter((q) => q.hasSameScoreTie).length;
  const immediateCount = queue.filter((q) => q.urgencyTier === 'IMMEDIATE').length;

  const evalA = computeLocalAcuity(simA);
  const evalB = computeLocalAcuity(simB);
  const simWinner = evalA.acuity >= evalB.acuity ? simA : simB;
  const simRunner = evalA.acuity >= evalB.acuity ? simB : simA;
  const winAcuity = Math.max(evalA.acuity, evalB.acuity);
  const loseAcuity = Math.min(evalA.acuity, evalB.acuity);

  return (
    <section className="card priority-board-card">
      <div className="card-header">
        <div>
          <h3 className="card-title">
            <ShieldAlert size={19} color="#dc2626" />
            Intelligent Physician Prioritization Queue (Tie-Breaker Triage)
          </h3>
          <p className="whatif-helper" style={{ margin: '0.2rem 0 0' }}>
            Breaks equal LightGBM risk score ties using inpatient admissions, post-discharge window, multi-morbidity, polypharmacy, velocity &amp; active alerts.
          </p>
        </div>

        <div className="priority-controls">
          <div className="priority-mode-pills">
            <button
              type="button"
              className={`preset-btn ${mode === 'tie_break' ? 'act-tab-on' : ''}`}
              onClick={() => setMode('tie_break')}
            >
              Score + Clinical Tie-Breaker
            </button>
            <button
              type="button"
              className={`preset-btn ${mode === 'acuity_weighted' ? 'act-tab-on' : ''}`}
              onClick={() => setMode('acuity_weighted')}
            >
              Acuity-Weighted (65/35)
            </button>
          </div>
          <button
            type="button"
            className="preset-btn"
            onClick={() => setShowCompareSim((v) => !v)}
          >
            <GitCompare size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.3rem' }} />
            {showCompareSim ? 'Hide Tie Demo' : 'Simulate Score Tie'}
          </button>
          <button
            type="button"
            className="preset-btn"
            onClick={() => loadQueue(mode)}
            disabled={loading}
          >
            <RefreshCw size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }} />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary Badges */}
      <div className="priority-summary-strip">
        <span className="priority-stat-chip urgent">
          <AlertTriangle size={13} /> {immediateCount} Immediate Attention
        </span>
        <span className="priority-stat-chip tie">
          <GitCompare size={13} /> {tieCount > 0 ? `${tieCount} Equal-Score Tie(s) Resolved` : 'No Current Score Ties in Queue'}
        </span>
        <span className="priority-stat-chip info">
          <Activity size={13} /> Tie-Breaker Features: Inpatient Stays • Post-Discharge Gap • Conditions • Meds • Risk Velocity • Age • Open Alerts
        </span>
      </div>

      {/* Interactive Same-Score Tie-Break Tester */}
      {showCompareSim && (
        <div className="priority-sim-box">
          <div className="priority-sim-head">
            <strong>Equal-Score Tie-Breaker Verification (Both Predicted Score = {simA.riskScore.toFixed(1)})</strong>
            <span className="risk-badge HIGH">
              See FIRST: {simWinner.name} (Acuity {winAcuity.toFixed(1)} vs {loseAcuity.toFixed(1)})
            </span>
          </div>
          <div className="priority-sim-grid">
            {[
              { state: simA, setter: setSimA, evalRes: evalA, tag: simWinner === simA ? 'RANK #1 (SEE FIRST)' : 'RANK #2' },
              { state: simB, setter: setSimB, evalRes: evalB, tag: simWinner === simB ? 'RANK #1 (SEE FIRST)' : 'RANK #2' },
            ].map((pane, idx) => (
              <div key={idx} className={`priority-sim-col ${simWinner === pane.state ? 'winner' : ''}`}>
                <div className="priority-sim-col-top">
                  <strong>{pane.state.name}</strong>
                  <span className={`risk-badge ${simWinner === pane.state ? 'HIGH' : 'MODERATE'}`}>
                    {pane.tag}
                  </span>
                </div>
                <div className="priority-sim-inputs">
                  <label>
                    Inpatients
                    <input
                      type="number"
                      min="0"
                      max="10"
                      value={pane.state.previousInpatients}
                      onChange={(e) => pane.setter((s) => ({ ...s, previousInpatients: Number(e.target.value) }))}
                    />
                  </label>
                  <label>
                    Conditions
                    <input
                      type="number"
                      min="0"
                      max="25"
                      value={pane.state.conditionCount}
                      onChange={(e) => pane.setter((s) => ({ ...s, conditionCount: Number(e.target.value) }))}
                    />
                  </label>
                  <label>
                    Medications
                    <input
                      type="number"
                      min="0"
                      max="40"
                      value={pane.state.medicationCount}
                      onChange={(e) => pane.setter((s) => ({ ...s, medicationCount: Number(e.target.value) }))}
                    />
                  </label>
                  <label>
                    Days Gap
                    <input
                      type="number"
                      min="0"
                      max="365"
                      value={pane.state.daysSinceLastVisit}
                      onChange={(e) => pane.setter((s) => ({ ...s, daysSinceLastVisit: Number(e.target.value) }))}
                    />
                  </label>
                  <label>
                    Delta (pts)
                    <input
                      type="number"
                      min="-50"
                      max="80"
                      step="1"
                      value={pane.state.latestDelta}
                      onChange={(e) => pane.setter((s) => ({ ...s, latestDelta: Number(e.target.value) }))}
                    />
                  </label>
                  <label>
                    Age
                    <input
                      type="number"
                      min="18"
                      max="100"
                      value={pane.state.age}
                      onChange={(e) => pane.setter((s) => ({ ...s, age: Number(e.target.value) }))}
                    />
                  </label>
                </div>
                <div className="priority-sim-result">
                  <span>Clinical Acuity Score: <strong>{pane.evalRes.acuity.toFixed(1)} / 100</strong></span>
                  <small>{pane.evalRes.factors.join(' • ')}</small>
                </div>
              </div>
            ))}
          </div>
          <p className="whatif-helper" style={{ margin: '0.5rem 0 0' }}>
            Result: Even though both patients have identical predicted score <strong>{simA.riskScore.toFixed(1)}</strong>, <strong>{simWinner.name}</strong> is prioritized ahead of <strong>{simRunner.name}</strong> because current clinical acuity is <strong>{winAcuity.toFixed(1)}</strong> vs <strong>{loseAcuity.toFixed(1)}</strong>.
          </p>
        </div>
      )}

      {err && <div className="alert-banner">{err}</div>}

      {loading && queue.length === 0 ? (
        <div className="trend-empty-inline">Computing clinical acuity tie-breakers across MySQL patient records...</div>
      ) : queue.length === 0 ? (
        <div className="trend-empty-inline">No patients recorded yet. Score a patient assessment to populate the Physician Priority Queue.</div>
      ) : (
        <div className="priority-list">
          {queue.map((item) => (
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
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
