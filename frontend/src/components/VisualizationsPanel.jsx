import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

export default function VisualizationsPanel({ assessment }) {
  const [showGaugesTable, setShowGaugesTable] = useState(false);
  const [showScoreTable, setShowScoreTable] = useState(true);

  if (!assessment) {
    return (
      <section className="viz-section">
        <h2 className="viz-heading">Visualizations</h2>
        <div className="viz-card">
          <div className="trend-empty-inline">
            Submit or select a patient assessment to render the clean clinical
            gauges, score vs 100 donut, and prediction pipeline.
          </div>
        </div>
      </section>
    );
  }

  const score = Math.max(0, Math.min(100, Number(assessment.riskScore) || 0));
  const gap = Math.max(0, Number((100 - score).toFixed(2)));
  const probPct = Number((assessment.riskProbability * 100).toFixed(1));

  // Top clinical gauges mapped from the patient's key model drivers
  const gauges = [
    {
      name: 'Days Since Visit',
      value: assessment.daysSinceLastVisit,
      max: 365,
      color: '#0891b2',
      unit: 'days',
    },
    {
      name: 'Active Meds',
      value: assessment.medicationCount,
      max: 48,
      color: '#eab308',
      unit: 'meds',
    },
    {
      name: 'Patient Age',
      value: assessment.age,
      max: 100,
      color: '#1e3a8a',
      unit: 'yrs',
    },
  ];

  // Donut SVG geometry
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const scoreDash = (score / 100) * circumference;

  const scoreAccent =
    assessment.riskLevel === 'HIGH'
      ? '#dc2626'
      : assessment.riskLevel === 'MODERATE'
      ? '#0891b2'
      : '#16a34a';

  const bandColor =
    assessment.riskLevel === 'HIGH'
      ? '#dc2626'
      : assessment.riskLevel === 'MODERATE'
      ? '#d97706'
      : '#16a34a';

  const bandLabel =
    assessment.riskLevel === 'HIGH'
      ? 'High'
      : assessment.riskLevel === 'MODERATE'
      ? 'Moderate'
      : 'Low';

  return (
    <section className="viz-section">
      <h2 className="viz-heading">Visualizations</h2>

      <div className="viz-grid">
        {/* Top-Left: Clinical gauges */}
        <div className="viz-card">
          <h3 className="viz-card-title">Clinical gauges</h3>

          <div className="viz-bars-list">
            {gauges.map((g) => {
              const pct = Math.min(100, Math.max(4, (g.value / g.max) * 100));
              return (
                <div key={g.name} className="viz-bar-item">
                  <div className="viz-bar-meta">
                    <span>{g.name}</span>
                    <span>{g.value}</span>
                  </div>
                  <div className="viz-bar-track">
                    <div
                      className="viz-bar-fill"
                      style={{ width: `${pct}%`, background: g.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="viz-toggle-btn"
            onClick={() => setShowGaugesTable((v) => !v)}
          >
            View data table
            {showGaugesTable ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showGaugesTable && (
            <table className="viz-mini-table">
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                {gauges.map((g) => (
                  <tr key={g.name}>
                    <td>{g.name}</td>
                    <td>
                      {g.value} {g.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Top-Right: Score vs 100 */}
        <div className="viz-card">
          <h3 className="viz-card-title">Score vs 100</h3>

          <div className="viz-donut-row">
            <div className="viz-donut-wrap">
              <svg width="148" height="148" viewBox="0 0 148 148">
                <circle
                  cx="74"
                  cy="74"
                  r={radius}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="22"
                />
                <circle
                  cx="74"
                  cy="74"
                  r={radius}
                  fill="none"
                  stroke="#0891b2"
                  strokeWidth="22"
                  strokeDasharray={`${scoreDash} ${circumference}`}
                  transform="rotate(-90 74 74)"
                  style={{ transition: 'stroke-dasharray 0.45s ease' }}
                />
              </svg>
              <div className="viz-donut-center">
                <strong>100</strong>
                <span>total</span>
              </div>
            </div>

            <div className="viz-donut-legend">
              <div className="viz-legend-row">
                <span className="viz-legend-label">
                  <span className="viz-dot" style={{ background: '#0891b2' }} />
                  Score
                </span>
                <span>
                  {score.toFixed(1)} ({score.toFixed(1)}%)
                </span>
              </div>
              <div className="viz-legend-row">
                <span className="viz-legend-label">
                  <span className="viz-dot" style={{ background: '#e2e8f0' }} />
                  Gap
                </span>
                <span>
                  {gap.toFixed(1)} ({gap.toFixed(1)}%)
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="viz-toggle-btn"
            onClick={() => setShowScoreTable((v) => !v)}
          >
            View data table
            {showScoreTable ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showScoreTable && (
            <table className="viz-mini-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Score</td>
                  <td>
                    {score.toFixed(1)} ({score.toFixed(1)}%)
                  </td>
                </tr>
                <tr>
                  <td>Gap</td>
                  <td>
                    {gap.toFixed(1)} ({gap.toFixed(1)}%)
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>

        {/* Bottom-Left: Clinical Score single bar */}
        <div className="viz-card viz-score-strip">
          <h3 className="viz-card-title">Clinical Score</h3>
          <div className="viz-bar-meta" style={{ marginTop: '0.5rem' }}>
            <span>Score</span>
            <span style={{ fontWeight: 700 }}>{score.toFixed(1)} /100</span>
          </div>
          <div className="viz-bar-track" style={{ height: '12px' }}>
            <div
              className="viz-bar-fill"
              style={{ width: `${Math.max(4, score)}%`, background: scoreAccent === '#0891b2' ? '#d97706' : scoreAccent }}
            />
          </div>
        </div>

        {/* Bottom-Right: Clean 4-Node Pipeline */}
        <div className="viz-flow-wrap">
          <div className="viz-flow-node" style={{ borderColor: '#1e3a8a', color: '#1e3a8a' }}>
            <span className="viz-flow-k">Conditions / Visits</span>
            <strong>
              {assessment.conditionCount} / {assessment.previousVisits}
            </strong>
          </div>
          <span className="viz-flow-arrow">→</span>
          <div className="viz-flow-node" style={{ borderColor: '#0891b2', color: '#0891b2' }}>
            <span className="viz-flow-k">Days Gap / Meds</span>
            <strong>
              {assessment.daysSinceLastVisit}d / {assessment.medicationCount}
            </strong>
          </div>
          <span className="viz-flow-arrow">→</span>
          <div className="viz-flow-node" style={{ borderColor: '#f59e0b', color: '#d97706' }}>
            <span className="viz-flow-k">Answer</span>
            <strong>{probPct}% risk est</strong>
          </div>
          <span className="viz-flow-arrow">→</span>
          <div className="viz-flow-node" style={{ borderColor: bandColor, color: bandColor }}>
            <span className="viz-flow-k">Band</span>
            <strong>{bandLabel}</strong>
          </div>
        </div>
      </div>
    </section>
  );
}
