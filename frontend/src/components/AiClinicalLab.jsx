import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  CalendarClock,
  Pill,
  ShieldAlert,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import { analyzeMedSafety, forecastTrajectory } from '../api/risklensApi';

const MED_LIST_SAMPLES = [
  {
    label: 'CHF + Polypharmacy Regimen',
    text: 'Furosemide 40mg, Lisinopril 20mg, Carvedilol 12.5mg, Spironolactone 25mg, Apixaban 5mg, Metformin 1000mg, Empagliflozin 10mg, Atorvastatin 40mg, Potassium Chloride 20mEq, Pantoprazole 40mg, Aspirin 81mg',
  },
  {
    label: 'Diabetes + Neuropathy Regimen',
    text: 'Metformin 1000mg, Glimepiride 2mg, Telmisartan 40mg, Rosuvastatin 20mg, Pregabalin 75mg, Aspirin 75mg, Omeprazole 20mg',
  },
];

function DualTrajectoryChart({ horizons }) {
  if (!horizons || horizons.length === 0) return null;
  const w = 520;
  const h = 190;
  const padL = 38;
  const padR = 26;
  const padT = 20;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (idx) => padL + (idx / Math.max(1, horizons.length - 1)) * plotW;
  const toY = (val) => padT + ((100 - Math.max(0, Math.min(100, val))) / 100) * plotH;

  const sqPts = horizons.map((pt, idx) => `${toX(idx)},${toY(pt.status_quo)}`).join(' ');
  const ivPts = horizons.map((pt, idx) => `${toX(idx)},${toY(pt.intervention)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="ailab-chart-svg" role="img" aria-label="90-day risk trajectory forecast">
      {[20, 40, 60, 80].map((tick) => {
        const y = toY(tick);
        return (
          <g key={tick}>
            <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
            <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#64748b">
              {tick}
            </text>
          </g>
        );
      })}
      <polyline fill="none" stroke="#dc2626" strokeWidth="2.5" strokeDasharray="6 4" points={sqPts} />
      <polyline fill="none" stroke="#0f766e" strokeWidth="3" points={ivPts} />
      {horizons.map((pt, idx) => {
        const x = toX(idx);
        const ySq = toY(pt.status_quo);
        const yIv = toY(pt.intervention);
        return (
          <g key={pt.day}>
            <circle cx={x} cy={ySq} r="4.5" fill="#dc2626" stroke="#fff" strokeWidth="1.5" />
            <text x={x} y={Math.max(12, ySq - 8)} textAnchor="middle" fontSize="10" fontWeight="700" fill="#b91c1c">
              {pt.status_quo.toFixed(1)}
            </text>
            <circle cx={x} cy={yIv} r="4.5" fill="#0f766e" stroke="#fff" strokeWidth="1.5" />
            <text x={x} y={Math.min(h - 14, yIv + 15)} textAnchor="middle" fontSize="10" fontWeight="700" fill="#0f766e">
              {pt.intervention.toFixed(1)}
            </text>
            <text x={x} y={h - 6} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#334155">
              {pt.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export default function AiClinicalLab({ assessments, selectedAssessment, onSelectAssessment }) {
  const active = selectedAssessment || assessments[0] || null;

  const [forecast, setForecast] = useState(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState('');

  const [medsText, setMedsText] = useState('');
  const [medAudit, setMedAudit] = useState(null);
  const [medLoading, setMedLoading] = useState(false);
  const [medError, setMedError] = useState('');

  if (!active) {
    return (
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <BrainCircuit size={20} color="#0f766e" />
            AI Clinical Lab
          </h2>
        </div>
        <div className="trend-empty-inline">
          Submit or select at least one patient assessment to run the 90-Day Trajectory Forecaster and Polypharmacy Safety Auditor.
        </div>
      </section>
    );
  }

  async function handleRunForecast() {
    setForecastLoading(true);
    setForecastError('');
    try {
      const data = await forecastTrajectory(active.patientCode);
      setForecast(data);
    } catch (err) {
      setForecastError(err.message || 'Trajectory forecast failed.');
    } finally {
      setForecastLoading(false);
    }
  }

  async function handleRunMedAudit(e) {
    e.preventDefault();
    setMedLoading(true);
    setMedError('');
    try {
      const data = await analyzeMedSafety(active.id, medsText);
      setMedAudit(data);
    } catch (err) {
      setMedError(err.message || 'Medication safety audit failed.');
    } finally {
      setMedLoading(false);
    }
  }

  return (
    <div className="ailab-shell">
      {/* Header Bar */}
      <section className="card act-header-card">
        <div className="whatif-brand">
          <div className="whatif-icon">
            <BrainCircuit size={22} />
          </div>
          <div>
            <h2>AI Clinical Lab (LightGBM + NVIDIA NIM)</h2>
            <p>
              Forward 30/60/90-day risk trajectory forecasting and AI polypharmacy drug-safety auditing.
            </p>
          </div>
        </div>

        <div className="trend-patient-select">
          <select
            aria-label="Select patient assessment for AI Lab"
            value={active.id}
            onChange={(e) => {
              const found = assessments.find((a) => String(a.id) === e.target.value);
              if (found) {
                onSelectAssessment(found);
                setForecast(null);
                setMedAudit(null);
              }
            }}
          >
            {assessments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.patientName} ({a.patientCode}) — Score {a.riskScore.toFixed(1)} • {a.medicationCount} meds
              </option>
            ))}
          </select>
        </div>
      </section>

      <div className="ailab-two-col">
        {/* Card 1: 30/60/90-Day Dual-Trajectory Forecaster */}
        <section className="card ailab-panel">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <CalendarClock size={18} color="#0f766e" />
                30 / 60 / 90-Day Risk Trajectory Forecaster
              </h3>
              <p className="whatif-helper" style={{ margin: '0.2rem 0 0' }}>
                Compares Status Quo drift vs Active Intervention using LightGBM + NVIDIA NIM.
              </p>
            </div>
            <button
              type="button"
              className="new-assess-btn"
              disabled={forecastLoading}
              onClick={handleRunForecast}
            >
              <Sparkles size={14} />
              {forecastLoading ? 'Forecasting...' : 'Run 90-Day Forecast'}
            </button>
          </div>

          {forecastError && <div className="alert-banner">{forecastError}</div>}

          {!forecast ? (
            <div className="trend-empty-inline">
              Click <strong>Run 90-Day Forecast</strong> for <strong>{active.patientName}</strong> to simulate 30/60/90-day readmission &amp; risk divergence.
            </div>
          ) : (
            <div className="ailab-results">
              <div className="ailab-kpi-strip">
                <div className="ailab-mini-kpi">
                  <span>Day 90 Status Quo</span>
                  <strong style={{ color: '#dc2626' }}>{forecast.status_quo_day90?.toFixed(1)}</strong>
                </div>
                <div className="ailab-mini-kpi">
                  <span>Day 90 With Care Plan</span>
                  <strong style={{ color: '#0f766e' }}>{forecast.intervention_day90?.toFixed(1)}</strong>
                </div>
                <div className="ailab-mini-kpi">
                  <span>Net 90d Reduction</span>
                  <strong style={{ color: '#0369a1' }}>
                    <TrendingDown size={14} style={{ verticalAlign: 'middle' }} /> {forecast.net_90_day_benefit?.toFixed(1)} pts
                  </strong>
                </div>
                <div className="ailab-mini-kpi">
                  <span>Action Window</span>
                  <strong>{forecast.inflection_window}</strong>
                </div>
              </div>

              <div className="ailab-chart-wrap">
                <DualTrajectoryChart horizons={forecast.horizons} />
                <div className="ailab-chart-legend">
                  <span><span className="ailab-dot sq" /> Status Quo (No Intervention)</span>
                  <span><span className="ailab-dot iv" /> Active Intervention</span>
                  <span className="field-tag">{forecast.engine_source}</span>
                </div>
              </div>

              <p className="ailab-narrative">{forecast.forecast_summary}</p>

              <div className="ailab-milestones">
                <div><strong>Day 30:</strong> {forecast.milestone_actions?.day_30}</div>
                <div><strong>Day 60:</strong> {forecast.milestone_actions?.day_60}</div>
                <div><strong>Day 90:</strong> {forecast.milestone_actions?.day_90}</div>
              </div>
            </div>
          )}
        </section>

        {/* Card 2: AI Polypharmacy & Medication Interaction Safety Analyzer */}
        <section className="card ailab-panel">
          <div className="card-header">
            <div>
              <h3 className="card-title">
                <Pill size={18} color="#0f766e" />
                AI Polypharmacy &amp; Drug Safety Auditor
              </h3>
              <p className="whatif-helper" style={{ margin: '0.2rem 0 0' }}>
                Audits {active.medicationCount} active medications across {active.conditionCount} conditions (Age {active.age}).
              </p>
            </div>
            <div className="preset-row">
              {MED_LIST_SAMPLES.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  className="preset-btn"
                  onClick={() => setMedsText(s.text)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleRunMedAudit} className="ailab-med-form">
            <textarea
              className="ai-extract-textarea"
              rows={2}
              value={medsText}
              onChange={(e) => setMedsText(e.target.value)}
              placeholder="Optional: paste patient's medication list (or leave blank to audit overall polypharmacy burden)..."
            />
            <button type="submit" className="new-assess-btn" disabled={medLoading}>
              <ShieldAlert size={14} />
              {medLoading ? 'Auditing Medications...' : 'Run AI Med Safety Audit'}
            </button>
          </form>

          {medError && <div className="alert-banner" style={{ marginTop: '0.65rem' }}>{medError}</div>}

          {!medAudit ? (
            <div className="trend-empty-inline" style={{ marginTop: '0.8rem' }}>
              Click <strong>Run AI Med Safety Audit</strong> to detect drug-class risks, deprescribing targets, and age/renal cautions.
            </div>
          ) : (
            <div className="ailab-results" style={{ marginTop: '0.8rem' }}>
              <div className="ai-briefing-head">
                <div>
                  <strong>Polypharmacy Grade:</strong>{' '}
                  <span className={`risk-badge ${medAudit.polypharmacy_grade === 'CRITICAL' || medAudit.polypharmacy_grade === 'HIGH' ? 'HIGH' : medAudit.polypharmacy_grade === 'MODERATE' ? 'MODERATE' : 'LOW'}`}>
                    {medAudit.polypharmacy_grade}
                  </span>
                </div>
                <span className="field-tag">{medAudit.engine_source}</span>
              </div>

              <p className="ailab-narrative">{medAudit.risk_summary}</p>

              <div className="ailab-interactions">
                {(medAudit.interactions || []).map((item, idx) => (
                  <div key={idx} className="ailab-interaction-card">
                    <div className="ailab-int-top">
                      <strong>
                        <AlertTriangle size={14} color={item.severity === 'HIGH' ? '#dc2626' : '#d97706'} style={{ verticalAlign: 'text-bottom', marginRight: '0.3rem' }} />
                        {item.title}
                      </strong>
                      <span className={`risk-badge ${item.severity}`}>{item.severity}</span>
                    </div>
                    {item.drugs_or_classes && (
                      <div className="field-tag" style={{ margin: '0.25rem 0' }}>{item.drugs_or_classes}</div>
                    )}
                    <p>{item.clinical_risk}</p>
                    <div className="ailab-int-action">
                      <Activity size={12} color="#0f766e" /> <span>{item.suggested_action}</span>
                    </div>
                  </div>
                ))}
              </div>

              {medAudit.deprescribing_opportunities?.length > 0 && (
                <div className="ailab-caution-box">
                  <strong>Deprescribing Opportunities:</strong>
                  <ul>
                    {medAudit.deprescribing_opportunities.map((d, i) => <li key={i}>{d}</li>)}
                  </ul>
                </div>
              )}

              {medAudit.age_renal_cautions?.length > 0 && (
                <div className="ai-sbar-watchlist">
                  <strong>Age &amp; Renal Cautions:</strong>
                  <ul>
                    {medAudit.age_renal_cautions.map((c, i) => <li key={i}>{c}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
