import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  GitCompareArrows,
  LineChart,
  Minus,
  TrendingUp,
} from 'lucide-react';

function formatShortDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: '2-digit' });
}

function tierColor(level) {
  if (level === 'HIGH') return '#dc2626';
  if (level === 'MODERATE') return '#d97706';
  return '#059669';
}

function TrendLineChart({ timeline, onSelectPoint, selectedId }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!timeline || timeline.length === 0) {
    return null;
  }

  const width = 680;
  const height = 240;
  const padL = 44;
  const padR = 28;
  const padT = 26;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const points = timeline.map((pt, idx) => {
    const x =
      timeline.length === 1
        ? padL + plotW / 2
        : padL + (idx / (timeline.length - 1)) * plotW;
    const clamped = Math.max(0, Math.min(100, pt.riskScore));
    const y = padT + ((100 - clamped) / 100) * plotH;
    return { ...pt, x, y, idx };
  });

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath =
    points.length > 1
      ? `M ${points[0].x},${padT + plotH} ` +
        points.map((p) => `L ${p.x},${p.y}`).join(' ') +
        ` L ${points[points.length - 1].x},${padT + plotH} Z`
      : '';

  const yHighTop = padT;
  const yHighBot = padT + ((100 - 65) / 100) * plotH;
  const yModBot = padT + ((100 - 35) / 100) * plotH;
  const yLowBot = padT + plotH;

  return (
    <div className="trend-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="trend-svg"
        role="img"
        aria-label="Patient risk score progression line chart"
      >
        <defs>
          <linearGradient id="trendAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f766e" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#0f766e" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Risk zone background bands */}
        <rect
          x={padL}
          y={yHighTop}
          width={plotW}
          height={yHighBot - yHighTop}
          fill="#fef2f2"
        />
        <rect
          x={padL}
          y={yHighBot}
          width={plotW}
          height={yModBot - yHighBot}
          fill="#fffbeb"
        />
        <rect
          x={padL}
          y={yModBot}
          width={plotW}
          height={yLowBot - yModBot}
          fill="#ecfdf5"
        />

        {/* Horizontal grid lines */}
        {[0, 35, 65, 100].map((val) => {
          const gy = padT + ((100 - val) / 100) * plotH;
          return (
            <g key={val}>
              <line
                x1={padL}
                x2={padL + plotW}
                y1={gy}
                y2={gy}
                stroke="#cbd5e1"
                strokeDasharray={val === 0 ? undefined : '4 4'}
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={gy + 4}
                textAnchor="end"
                fontSize="11"
                fill="#64748b"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Area & trend line */}
        {areaPath && <path d={areaPath} fill="url(#trendAreaGrad)" />}
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke="#0f766e"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />
        )}

        {/* Sudden change segment highlight */}
        {points.map((pt, i) => {
          if (i === 0 || !pt.suddenChange) return null;
          const prev = points[i - 1];
          const segColor = pt.changeType === 'SPIKE' ? '#dc2626' : '#059669';
          return (
            <line
              key={`seg-${pt.id}`}
              x1={prev.x}
              y1={prev.y}
              x2={pt.x}
              y2={pt.y}
              stroke={segColor}
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          );
        })}

        {/* Data nodes */}
        {points.map((pt) => {
          const color = tierColor(pt.riskLevel);
          const isSelected = selectedId === pt.id;
          const isHovered = hoveredIdx === pt.idx;
          const deltaLabel =
            pt.idx > 0
              ? `${pt.deltaPoints >= 0 ? '+' : ''}${pt.deltaPoints.toFixed(1)}`
              : '';

          return (
            <g
              key={pt.id}
              style={{ cursor: 'pointer' }}
              onClick={() => onSelectPoint?.(pt.id)}
              onMouseEnter={() => setHoveredIdx(pt.idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {pt.suddenChange && (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={12}
                  fill="none"
                  stroke={pt.changeType === 'SPIKE' ? '#ef4444' : '#10b981'}
                  strokeWidth="2"
                  strokeDasharray="3 2"
                />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isSelected || isHovered ? 7.5 : 5.5}
                fill={color}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <text
                x={pt.x}
                y={pt.y - 12}
                textAnchor="middle"
                fontSize="11"
                fontWeight="700"
                fill="#0f172a"
              >
                {pt.riskScore.toFixed(1)}
                {pt.suddenChange && deltaLabel ? ` (${deltaLabel})` : ''}
              </text>
              <text
                x={pt.x}
                y={padT + plotH + 18}
                textAnchor="middle"
                fontSize="11"
                fill="#475569"
              >
                {formatShortDate(pt.assessedAt)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function RiskTrendPanel({
  patients,
  selectedPatientCode,
  onSelectPatientCode,
  trend,
  risingAlerts,
  loading,
  selectedAssessmentId,
  onSelectAssessmentId,
}) {
  const hasMultiplePoints = trend && trend.totalAssessments >= 2;
  const pct = trend?.percentChangeFromPrevious ?? 0;
  const delta = trend?.deltaFromPrevious ?? 0;
  const selectedAlerts = (risingAlerts || []).filter(
    (a) => !selectedPatientCode || a.patientCode === selectedPatientCode
  );

  return (
    <section className="trend-section">
      {/* Significant Risk Increase Alert (for selected patient only) */}
      {selectedAlerts.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <AlertTriangle size={19} color="#dc2626" />
              Significant Risk Increase Detected
            </h2>
            <span className="field-tag">
              {selectedAlerts.length} FLAG{selectedAlerts.length === 1 ? '' : 'S'}
            </span>
          </div>

          <div className="rising-alerts-grid">
            {selectedAlerts.map((alert) => (
              <div key={alert.patientCode} className="rising-alert-card active">
                <div className="rising-alert-top">
                  <div>
                    <strong>{alert.patientName}</strong>
                    <span className="field-tag" style={{ marginLeft: '0.45rem' }}>
                      {alert.patientCode}
                    </span>
                  </div>
                  <span className="risk-badge HIGH">
                    +{alert.deltaPoints.toFixed(1)} pts (+{alert.percentChange.toFixed(1)}%)
                  </span>
                </div>
                <div className="rising-alert-meta">
                  <span>
                    {alert.previousScore.toFixed(1)} ({alert.previousLevel}) →{' '}
                    <strong>
                      {alert.latestScore.toFixed(1)} ({alert.latestLevel})
                    </strong>
                  </span>
                  {alert.suddenSpike && (
                    <span className="spike-pill">SUDDEN SPIKE</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dedicated Patient Risk Trend & SHAP Comparison */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <LineChart size={19} color="#0f766e" />
            Patient Risk Trend Monitoring
          </h2>

          {patients.length > 0 && (
            <div className="trend-patient-select">
              <label htmlFor="trend-patient-picker">Patient:</label>
              <select
                id="trend-patient-picker"
                value={selectedPatientCode || ''}
                onChange={(e) => onSelectPatientCode(e.target.value)}
              >
                {patients.map((p) => (
                  <option key={p.patientCode} value={p.patientCode}>
                    {p.patientName} ({p.patientCode}) — {p.count} visit
                    {p.count > 1 ? 's' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {loading ? (
          <div className="trend-empty-inline">Loading patient trend...</div>
        ) : !trend ? (
          <div className="trend-empty-inline">
            Submit at least one assessment to view longitudinal risk progression.
          </div>
        ) : (
          <>
            <div className="trend-summary-grid">
              <div className="trend-stat-box">
                <span className="kpi-label">Latest Score</span>
                <div className="trend-stat-value">
                  {trend.latestScore.toFixed(1)}
                  <span
                    className={`risk-badge ${
                      trend.timeline[trend.timeline.length - 1]?.riskLevel || 'LOW'
                    }`}
                  >
                    {trend.timeline[trend.timeline.length - 1]?.riskLevel}
                  </span>
                </div>
              </div>

              <div className="trend-stat-box">
                <span className="kpi-label">Change vs Previous</span>
                {hasMultiplePoints ? (
                  <div
                    className={`trend-stat-value ${
                      delta > 0 ? 'delta-up' : delta < 0 ? 'delta-down' : ''
                    }`}
                  >
                    {delta > 0 ? (
                      <ArrowUpRight size={18} />
                    ) : delta < 0 ? (
                      <ArrowDownRight size={18} />
                    ) : (
                      <Minus size={18} />
                    )}
                    {delta >= 0 ? '+' : ''}
                    {delta.toFixed(1)} pts ({pct >= 0 ? '+' : ''}
                    {pct.toFixed(1)}%)
                  </div>
                ) : (
                  <div className="trend-stat-muted">Need 2+ visits</div>
                )}
              </div>

              <div className="trend-stat-box">
                <span className="kpi-label">Change vs Baseline</span>
                {hasMultiplePoints ? (
                  <div className="trend-stat-value">
                    {trend.deltaFromBaseline >= 0 ? '+' : ''}
                    {trend.deltaFromBaseline.toFixed(1)} pts (
                    {trend.percentChangeFromBaseline >= 0 ? '+' : ''}
                    {trend.percentChangeFromBaseline.toFixed(1)}%)
                  </div>
                ) : (
                  <div className="trend-stat-muted">
                    Baseline {trend.baselineScore.toFixed(1)}
                  </div>
                )}
              </div>

              <div className="trend-stat-box">
                <span className="kpi-label">Trend Status</span>
                <div className="trend-stat-value">
                  <TrendingUp size={17} color="#0f766e" />
                  {trend.trendDirection.replace('_', ' ')} ({trend.totalAssessments}{' '}
                  visit{trend.totalAssessments === 1 ? '' : 's'})
                </div>
              </div>
            </div>

            <div
              className={`trend-alert-strip ${
                trend.significantIncrease || trend.suddenChangeDetected
                  ? 'warn'
                  : 'info'
              }`}
            >
              {trend.suddenChangeDetected ? (
                <AlertTriangle size={16} />
              ) : (
                <TrendingUp size={16} />
              )}
              <span>{trend.alertReason}</span>
            </div>

            <div className="trend-split-grid">
              <div>
                <TrendLineChart
                  timeline={trend.timeline}
                  selectedId={selectedAssessmentId}
                  onSelectPoint={(id) => onSelectAssessmentId?.(id)}
                />

                <div className="table-wrap" style={{ marginTop: '0.85rem' }}>
                  <table className="history-table">
                    <thead>
                      <tr>
                        <th>Assessment Date</th>
                        <th>Risk Score</th>
                        <th>Category</th>
                        <th>Change</th>
                        <th>Signal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trend.timeline.map((pt, idx) => (
                        <tr
                          key={pt.id}
                          className={
                            selectedAssessmentId === pt.id ? 'selected-row' : ''
                          }
                          onClick={() => onSelectAssessmentId?.(pt.id)}
                        >
                          <td>{formatShortDate(pt.assessedAt)}</td>
                          <td>
                            <strong>{pt.riskScore.toFixed(1)}</strong>
                          </td>
                          <td>
                            <span className={`risk-badge ${pt.riskLevel}`}>
                              {pt.riskLevel}
                            </span>
                          </td>
                          <td>
                            {idx === 0 ? (
                              <span className="field-tag">Baseline</span>
                            ) : (
                              <span
                                className={
                                  pt.deltaPoints > 0
                                    ? 'delta-up'
                                    : pt.deltaPoints < 0
                                    ? 'delta-down'
                                    : ''
                                }
                              >
                                {pt.deltaPoints >= 0 ? '+' : ''}
                                {pt.deltaPoints.toFixed(1)} (
                                {pt.percentChange >= 0 ? '+' : ''}
                                {pt.percentChange.toFixed(1)}%)
                              </span>
                            )}
                          </td>
                          <td>
                            {pt.suddenChange ? (
                              <span
                                className={`risk-badge ${
                                  pt.changeType === 'SPIKE' ? 'HIGH' : 'LOW'
                                }`}
                              >
                                SUDDEN {pt.changeType}
                              </span>
                            ) : (
                              <span className="field-tag">Normal</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <div className="section-heading" style={{ marginTop: 0 }}>
                  <GitCompareArrows
                    size={15}
                    style={{ verticalAlign: 'text-bottom', marginRight: '0.35rem' }}
                  />
                  Previous vs Current SHAP Contributions
                </div>

                {!hasMultiplePoints ? (
                  <div className="trend-empty-inline">
                    Submit a follow-up assessment for <strong>{trend.patientName}</strong>{' '}
                    to compare how each clinical feature&apos;s TreeSHAP contribution
                    shifted from the previous visit.
                  </div>
                ) : (
                  <div className="shap-compare-list">
                    {trend.shapComparison.map((item) => {
                      const deltaSign = item.contributionDelta > 0 ? '+' : '';
                      const deltaClass =
                        item.contributionDelta > 0.005
                          ? 'delta-up'
                          : item.contributionDelta < -0.005
                          ? 'delta-down'
                          : '';
                      return (
                        <div key={item.feature} className="shap-compare-row">
                          <div className="shap-compare-head">
                            <span className="driver-name">{item.label}</span>
                            <span className={`shap-delta-pill ${deltaClass}`}>
                              Δ {deltaSign}
                              {item.contributionDelta.toFixed(3)}
                            </span>
                          </div>
                          <div className="shap-compare-sub">
                            <span>
                              Value: {item.previousValue} →{' '}
                              <strong>{item.currentValue}</strong>
                            </span>
                            <span className="field-tag">
                              Prev {item.previousContribution >= 0 ? '+' : ''}
                              {item.previousContribution.toFixed(3)} → Curr{' '}
                              {item.currentContribution >= 0 ? '+' : ''}
                              {item.currentContribution.toFixed(3)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
