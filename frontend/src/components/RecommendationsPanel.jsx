import { useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  HeartPulse,
  Info,
  Lock,
  Pill,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Users,
  XCircle,
} from 'lucide-react';
import { regenerateAiRecommendations, reviewRecommendation } from '../api/risklensApi';

function RecGauge({ score, riskLevel }) {
  const radius = 46;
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
          style={{ transition: 'stroke-dashoffset 0.45s ease' }}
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

function CategoryIcon({ category }) {
  switch (category) {
    case 'MEDICATION':
      return <Pill size={20} />;
    case 'CONDITIONS':
      return <HeartPulse size={20} />;
    case 'FOLLOW_UP':
      return <Calendar size={20} />;
    case 'UTILIZATION':
      return <Activity size={20} />;
    case 'CARE_COORDINATION':
      return <Users size={20} />;
    default:
      return <ShieldCheck size={20} />;
  }
}

function priorityLabel(priority) {
  if (priority === 'HIGH') return 'High Priority';
  if (priority === 'MEDIUM') return 'Medium Priority';
  return 'Low Priority';
}

export default function RecommendationsPanel({
  assessments,
  selectedAssessment,
  perms,
  activeActor,
  onSelectAssessment,
  onAssessmentUpdated,
}) {
  const canReview = perms ? Boolean(perms.RECOMMENDATION_REVIEW) : true;
  const [updatingId, setUpdatingId] = useState('');
  const [regenerating, setRegenerating] = useState(false);
  const [reviewError, setReviewError] = useState('');

  async function handleRegenerateAi() {
    if (!assessment || regenerating) return;
    setRegenerating(true);
    setReviewError('');
    try {
      const updated = await regenerateAiRecommendations(assessment.id);
      if (updated && onAssessmentUpdated) {
        onAssessmentUpdated(updated);
      }
    } catch (err) {
      setReviewError(err.message || 'Unable to generate AI recommendations right now.');
    } finally {
      setRegenerating(false);
    }
  }

  const assessment = selectedAssessment || assessments[0] || null;

  if (!assessment) {
    return (
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <Stethoscope size={20} color="#0f766e" />
            Intelligent Clinical Recommendation Engine
          </h2>
        </div>
        <div className="trend-empty-inline">
          Submit or select a patient assessment to generate SHAP-driven clinical
          recommendations for clinician review.
        </div>
      </section>
    );
  }

  const drivers = (assessment.riskDrivers || []).filter(
    (d) => Math.abs(d.contribution) > 0.0001 || d.importance > 0
  );
  const displayDrivers =
    drivers.length > 0 ? drivers.slice(0, 6) : (assessment.riskDrivers || []).slice(0, 6);
  const maxAbs = Math.max(0.05, ...displayDrivers.map((d) => Math.abs(d.contribution)));

  const recs = assessment.structuredRecommendations || [];
  const reviewedCount = recs.filter((r) => r.review_status !== 'PENDING_REVIEW').length;

  async function handleReview(recId, status) {
    setUpdatingId(recId);
    setReviewError('');
    try {
      const updated = await reviewRecommendation(assessment.id, recId, {
        reviewStatus: status,
        clinicianNote:
          status === 'APPROVED'
            ? 'Approved by clinician in RiskLens'
            : status === 'DEFERRED'
            ? 'Deferred during clinical review'
            : null,
      });
      onAssessmentUpdated?.(updated);
    } catch (err) {
      setReviewError(err.message || 'Failed to save recommendation review.');
    } finally {
      setUpdatingId('');
    }
  }

  return (
    <section className="card rec-engine-shell">
      <div className="whatif-topbar">
        <div className="whatif-brand">
          <div className="whatif-icon">
            <Stethoscope size={22} />
          </div>
          <div>
            <h2>Intelligent Clinical Recommendation Engine</h2>
            {activeActor?.role !== 'DOCTOR' && (
              <p>
                AI-powered, personalized care recommendations based on risk
                prediction and key SHAP risk drivers.
              </p>
            )}
          </div>
        </div>

        <div className="rec-topbar-right">
          <span className="rec-date-pill">
            <Calendar size={14} />
            Last Assessment: {new Date(assessment.createdAt).toLocaleDateString()}
          </span>
          {canReview && (
            <button
              type="button"
              className="new-assess-btn"
              disabled={regenerating}
              onClick={handleRegenerateAi}
              style={{ padding: '7px 13px', fontSize: '0.8rem' }}
            >
              <Sparkles size={14} />
              {regenerating ? 'Generating AI...' : 'Generate Real AI Recommendations'}
            </button>
          )}
          <select
            aria-label="Select patient assessment for recommendations"
            className="rec-patient-select"
            value={assessment.id}
            onChange={(e) => {
              const found = assessments.find((a) => String(a.id) === e.target.value);
              if (found) onSelectAssessment(found);
            }}
          >
            {assessments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.patientName} ({a.patientCode}) — {a.riskScore.toFixed(1)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {reviewError && (
        <div className="alert-banner" style={{ marginBottom: '1rem' }}>
          <span>{reviewError}</span>
        </div>
      )}

      {!canReview && (
        <div className="rbac-lock-banner" style={{ marginBottom: '1rem' }}>
          <Lock size={15} />
          <span>
            Signed in as <strong>{activeActor?.fullName || 'Staff'}</strong> (
            <strong>{activeActor?.role || 'VIEWER'}</strong>). Approving or deferring
            clinical recommendations is restricted to <strong>ADMIN</strong> or{' '}
            <strong>DOCTOR</strong> roles.
          </span>
        </div>
      )}

      <div className="rec-main-grid">
        {/* Left column: Patient card + Top Risk Drivers (SHAP) */}
        <div className="rec-left-col">
          <div className="rec-patient-card">
            <div className="rec-patient-head">
              <div>
                <h3>Patient: {assessment.patientName}</h3>
                <p>
                  ID: {assessment.patientCode} • Age: {assessment.age} • Gender:{' '}
                  {assessment.gender === 'F' ? 'Female' : 'Male'}
                </p>
              </div>
            </div>

            <div className="rec-gauge-panel">
              <RecGauge
                score={assessment.riskScore}
                riskLevel={assessment.riskLevel}
              />
              <div className="rec-gauge-meta">
                <span className={`risk-badge ${assessment.riskLevel}`}>
                  {assessment.riskLevel} RISK
                </span>
                <div className="rec-kv-row">
                  <span>Model Probability</span>
                  <strong>{(assessment.riskProbability * 100).toFixed(2)}%</strong>
                </div>
                <div className="rec-kv-row">
                  <span>Predicted Class</span>
                  <strong>
                    {assessment.predictedClass === 1
                      ? 'Elevated (1)'
                      : 'Baseline (0)'}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          <div className="rec-shap-card">
            <div className="rec-shap-title">
              <BarChart3 size={17} color="#0f766e" />
              <span>Top Risk Drivers (SHAP)</span>
            </div>

            <div className="rec-shap-bars">
              {displayDrivers.map((d) => {
                const widthPct = Math.min(
                  100,
                  Math.max(4, Math.round((Math.abs(d.contribution) / maxAbs) * 100))
                );
                const isPos = d.contribution > 0.001;
                const isNeg = d.contribution < -0.001;
                const fillClass = isPos ? 'pos' : isNeg ? 'neg' : 'neu';
                const sign = d.contribution > 0 ? '+' : '';
                return (
                  <div key={d.feature} className="rec-shap-row">
                    <span className="rec-shap-label" title={d.feature}>
                      {d.label}
                    </span>
                    <div className="rec-shap-track">
                      <div
                        className={`rec-shap-fill ${fillClass}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                    <span className="rec-shap-val">
                      {sign}
                      {d.contribution.toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="rec-shap-legend">
              <span>
                <span className="rec-leg-swatch pos" /> Increases risk
              </span>
              <span>
                <span className="rec-leg-swatch neg" /> Decreases risk
              </span>
            </div>
          </div>
        </div>

        {/* Right column: Personalized Clinical Recommendations */}
        <div className="rec-right-col">
          <div className="rec-right-head">
            <div>
              <h3>
                <Sparkles size={18} color="#0f766e" />
                Personalized Clinical Recommendations
              </h3>
              <p>
                Actionable, prioritized recommendations based on the patient&apos;s
                risk profile and key contributing SHAP factors.
              </p>
            </div>
            <span className="rec-review-count">
              {reviewedCount} / {recs.length} Reviewed
            </span>
          </div>

          <div className="rec-cards-list">
            {recs.map((rec) => {
              const prio = rec.priority || 'MEDIUM';
              const status = rec.review_status || 'PENDING_REVIEW';
              const isBusy = updatingId === rec.id;
              return (
                <div key={rec.id} className={`rec-item-card prio-${prio}`}>
                  <div className={`rec-item-icon prio-${prio}`}>
                    <CategoryIcon category={rec.category} />
                  </div>

                  <div className="rec-item-body">
                    <div className="rec-item-top">
                      <h4>{rec.title}</h4>
                      <span className={`rec-prio-pill prio-${prio}`}>
                        {priorityLabel(prio)}
                      </span>
                    </div>

                    <p className="rec-item-desc">{rec.description}</p>

                    <div className="rec-item-meta">
                      <span className="field-tag">
                        Rule Trigger: {rec.trigger_feature} (
                        {rec.trigger_shap >= 0 ? '+' : ''}
                        {Number(rec.trigger_shap).toFixed(3)} SHAP)
                      </span>
                    </div>

                    <div className="rec-review-bar">
                      {status === 'APPROVED' && (
                        <span className="rec-status-badge approved">
                          <CheckCircle2 size={14} /> Approved by Clinician
                        </span>
                      )}
                      {status === 'DEFERRED' && (
                        <span className="rec-status-badge deferred">
                          <XCircle size={14} /> Deferred
                        </span>
                      )}
                      {status === 'PENDING_REVIEW' && (
                        <span className="rec-status-badge pending">
                          <Clock size={14} /> Pending Clinician Review
                        </span>
                      )}

                      <div className="rec-review-actions">
                        {status !== 'APPROVED' && (
                          <button
                            type="button"
                            className="rec-btn approve"
                            disabled={isBusy || !canReview}
                            title={
                              canReview
                                ? 'Approve recommendation'
                                : 'Restricted: requires ADMIN or DOCTOR role'
                            }
                            onClick={() => handleReview(rec.id, 'APPROVED')}
                          >
                            {!canReview && <Lock size={12} style={{ marginRight: '0.25rem' }} />}
                            Approve
                          </button>
                        )}
                        {status !== 'DEFERRED' && (
                          <button
                            type="button"
                            className="rec-btn defer"
                            disabled={isBusy || !canReview}
                            title={
                              canReview
                                ? 'Defer recommendation'
                                : 'Restricted: requires ADMIN or DOCTOR role'
                            }
                            onClick={() => handleReview(rec.id, 'DEFERRED')}
                          >
                            {!canReview && <Lock size={12} style={{ marginRight: '0.25rem' }} />}
                            Defer
                          </button>
                        )}
                        {status !== 'PENDING_REVIEW' && (
                          <button
                            type="button"
                            className="rec-btn reset"
                            disabled={isBusy || !canReview}
                            title={
                              canReview
                                ? 'Reset review status'
                                : 'Restricted: requires ADMIN or DOCTOR role'
                            }
                            onClick={() => handleReview(rec.id, 'PENDING_REVIEW')}
                          >
                            {!canReview && <Lock size={12} style={{ marginRight: '0.25rem' }} />}
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="whatif-disclaimer">
            <Info size={16} />
            <span>
              Note: These are model-generated, evidence-informed suggestions for
              clinical review and should not replace professional medical judgment.
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
