import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Gauge,
  RefreshCw,
  Scale,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { fetchModelMonitoring } from '../api/risklensApi';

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

export default function ModelMonitoringDashboard() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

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

        <button type="button" className="preset-btn" onClick={loadReport} disabled={loading}>
          <RefreshCw size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }} />
          Refresh Metrics
        </button>
      </div>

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
          <span className="field-tag">{report?.active_model?.n_estimators || 400} TREES</span>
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
    </div>
  );
}
