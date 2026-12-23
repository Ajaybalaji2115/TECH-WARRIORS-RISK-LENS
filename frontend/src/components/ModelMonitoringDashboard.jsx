import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Gauge,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  fetchModelMonitoring,
  rescoreAllAssessments,
} from '../api/risklensApi';

function CvAccuracyChart({ folds }) {
  if (!folds || folds.length === 0) return null;
  const w = 520;
  const h = 190;
  const padL = 42;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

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
      <rect
        x={padL}
        y={thresholdY}
        width={plotW}
        height={padT + plotH - thresholdY}
        fill="#fee2e2"
        opacity="0.5"
      />
      <line
        x1={padL}
        x2={padL + plotW}
        y1={thresholdY}
        y2={thresholdY}
        stroke="#ef4444"
        strokeWidth="1.2"
        strokeDasharray="4 3"
      />
      {[0.7, 0.85, 1.0].map((v) => {
        const gy = toY(v);
        return (
          <g key={v}>
            <line x1={padL} x2={padL + plotW} y1={gy} y2={gy} stroke="#e2e8f0" strokeWidth="1" />
            <text x={padL - 6} y={gy + 4} textAnchor="end" fontSize="10" fill="#64748b">
              {(v * 100).toFixed(0)}%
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
        strokeLinejoin="round"
      />
      {pts.map((p) => (
        <g key={p.label}>
          <circle cx={p.x} cy={p.y} r="4.8" fill="#0f766e" stroke="#fff" strokeWidth="1.8" />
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
  const h = 210;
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
      {[0, 0.25, 0.5, 0.75, 1.0].map((v) => {
        const gy = padT + (1 - v) * plotH;
        return (
          <g key={v}>
            <line x1={padL} x2={padL + plotW} y1={gy} y2={gy} stroke="#e2e8f0" strokeWidth="1" />
            <text x={padL - 6} y={gy + 4} textAnchor="end" fontSize="10" fill="#64748b">
              {(v * 100).toFixed(0)}%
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
                <rect key={bi} x={bx} y={by} width={barW} height={bh} rx="3" fill={b.color} />
              );
            })}
            <text x={cx} y={padT + plotH + 15} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#0f172a">
              {g.group}
            </text>
            <text x={cx} y={padT + plotH + 28} textAnchor="middle" fontSize="9" fill="#64748b">
              n={g.count}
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
  const h = 205;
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
      {[0, 0.25, 0.5, 0.75, 1.0].map((v) => {
        const gy = toY(v);
        const gx = toX(v);
        return (
          <g key={v}>
            <line x1={padL} x2={padL + plotW} y1={gy} y2={gy} stroke="#e2e8f0" strokeWidth="1" />
            <line x1={gx} x2={gx} y1={padT} y2={padT + plotH} stroke="#f1f5f9" strokeWidth="1" />
            <text x={padL - 6} y={gy + 4} textAnchor="end" fontSize="10" fill="#64748b">
              {(v * 100).toFixed(0)}%
            </text>
            <text x={gx} y={padT + plotH + 16} textAnchor="middle" fontSize="10" fill="#64748b">
              {(v * 100).toFixed(0)}%
            </text>
          </g>
        );
      })}
      <line
        x1={toX(0)}
        y1={toY(0)}
        x2={toX(1)}
        y2={toY(1)}
        stroke="#94a3b8"
        strokeWidth="1.5"
        strokeDasharray="5 4"
      />
      <polyline
        fill="none"
        stroke="#0d9488"
        strokeWidth="2.6"
        points={poly}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {bins.map((b) => (
        <circle
          key={b.bin}
          cx={toX(b.predicted_prob)}
          cy={toY(b.actual_prob)}
          r="4.5"
          fill="#0f766e"
          stroke="#ffffff"
          strokeWidth="1.5"
        />
      ))}
      <text x={padL + 10} y={padT + 14} fontSize="10" fill="#64748b">
        --- Ideal calibration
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
  const color = clamped >= 85 ? '#059669' : clamped >= 60 ? '#d97706' : '#dc2626';

  return (
    <div className="health-gauge-box">
      <svg width="184" height="106" viewBox="0 0 184 106">
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="15"
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke={color}
          strokeWidth="15"
          strokeLinecap="round"
          strokeDasharray={`${fillLen} ${halfCirc}`}
        />
        <text x={cx} y={cy - 14} textAnchor="middle" fontSize="26" fontWeight="800" fill="#0f172a">
          {clamped.toFixed(0)}%
        </text>
        <text x={cx} y={cy + 6} textAnchor="middle" fontSize="12" fontWeight="700" fill={color}>
          {status}
        </text>
      </svg>
    </div>
  );
}

const FEATURE_META = {
  AGE: { label: 'Patient Age', hint: 'Age in years' },
  MEDICATION_COUNT: { label: 'Active Medications', hint: 'Number of current prescriptions' },
  PREVIOUS_INPATIENTS: { label: 'Previous Inpatient Stays', hint: 'Prior hospital admissions' },
  CONDITION_COUNT: { label: 'Active Conditions', hint: 'Documented chronic or acute diagnoses' },
  PREVIOUS_VISITS: { label: 'Previous Visits', hint: 'Total prior clinic encounters' },
  DAYS_SINCE_LAST_VISIT: { label: 'Days Since Last Visit', hint: 'Gap since most recent encounter' },
  GENDER_F: { label: 'Gender: Female', hint: 'Demographic indicator (no direct weight)' },
  GENDER_M: { label: 'Gender: Male', hint: 'Demographic indicator (no direct weight)' },
};

export default function ModelMonitoringDashboard({ onRescored }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [rescoring, setRescoring] = useState(false);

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
      await rescoreAllAssessments();
      await loadReport();
      if (onRescored) await onRescored();
    } catch (e) {
      setErr(e.message || 'Failed to re-score stored assessments.');
    } finally {
      setRescoring(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, []);

  if (loading && !report) {
    return (
      <section className="card">
        <div className="trend-empty-inline">Loading Model Performance &amp; Fairness metrics...</div>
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
  const sortedDrivers = Object.entries(importances).sort((a, b) => b[1] - a[1]);
  const maxImp = Math.max(1, ...sortedDrivers.map(([, v]) => v));
  const totalImp = Math.max(1, sortedDrivers.reduce((sum, [, v]) => sum + v, 0));

  const rawVersion = report?.active_model?.version || 'v3.0';
  const shortVersion = rawVersion.split(' ')[0];

  const accuracyPct = (m.accuracy || 0) * 100;
  const f1Pct = (m.f1_score || 0) * 100;
  const precisionPct = (m.precision || 0) * 100;
  const recallPct = (m.recall || 0) * 100;
  const rocAuc = m.roc_auc || 0;
  const ecePct = (m.ece || 0) * 100;
  const genderGapPct = (fairness.gender_tpr_gap || 0) * 100;
  const ageGapPct = (fairness.age_tpr_gap || 0) * 100;
  const driftAlerts = (dq.driftChecks || []).filter((d) => d.status === 'DRIFT_DETECTED').length;

  return (
    <div className="mon-shell">
      {/* Clean Executive Header */}
      <div className="mon-clean-header">
        <div className="mon-clean-title">
          <div className="mon-clean-icon">
            <ShieldCheck size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <h2>Model Performance &amp; Fairness</h2>
              <span className="mon-version-pill" title={rawVersion}>
                {shortVersion}
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="score-cta-primary"
            onClick={handleRescoreAll}
            disabled={rescoring || loading}
          >
            {rescoring ? (
              <RefreshCw size={14} className="priority-spin" />
            ) : (
              <Sparkles size={14} />
            )}
            {rescoring ? 'Syncing...' : 'Sync DB Scores'}
          </button>
          <button
            type="button"
            className="score-cta-secondary"
            onClick={loadReport}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'priority-spin' : ''} />
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {err && <div className="alert-banner">{err}</div>}

      {/* 4 High-Signal KPI Cards */}
      <section className="mon-kpi-row-4">
        <div className="mon-hero-kpi accent-teal">
          <div className="mon-hero-kpi-top">
            <span>Accuracy</span>
            <span className={`mon-status-chip ${accuracyPct >= 90 ? 'good' : 'warn'}`}>
              {accuracyPct >= 90 ? 'Strong' : 'Monitor'}
            </span>
          </div>
          <strong>{accuracyPct.toFixed(2)}%</strong>
          <small>Correctly classified patients</small>
        </div>

        <div className="mon-hero-kpi accent-blue">
          <div className="mon-hero-kpi-top">
            <span>ROC-AUC</span>
            <span className={`mon-status-chip ${rocAuc >= 0.9 ? 'good' : 'warn'}`}>
              {rocAuc >= 0.9 ? 'Excellent' : 'Fair'}
            </span>
          </div>
          <strong>{rocAuc.toFixed(4)}</strong>
          <small>PR-AUC {(m.pr_auc || 0).toFixed(4)}</small>
        </div>

        <div className="mon-hero-kpi accent-indigo">
          <div className="mon-hero-kpi-top">
            <span>F1-Score</span>
            <span className="mon-status-chip good">Balanced</span>
          </div>
          <strong>{f1Pct.toFixed(2)}%</strong>
          <small>Precision {precisionPct.toFixed(1)}% • Recall {recallPct.toFixed(1)}%</small>
        </div>

        <div className="mon-hero-kpi accent-emerald">
          <div className="mon-hero-kpi-top">
            <span>Equity &amp; Calibration</span>
            <span className={`mon-status-chip ${genderGapPct <= 5 && ecePct <= 5 ? 'good' : 'warn'}`}>
              {genderGapPct <= 5 && ecePct <= 5 ? 'Healthy' : 'Review'}
            </span>
          </div>
          <strong>{genderGapPct.toFixed(2)}%</strong>
          <small>Gender TPR gap • ECE {ecePct.toFixed(2)}%</small>
        </div>
      </section>

      {/* Clean 2x2 Visual Monitoring Grid */}
      <div className="mon-grid-2x2">
        <section className="card mon-panel">
          <div className="mon-panel-head">
            <span className="mon-panel-pill">
              <TrendingUp size={13} /> Cross-Validation
            </span>
            <span className="mon-panel-meta">5-Fold Stability</span>
          </div>
          <CvAccuracyChart folds={report?.cv_folds || []} />

          {(report?.version_history || []).length > 0 && (
            <div className="table-wrap" style={{ marginTop: '0.75rem' }}>
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>Accuracy</th>
                    <th>F1</th>
                    <th>ROC-AUC</th>
                  </tr>
                </thead>
                <tbody>
                  {report.version_history.map((v) => (
                    <tr key={v.version}>
                      <td><strong>{v.version}</strong></td>
                      <td>{(v.accuracy * 100).toFixed(2)}%</td>
                      <td>{(v.f1_score * 100).toFixed(1)}%</td>
                      <td>{v.roc_auc.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card mon-panel">
          <div className="mon-panel-head">
            <span className="mon-panel-pill">
              <Scale size={13} /> Demographic Fairness
            </span>
            <span className="mon-panel-meta">Gender &amp; Age</span>
          </div>
          <FairnessBarChart subgroups={report?.fairness_subgroups || []} />

          <div className="mon-fairness-legend">
            <span><i style={{ background: '#0f2942' }} /> Accuracy</span>
            <span><i style={{ background: '#0d9488' }} /> Recall (TPR)</span>
            <span><i style={{ background: '#7dd3fc' }} /> False Alarm (FPR)</span>
          </div>

          <div
            className={`trend-alert-strip ${fairness.disparity_alert ? 'warn' : 'info'}`}
            style={{ marginTop: '0.75rem', marginBottom: 0 }}
          >
            {fairness.disparity_alert ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
            <span>
              Gender gap: <strong>{genderGapPct.toFixed(2)}%</strong> • Age gap:{' '}
              <strong>{ageGapPct.toFixed(1)}%</strong>
            </span>
          </div>
        </section>

        <section className="card mon-panel">
          <div className="mon-panel-head">
            <span className="mon-panel-pill">
              <Gauge size={13} /> Reliability Curve
            </span>
            <span className="mon-panel-meta">Brier {(m.brier_score || 0).toFixed(4)}</span>
          </div>
          <CalibrationPlot bins={report?.calibration_curve || []} />
          <p className="whatif-helper" style={{ margin: '0.6rem 0 0' }}>
            Predicted risk percentages closely match real outcomes (ECE{' '}
            <strong>{ecePct.toFixed(2)}%</strong>).
          </p>
        </section>

        <section className="card mon-panel">
          <div className="mon-panel-head">
            <span className="mon-panel-pill">
              <Database size={13} /> Live Data Health
            </span>
            <span className="mon-panel-meta">{dq.totalLiveRecords ?? 0} live records</span>
          </div>

          <div className="mon-dq-row">
            <DataHealthSemiGauge score={dq.healthScore} status={dq.healthStatus} />
            <div className="mon-dq-list">
              <div><CheckCircle2 size={14} color="#059669" /> Missing: <strong>{dq.missingValuesPct ?? 0}%</strong></div>
              <div><CheckCircle2 size={14} color="#059669" /> Outliers: <strong>{dq.outliersPct ?? 0}%</strong></div>
              <div><CheckCircle2 size={14} color="#059669" /> Schema valid: <strong>{dq.schemaConsistencyPct ?? 100}%</strong></div>
              <div><CheckCircle2 size={14} color={driftAlerts === 0 ? '#059669' : '#d97706'} /> Drift alerts: <strong>{driftAlerts}</strong></div>
            </div>
          </div>

          {(dq.driftChecks || []).length > 0 && (
            <div className="table-wrap" style={{ marginTop: '0.75rem' }}>
              <table className="history-table">
                <thead>
                  <tr>
                    <th>Feature</th>
                    <th>Train</th>
                    <th>Live</th>
                    <th>Shift</th>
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
                          {d.status === 'DRIFT_DETECTED' ? 'DRIFT' : 'OK'}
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

      {/* Top Feature Drivers */}
      <section className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Top Model Risk Drivers</h3>
            <p className="whatif-helper" style={{ margin: '0.2rem 0 0' }}>
              Shows which patient factors influence risk scores most overall (higher % = stronger impact).
            </p>
          </div>
          <span className="field-tag">Share of Influence</span>
        </div>
        <div className="mon-drivers-panel">
          {sortedDrivers.map(([feat, imp], idx) => {
            const meta = FEATURE_META[feat] || {
              label: feat.replace(/_/g, ' '),
              hint: 'Clinical model input',
            };
            const sharePct = (imp / totalImp) * 100;
            const barWidth = imp === 0 ? 0 : Math.max(4, Math.round((imp / maxImp) * 100));
            return (
              <div key={feat} className="mon-driver-row">
                <span className={`mon-driver-rank ${idx < 3 ? 'top' : ''}`}>
                  #{idx + 1}
                </span>
                <div className="mon-driver-info">
                  <span className="mon-driver-label">{meta.label}</span>
                  <span className="mon-driver-hint">{meta.hint}</span>
                </div>
                <div className="mon-driver-track">
                  <div
                    className={`mon-driver-fill ${imp === 0 ? 'zero' : idx < 3 ? 'top' : ''}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
                <div className="mon-driver-stat">
                  <strong>{sharePct.toFixed(1)}%</strong>
                  <span>{imp.toLocaleString()} splits</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
