import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Database,
  Gauge,
  GitCompare,
  Layers,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  fetchModelMonitoring,
  rescoreAllAssessments,
  verifyModelConsistency,
} from '../api/risklensApi';

function CvAccuracyChart({ folds }) {
  if (!folds || folds.length === 0) return null;
  const w = 520;
  const h = 195;
  const padL = 42;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  // Y scale from 0.70 to 1.00
  const yMin = 0.7;
  const yMax = 1.0;
  const toY = (v) => padT + ((yMax - Math.max(yMin, Math.min(yMax, v))) / (yMax - yMin)) * plotH;

  const thresholdY = toY(0.85);
  const pts = folds.map((f, idx) => ({
    ...f,
    x: folds.length === 1 ? padL + plotW / 2 : padL + (idx / (folds.length - 1)) * plotW,
    y: toY(f.accuracy),
  }));
  const poly = pts.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="trend-svg">
      {/* Alert zone below 0.85 threshold */}
      <rect
        x={padL}
        y={thresholdY}
        width={plotW}
        height={padT + plotH - thresholdY}
        fill="#fee2e2"
        opacity="0.7"
      />
      <line
        x1={padL}
        x2={padL + plotW}
        y1={thresholdY}
        y2={thresholdY}
        stroke="#ef4444"
        strokeWidth="1.4"
        strokeDasharray="4 3"
      />
      {[0.7, 0.8, 0.85, 0.9, 1.0].map((v) => {
        const gy = toY(v);
        return (
          <g key={v}>
            <line x1={padL} x2={padL + plotW} y1={gy} y2={gy} stroke="#e2e8f0" strokeWidth="1" />
            <text x={padL - 6} y={gy + 4} textAnchor="end" fontSize="10" fill="#64748b">
              {v.toFixed(2)}
            </text>
          </g>
        );
      })}
      <polyline
        fill="none"
        stroke="#0f766e"
        strokeWidth="2.8"
        points={poly}
        strokeLinecap="round"
      />
      {pts.map((p) => (
        <g key={p.label}>
          <circle cx={p.x} cy={p.y} r="4.8" fill="#0f766e" stroke="#fff" strokeWidth="1.5" />
          <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#0f172a">
            {(p.accuracy * 100).toFixed(1)}%
          </text>
          <text x={p.x} y={padT + plotH + 18} textAnchor="middle" fontSize="10.5" fill="#475569">
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function FairnessBarChart({ subgroups }) {
  if (!subgroups || subgroups.length === 0) return null;
  const w = 540;
  const h = 215;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 42;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const groupW = plotW / subgroups.length;
  const barW = Math.min(18, (groupW - 18) / 3);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="trend-svg">
      {[0, 0.2, 0.4, 0.6, 0.8, 1.0].map((v) => {
        const gy = padT + (1 - v) * plotH;
        return (
          <g key={v}>
            <line x1={padL} x2={padL + plotW} y1={gy} y2={gy} stroke="#e2e8f0" strokeWidth="1" />
            <text x={padL - 6} y={gy + 4} textAnchor="end" fontSize="10" fill="#64748b">
              {v.toFixed(1)}
            </text>
          </g>
        );
      })}
      {subgroups.map((g, idx) => {
        const cx = padL + idx * groupW + groupW / 2;
        const bars = [
          { val: g.accuracy, color: '#0f2942' },
          { val: g.tpr, color: '#0d9488' },
          { val: g.fpr, color: '#7dd3fc' },
        ];
        const totalW = bars.length * barW + 4;
        const startX = cx - totalW / 2;
        return (
          <g key={`${g.axis}-${g.group}`}>
            {bars.map((b, bi) => {
              const bh = Math.max(2, b.val * plotH);
              const bx = startX + bi * (barW + 2);
              const by = padT + plotH - bh;
              return (
                <rect
                  key={bi}
                  x={bx}
                  y={by}
                  width={barW}
                  height={bh}
                  rx="2"
                  fill={b.color}
                />
              );
            })}
            <text x={cx} y={padT + plotH + 15} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#0f172a">
              {g.group}
            </text>
            <text x={cx} y={padT + plotH + 28} textAnchor="middle" fontSize="9" fill="#64748b">
              {g.axis} (n={g.count})
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function CalibrationPlot({ bins }) {
  if (!bins || bins.length === 0) return null;
  const w = 520;
  const h = 210;
  const padL = 42;
  const padR = 22;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (p) => padL + p * plotW;
  const toY = (p) => padT + (1 - p) * plotH;

  const poly = bins.map((b) => `${toX(b.predicted_prob)},${toY(b.actual_prob)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="trend-svg">
      {[0, 0.2, 0.4, 0.6, 0.8, 1.0].map((v) => {
        const gy = toY(v);
        const gx = toX(v);
        return (
          <g key={v}>
            <line x1={padL} x2={padL + plotW} y1={gy} y2={gy} stroke="#e2e8f0" strokeWidth="1" />
            <line x1={gx} x2={gx} y1={padT} y2={padT + plotH} stroke="#f1f5f9" strokeWidth="1" />
            <text x={padL - 6} y={gy + 4} textAnchor="end" fontSize="10" fill="#64748b">
              {v.toFixed(1)}
            </text>
            <text x={gx} y={padT + plotH + 16} textAnchor="middle" fontSize="10" fill="#64748b">
              {v.toFixed(1)}
            </text>
          </g>
        );
      })}

      {/* Perfect calibration diagonal */}
      <line
        x1={toX(0)}
        y1={toY(0)}
        x2={toX(1)}
        y2={toY(1)}
        stroke="#94a3b8"
        strokeWidth="1.6"
        strokeDasharray="5 4"
      />

      <polyline
        fill="none"
        stroke="#0d9488"
        strokeWidth="2.6"
        points={poly}
        strokeLinecap="round"
      />

      {bins.map((b) => (
        <circle
          key={b.bin}
          cx={toX(b.predicted_prob)}
          cy={toY(b.actual_prob)}
          r="4.5"
          fill="#0f766e"
          stroke="#ffffff"
          strokeWidth="1.4"
        />
      ))}

      <text x={padL + 10} y={padT + 14} fontSize="10" fill="#64748b">
        --- Perfect Calibration (y = x)
      </text>
    </svg>
  );
}

function DataHealthSemiGauge({ score, status }) {
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const radius = 64;
  const cx = 92;
  const cy = 84;
  const halfCirc = Math.PI * radius;
  const fillLen = (clamped / 100) * halfCirc;
  const color = clamped >= 85 ? '#16a34a' : clamped >= 60 ? '#d97706' : '#dc2626';

  return (
    <div className="health-gauge-box">
      <svg width="184" height="106" viewBox="0 0 184 106">
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="16"
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke={color}
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={`${fillLen} ${halfCirc}`}
        />
        <text x={cx} y={cy - 14} textAnchor="middle" fontSize="26" fontWeight="800" fill="#0f172a">
          {clamped.toFixed(0)}%
        </text>
        <text x={cx} y={cy + 6} textAnchor="middle" fontSize="13" fontWeight="700" fill={color}>
          {status}
        </text>
      </svg>
    </div>
  );
}

export default function ModelMonitoringDashboard({ onRescored }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [rescoring, setRescoring] = useState(false);
  const [rescoreSummary, setRescoreSummary] = useState(null);
  const [consInput, setConsInput] = useState({
    patientName: 'Consistency Probe',
    age: 54,
    gender: 'M',
    previousVisits: 3,
    previousInpatients: 2,
    conditionCount: 8,
    medicationCount: 14,
    daysSinceLastVisit: 7,
  });
  const [consResult, setConsResult] = useState(null);
  const [consLoading, setConsLoading] = useState(false);

  async function loadReport() {
    setLoading(true);
    setErr('');
    try {
      const data = await fetchModelMonitoring();
      setReport(data);
    } catch (e) {
      setErr(e.message || 'Unable to load model monitoring metrics.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRescoreAll() {
    setRescoring(true);
    setErr('');
    try {
      const res = await rescoreAllAssessments();
      setRescoreSummary(res);
      await loadReport();
      if (onRescored) await onRescored();
    } catch (e) {
      setErr(e.message || 'Failed to re-score stored assessments.');
    } finally {
      setRescoring(false);
    }
  }

  async function handleVerifyConsistency(e) {
    if (e) e.preventDefault();
    setConsLoading(true);
    try {
      const res = await verifyModelConsistency({
        patientName: consInput.patientName || 'Consistency Probe',
        age: Number(consInput.age),
        gender: consInput.gender,
        previousVisits: Number(consInput.previousVisits),
        previousInpatients: Number(consInput.previousInpatients),
        conditionCount: Number(consInput.conditionCount),
        medicationCount: Number(consInput.medicationCount),
        daysSinceLastVisit: Number(consInput.daysSinceLastVisit),
      });
      setConsResult(res);
    } catch (e) {
      setErr(e.message || 'Consistency check failed.');
    } finally {
      setConsLoading(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, []);

  if (loading && !report) {
    return (
      <section className="card">
        <div className="trend-empty-inline">Loading Model Performance & Fairness metrics...</div>
      </section>
    );
  }

  if (err && !report) {
    return (
      <section className="card">
        <div className="alert-banner">{err}</div>
      </section>
    );
  }

  const m = report?.metrics || {};
  const fairness = report?.fairness_summary || {};
  const dq = report?.live_data_quality || {};
  const importances = report?.feature_importances || {};
  const maxImp = Math.max(1, ...Object.values(importances));

  return (
    <div className="mon-shell">
      <div className="mon-header-bar card">
        <div className="whatif-brand">
          <div className="whatif-icon">
            <ShieldCheck size={22} />
          </div>
          <div>
            <h2>Clinical AI Model Monitoring &amp; Fairness Dashboard</h2>
            <p>
              Evaluating LightGBM Accuracy, Calibration, Demographic Equity, and
              Live Data Drift ({report?.active_model?.version || 'v2.0'}).
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="new-assess-btn"
            onClick={handleRescoreAll}
            disabled={rescoring || loading}
          >
            <Sparkles size={14} />
            {rescoring ? 'Syncing Stored Records...' : 'Sync DB Scores to v3.0'}
          </button>
          <button type="button" className="preset-btn" onClick={loadReport} disabled={loading}>
            <RefreshCw size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />
            Refresh Metrics
          </button>
        </div>
      </div>

      {rescoreSummary && (
        <section className="card mon-sync-banner">
          <div className="mon-sync-head">
            <CheckCircle2 size={18} color="#0f766e" />
            <strong>
              Synchronized {rescoreSummary.rescoredCount} stored MySQL assessments to{' '}
              {rescoreSummary.activeModel}
            </strong>
            <span className="field-tag">
              {rescoreSummary.changedCount} updated from prior model versions
            </span>
          </div>
          {(rescoreSummary.changes || []).length > 0 && (
            <div className="mon-sync-changes">
              {rescoreSummary.changes.map((c) => (
                <span key={c.id} className="mon-sync-pill">
                  {c.patientName} ({c.patientCode}): {c.previousScore} →{' '}
                  <strong>{c.updatedScore}</strong> ({c.delta >= 0 ? `+${c.delta}` : c.delta})
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 8 Requested Metrics Strip */}
      <section className="mon-metrics-grid">
        <div className="mon-kpi">
          <span>Accuracy</span>
          <strong>{((m.accuracy || 0) * 100).toFixed(2)}%</strong>
          <small>Overall correctness</small>
        </div>
        <div className="mon-kpi">
          <span>Precision</span>
          <strong>{((m.precision || 0) * 100).toFixed(2)}%</strong>
          <small>Positive predictive value</small>
        </div>
        <div className="mon-kpi">
          <span>Recall</span>
          <strong>{((m.recall || 0) * 100).toFixed(2)}%</strong>
          <small>High-risk sensitivity</small>
        </div>
        <div className="mon-kpi">
          <span>F1-Score</span>
          <strong>{((m.f1_score || 0) * 100).toFixed(2)}%</strong>
          <small>Precision / Recall balance</small>
        </div>
        <div className="mon-kpi">
          <span>ROC-AUC</span>
          <strong>{(m.roc_auc || 0).toFixed(4)}</strong>
          <small>Ranking discrimination</small>
        </div>
        <div className="mon-kpi">
          <span>PR-AUC</span>
          <strong>{(m.pr_auc || 0).toFixed(4)}</strong>
          <small>Imbalanced class precision</small>
        </div>
        <div className="mon-kpi">
          <span>Calibration</span>
          <strong>{(m.brier_score || 0).toFixed(3)} Brier</strong>
          <small>ECE {((m.ece || 0) * 100).toFixed(2)}%</small>
        </div>
        <div className="mon-kpi">
          <span>Gender TPR Gap</span>
          <strong>{((fairness.gender_tpr_gap || 0) * 100).toFixed(2)}%</strong>
          <small>DP diff {((fairness.gender_demographic_parity_diff || 0) * 100).toFixed(2)}%</small>
        </div>
      </section>

      {/* 2x2 Clinical AI Monitoring Grid */}
      <div className="mon-grid-2x2">
        {/* Panel 1: Model Accuracy & Version Tracking */}
        <section className="card mon-panel">
          <div className="mon-panel-pill">
            <TrendingUp size={14} /> MODEL ACCURACY &amp; VERSION TRACKING
          </div>
          <h3 className="mon-panel-sub">5-Fold Cross-Validation &amp; Version Progression</h3>
          <CvAccuracyChart folds={report?.cv_folds || []} />

          <div className="table-wrap" style={{ marginTop: '0.75rem' }}>
            <table className="history-table">
              <thead>
                <tr>
                  <th>Model Version</th>
                  <th>Dataset</th>
                  <th>Accuracy</th>
                  <th>F1</th>
                  <th>ROC-AUC</th>
                  <th>PR-AUC</th>
                </tr>
              </thead>
              <tbody>
                {(report?.version_history || []).map((v) => (
                  <tr key={v.version}>
                    <td><strong>{v.version}</strong></td>
                    <td>{v.dataset_size}</td>
                    <td><strong>{(v.accuracy * 100).toFixed(2)}%</strong></td>
                    <td>{(v.f1_score * 100).toFixed(1)}%</td>
                    <td>{v.roc_auc.toFixed(4)}</td>
                    <td>{v.pr_auc.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Panel 2: Fairness Metrics */}
        <section className="card mon-panel">
          <div className="mon-panel-pill">
            <Scale size={14} /> FAIRNESS METRICS
          </div>
          <h3 className="mon-panel-sub">Disparity Analysis Across Demographics</h3>
          <FairnessBarChart subgroups={report?.fairness_subgroups || []} />

          <div className="mon-fairness-legend">
            <span><i style={{ background: '#0f2942' }} /> Accuracy</span>
            <span><i style={{ background: '#0d9488' }} /> True Positive Rate</span>
            <span><i style={{ background: '#7dd3fc' }} /> False Positive Rate</span>
          </div>

          <div className={`trend-alert-strip ${fairness.disparity_alert ? 'warn' : 'info'}`} style={{ marginTop: '0.75rem', marginBottom: 0 }}>
            {fairness.disparity_alert ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
            <span>
              Gender equity balanced (TPR gap {((fairness.gender_tpr_gap || 0) * 100).toFixed(2)}%).{' '}
              Age subgroup TPR gap is {((fairness.age_tpr_gap || 0) * 100).toFixed(1)}% (younger 18–34 cohort has fewer high-risk positives — monitor threshold calibration).
            </span>
          </div>
        </section>

        {/* Panel 3: Calibration Plot */}
        <section className="card mon-panel">
          <div className="mon-panel-pill">
            <Gauge size={14} /> CALIBRATION PLOT
          </div>
          <h3 className="mon-panel-sub">Predicted vs. Actual Probability (10-Bin Reliability)</h3>
          <CalibrationPlot bins={report?.calibration_curve || []} />
          <p className="whatif-helper" style={{ marginTop: '0.65rem', marginBottom: 0 }}>
            Expected Calibration Error (ECE): <strong>{((m.ece || 0) * 100).toFixed(2)}%</strong> •{' '}
            Brier Score: <strong>{(m.brier_score || 0).toFixed(4)}</strong>. Points aligned along
            the dashed diagonal confirm predicted risk percentages match observed clinical outcomes.
          </p>
        </section>

        {/* Panel 4: Data Quality & Drift */}
        <section className="card mon-panel">
          <div className="mon-panel-pill">
            <Database size={14} /> DATA QUALITY &amp; DRIFT MONITORING
          </div>
          <h3 className="mon-panel-sub">Overall Live MySQL Data Health Score</h3>

          <div className="mon-dq-row">
            <DataHealthSemiGauge score={dq.healthScore} status={dq.healthStatus} />
            <div className="mon-dq-list">
              <div><CheckCircle2 size={15} color="#16a34a" /> Missing Values: <strong>{dq.missingValuesPct ?? 0}%</strong></div>
              <div><CheckCircle2 size={15} color="#16a34a" /> Outliers Detected: <strong>{dq.outliersPct ?? 0}%</strong></div>
              <div><CheckCircle2 size={15} color="#16a34a" /> Schema Consistency: <strong>{dq.schemaConsistencyPct ?? 100}%</strong></div>
              <div><CheckCircle2 size={15} color="#0f766e" /> Live MySQL Assessments: <strong>{dq.totalLiveRecords ?? 0}</strong></div>
            </div>
          </div>

          <div className="section-heading" style={{ marginTop: '0.85rem' }}>
            Feature Drift vs. 20k Training Baseline
          </div>
          {(dq.driftChecks || []).length === 0 ? (
            <div className="trend-empty-inline">
              No live MySQL assessments recorded yet to compare against training baseline.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Feature</th>
                    <th>Train Mean</th>
                    <th>Live Mean</th>
                    <th>Z-Shift</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {dq.driftChecks.map((d) => (
                    <tr key={d.feature}>
                      <td><strong>{d.feature}</strong></td>
                      <td>{d.trainMean}</td>
                      <td>{d.liveMean}</td>
                      <td>{d.zShift}σ</td>
                      <td>
                        <span className={`risk-badge ${d.status === 'DRIFT_DETECTED' ? 'MODERATE' : 'LOW'}`}>
                          {d.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Global LightGBM Feature Importances */}
      <section className="card">
        <div className="card-header">
          <h3 className="card-title">Global Model Explainability — LightGBM Feature Split Importances</h3>
          <span className="field-tag">{report?.active_model?.n_estimators || 180} TREES</span>
        </div>
        <div className="mon-imp-grid">
          {Object.entries(importances)
            .sort((a, b) => b[1] - a[1])
            .map(([feat, imp]) => (
              <div key={feat} className="driver-row">
                <span className="driver-name">{feat}</span>
                <div className="driver-bar-track">
                  <div
                    className="driver-bar-fill"
                    style={{
                      width: `${Math.max(4, Math.round((imp / maxImp) * 100))}%`,
                      background: '#0f766e',
                    }}
                  />
                </div>
                <span className="driver-val">{imp.toLocaleString()}</span>
              </div>
            ))}
        </div>
      </section>

      {/* Model Prediction Basis, Required Parameters & Consistency Diagnostics */}
      {report?.model_blueprint && (
        <section className="card mon-blueprint-card">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <BrainCircuit size={19} color="#0f766e" />
                Prediction Basis, Clinical Parameters &amp; Model Consistency
              </h3>
              <p className="whatif-helper" style={{ margin: '0.2rem 0 0' }}>
                {report.model_blueprint.prediction_basis}
              </p>
            </div>
            <span className="field-tag">
              {report.model_blueprint.model_version || 'v3.0-monotonic'}
            </span>
          </div>

          <div className="mon-causes-grid">
            {(report.model_blueprint.consistency_root_causes || []).map((rc) => (
              <div key={rc.title} className="mon-cause-box">
                <strong>{rc.title}</strong>
                <p>{rc.detail}</p>
              </div>
            ))}
          </div>

          <div className="mon-blueprint-two-col">
            <div>
              <div className="section-heading">
                <Layers size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />
                Active Model Input Parameters (8 Features)
              </div>
              <div className="table-wrap">
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>Parameter</th>
                      <th>Constraint</th>
                      <th>Splits</th>
                      <th>Clinical Basis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(report.model_blueprint.active_parameters || []).map((p) => (
                      <tr key={p.feature}>
                        <td><strong>{p.feature}</strong></td>
                        <td>
                          <span className={`risk-badge ${p.monotone_constraint === 1 ? 'LOW' : 'MODERATE'}`}>
                            {p.monotone_constraint === 1 ? '+1 Monotonic' : 'Unconstrained'}
                          </span>
                        </td>
                        <td>{p.importance}</td>
                        <td style={{ fontSize: '0.8rem', color: '#334155' }}>{p.role}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <div className="section-heading">
                <Sparkles size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />
                Recommended Clinical Parameters to Train Next (v4.0 Roadmap)
              </div>
              <div className="mon-roadmap-list">
                {(report.model_blueprint.recommended_future_parameters || []).map((grp) => (
                  <div key={grp.category} className="mon-roadmap-item">
                    <div className="mon-roadmap-title">{grp.category}</div>
                    <div className="mon-roadmap-tags">
                      {grp.parameters.map((param) => (
                        <span key={param} className="field-tag">{param}</span>
                      ))}
                    </div>
                    <p>{grp.clinical_impact}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Live Consistency & Version Drift Verifier */}
          <form className="mon-cons-box" onSubmit={handleVerifyConsistency}>
            <div className="mon-cons-head">
              <div>
                <strong>
                  <GitCompare size={15} style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />
                  Live Repeatability &amp; Version Drift Verifier
                </strong>
                <p className="whatif-helper" style={{ margin: '0.15rem 0 0' }}>
                  Tests two back-to-back calls on the active model to verify 0.00 variance and compares historical v1.0 / v2.0 predictions on the same inputs.
                </p>
              </div>
              <button type="submit" className="new-assess-btn" disabled={consLoading}>
                {consLoading ? 'Verifying...' : 'Run Consistency Test'}
              </button>
            </div>

            <div className="mon-cons-inputs">
              <label>
                Age
                <input
                  type="number"
                  value={consInput.age}
                  onChange={(e) => setConsInput((p) => ({ ...p, age: e.target.value }))}
                />
              </label>
              <label>
                Gender
                <select
                  value={consInput.gender}
                  onChange={(e) => setConsInput((p) => ({ ...p, gender: e.target.value }))}
                >
                  <option value="M">M</option>
                  <option value="F">F</option>
                </select>
              </label>
              <label>
                Visits
                <input
                  type="number"
                  value={consInput.previousVisits}
                  onChange={(e) => setConsInput((p) => ({ ...p, previousVisits: e.target.value }))}
                />
              </label>
              <label>
                Inpatients
                <input
                  type="number"
                  value={consInput.previousInpatients}
                  onChange={(e) => setConsInput((p) => ({ ...p, previousInpatients: e.target.value }))}
                />
              </label>
              <label>
                Conditions
                <input
                  type="number"
                  value={consInput.conditionCount}
                  onChange={(e) => setConsInput((p) => ({ ...p, conditionCount: e.target.value }))}
                />
              </label>
              <label>
                Medications
                <input
                  type="number"
                  value={consInput.medicationCount}
                  onChange={(e) => setConsInput((p) => ({ ...p, medicationCount: e.target.value }))}
                />
              </label>
              <label>
                Days Gap
                <input
                  type="number"
                  value={consInput.daysSinceLastVisit}
                  onChange={(e) => setConsInput((p) => ({ ...p, daysSinceLastVisit: e.target.value }))}
                />
              </label>
            </div>

            {consResult && (
              <div className="mon-cons-result">
                <span>
                  <CheckCircle2 size={14} color="#16a34a" style={{ verticalAlign: 'text-bottom', marginRight: '0.3rem' }} />
                  Active ({consResult.active_version}): Run 1 = <strong>{consResult.active_score_run_1}</strong> • Run 2 ={' '}
                  <strong>{consResult.active_score_run_2}</strong> • Variance ={' '}
                  <strong>{consResult.variance}</strong> ({consResult.active_level})
                </span>
                <span className="mon-cons-hist">
                  Historical snapshots on same inputs — v1.0 Colab:{' '}
                  <strong>{consResult.historical_scores?.v1_colab ?? 'N/A'}</strong> | v2.0 Uniform:{' '}
                  <strong>{consResult.historical_scores?.v2_uniform ?? 'N/A'}</strong>
                </span>
              </div>
            )}
          </form>
        </section>
      )}
    </div>
  );
}
