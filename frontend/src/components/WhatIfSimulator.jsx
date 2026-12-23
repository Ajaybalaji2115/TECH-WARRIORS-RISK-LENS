import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BookmarkPlus,
  FlaskConical,
  Info,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { optimizeCarePath, simulateScenario } from '../api/risklensApi';

function MiniGauge({ score, riskLevel }) {
  const radius = 44;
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

const SLIDERS = [
  { key: 'previousVisits', label: 'Previous Visits', min: 0, max: 40, step: 1 },
  { key: 'previousInpatients', label: 'Inpatient Stays', min: 0, max: 15, step: 1 },
  { key: 'conditionCount', label: 'Active Conditions', min: 0, max: 30, step: 1 },
  { key: 'medicationCount', label: 'Active Medications', min: 0, max: 50, step: 1 },
  { key: 'daysSinceLastVisit', label: 'Days Since Last Visit', min: 0, max: 365, step: 1 },
];

const SAVED_SCENARIOS_KEY = 'risklens_saved_whatif_scenarios_v1';

function loadSavedScenarios() {
  try {
    const raw = localStorage.getItem(SAVED_SCENARIOS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function WhatIfSimulator({
  assessments,
  selectedAssessment,
  onSelectAssessment,
}) {
  const [subTab, setSubTab] = useState('modify');
  const [inputs, setInputs] = useState(null);
  const [simResult, setSimResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [simError, setSimError] = useState('');
  const [savedScenarios, setSavedScenarios] = useState(loadSavedScenarios);
  const [justSaved, setJustSaved] = useState(false);
  const [targetScore, setTargetScore] = useState(35);
  const [optimizing, setOptimizing] = useState(false);
  const [optResult, setOptResult] = useState(null);
  const [optError, setOptError] = useState('');
  const reqSeqRef = useRef(0);

  const baseline = selectedAssessment || assessments[0] || null;

  const isModified =
    Boolean(baseline && inputs) &&
    (Number(inputs.age) !== Number(baseline.age) ||
      String(inputs.gender) !== String(baseline.gender) ||
      Number(inputs.previousVisits) !== Number(baseline.previousVisits) ||
      Number(inputs.previousInpatients) !== Number(baseline.previousInpatients) ||
      Number(inputs.conditionCount) !== Number(baseline.conditionCount) ||
      Number(inputs.medicationCount) !== Number(baseline.medicationCount) ||
      Number(inputs.daysSinceLastVisit) !== Number(baseline.daysSinceLastVisit));

  useEffect(() => {
    if (!baseline) {
      setInputs(null);
      setSimResult(null);
      return;
    }
    setInputs({
      age: baseline.age,
      gender: baseline.gender,
      previousVisits: baseline.previousVisits,
      previousInpatients: baseline.previousInpatients,
      conditionCount: baseline.conditionCount,
      medicationCount: baseline.medicationCount,
      daysSinceLastVisit: baseline.daysSinceLastVisit,
    });
    setSimResult(null);
    setSimError('');
    setOptResult(null);
    setOptError('');
  }, [baseline?.id]);

  // Auto-simulate live whenever any input/slider changes (debounced 250ms)
  useEffect(() => {
    if (!baseline || !inputs || !isModified) return undefined;
    const seq = ++reqSeqRef.current;
    const timer = setTimeout(async () => {
      setRunning(true);
      setSimError('');
      try {
        const res = await simulateScenario({
          baselineAssessmentId: baseline.id,
          age: Number(inputs.age),
          gender: inputs.gender,
          previousVisits: Number(inputs.previousVisits),
          previousInpatients: Number(inputs.previousInpatients),
          conditionCount: Number(inputs.conditionCount),
          medicationCount: Number(inputs.medicationCount),
          daysSinceLastVisit: Number(inputs.daysSinceLastVisit),
        });
        if (reqSeqRef.current === seq) {
          setSimResult(res);
        }
      } catch (err) {
        if (reqSeqRef.current === seq) {
          setSimError(err.message || 'Simulation failed.');
        }
      } finally {
        if (reqSeqRef.current === seq) {
          setRunning(false);
        }
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [
    baseline?.id,
    inputs?.age,
    inputs?.gender,
    inputs?.previousVisits,
    inputs?.previousInpatients,
    inputs?.conditionCount,
    inputs?.medicationCount,
    inputs?.daysSinceLastVisit,
  ]);

  async function handleRunOptimizer() {
    if (!baseline) return;
    setOptimizing(true);
    setOptError('');
    try {
      const data = await optimizeCarePath(baseline.id, Number(targetScore) || 35);
      setOptResult(data);
    } catch (err) {
      setOptError(err.message || 'AI Care-Path Optimizer failed.');
    } finally {
      setOptimizing(false);
    }
  }

  async function handleApplyCounterfactual(option) {
    if (!baseline || !option?.simulated_inputs) return;
    const nextInputs = {
      age: option.simulated_inputs.age,
      gender: option.simulated_inputs.gender,
      previousVisits: option.simulated_inputs.previousVisits,
      previousInpatients: option.simulated_inputs.previousInpatients,
      conditionCount: option.simulated_inputs.conditionCount,
      medicationCount: option.simulated_inputs.medicationCount,
      daysSinceLastVisit: option.simulated_inputs.daysSinceLastVisit,
    };
    setInputs(nextInputs);
    setSubTab('modify');
    setRunning(true);
    setSimError('');
    try {
      const res = await simulateScenario({
        baselineAssessmentId: baseline.id,
        age: Number(nextInputs.age),
        gender: nextInputs.gender,
        previousVisits: Number(nextInputs.previousVisits),
        previousInpatients: Number(nextInputs.previousInpatients),
        conditionCount: Number(nextInputs.conditionCount),
        medicationCount: Number(nextInputs.medicationCount),
        daysSinceLastVisit: Number(nextInputs.daysSinceLastVisit),
      });
      setSimResult(res);
    } catch (err) {
      setSimError(err.message || 'Simulation failed.');
    } finally {
      setRunning(false);
    }
  }

  function handleFieldChange(key, value) {
    setInputs((prev) => ({
      ...prev,
      [key]: key === 'gender' ? value : Number(value),
    }));
  }

  function handleReset() {
    if (!baseline) return;
    setInputs({
      age: baseline.age,
      gender: baseline.gender,
      previousVisits: baseline.previousVisits,
      previousInpatients: baseline.previousInpatients,
      conditionCount: baseline.conditionCount,
      medicationCount: baseline.medicationCount,
      daysSinceLastVisit: baseline.daysSinceLastVisit,
    });
    setSimResult(null);
    setSimError('');
  }

  async function handleRunScenario(e) {
    if (e) e.preventDefault();
    if (!baseline || !inputs) return;
    const seq = ++reqSeqRef.current;
    setRunning(true);
    setSimError('');
    try {
      const res = await simulateScenario({
        baselineAssessmentId: baseline.id,
        age: Number(inputs.age),
        gender: inputs.gender,
        previousVisits: Number(inputs.previousVisits),
        previousInpatients: Number(inputs.previousInpatients),
        conditionCount: Number(inputs.conditionCount),
        medicationCount: Number(inputs.medicationCount),
        daysSinceLastVisit: Number(inputs.daysSinceLastVisit),
      });
      if (reqSeqRef.current === seq) {
        setSimResult(res);
      }
    } catch (err) {
      if (reqSeqRef.current === seq) {
        setSimError(err.message || 'Simulation failed.');
      }
    } finally {
      if (reqSeqRef.current === seq) {
        setRunning(false);
      }
    }
  }

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_SCENARIOS_KEY, JSON.stringify(savedScenarios));
    } catch {
      // ignore storage quota errors
    }
  }, [savedScenarios]);

  function handleSaveScenario() {
    if (!simResult || !baseline) return;
    const entry = {
      id: Date.now(),
      patientName: baseline.patientName,
      patientCode: baseline.patientCode,
      inputs: { ...inputs },
      baselineScore: simResult.baseline.riskScore,
      scenarioScore: simResult.scenario.risk_score,
      scenarioLevel: simResult.scenario.risk_level,
      scoreDifference: simResult.scoreDifference,
      percentChange: simResult.percentChange,
      savedAt: new Date().toLocaleTimeString(),
    };
    setSavedScenarios((prev) => [entry, ...prev]);
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 1500);
  }

  if (!baseline || !inputs) {
    return (
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">
            <FlaskConical size={20} color="#0f766e" />
            What-if Scenario Simulator
          </h2>
        </div>
        <div className="trend-empty-inline">
          Submit or select at least one patient assessment in MySQL to simulate
          hypothetical clinical changes against your LightGBM model.
        </div>
      </section>
    );
  }

  const scenData = simResult?.scenario;
  const diff = simResult?.scoreDifference ?? 0;
  const pct = simResult?.percentChange ?? 0;
  const diffTone = diff < -0.01 ? 'down' : diff > 0.01 ? 'up' : 'flat';

  return (
    <section className="card whatif-shell">
      <div className="whatif-topbar">
        <div className="whatif-brand">
          <div className="whatif-icon">
            <FlaskConical size={22} />
          </div>
          <div>
            <h2>What-if Scenario Simulator</h2>
            <p>
              Explore how changes in patient factors can impact the predicted
              health risk score.
            </p>
          </div>
        </div>

        <div className="trend-patient-select">
          <select
            aria-label="Select baseline patient assessment"
            value={baseline.id}
            onChange={(e) => {
              const found = assessments.find(
                (a) => String(a.id) === e.target.value
              );
              if (found) onSelectAssessment(found);
            }}
          >
            {assessments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.patientName} (ID: {a.patientCode}) — Score {a.riskScore.toFixed(1)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="whatif-grid">
        {/* Left column: Sliders & Saved Scenarios */}
        <div className="whatif-left">
          <div className="whatif-subtabs">
            <button
              type="button"
              className={`whatif-subtab ${subTab === 'modify' ? 'active' : ''}`}
              onClick={() => setSubTab('modify')}
            >
              Modify Patient Factors
            </button>
            <button
              type="button"
              className={`whatif-subtab ${subTab === 'saved' ? 'active' : ''}`}
              onClick={() => setSubTab('saved')}
            >
              Saved Scenarios ({savedScenarios.length})
            </button>
            <button
              type="button"
              className={`whatif-subtab ${subTab === 'optimizer' ? 'active' : ''}`}
              onClick={() => setSubTab('optimizer')}
            >
              <Sparkles size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }} />
              AI Care-Path
            </button>
          </div>

          {subTab === 'modify' ? (
            <form className="whatif-inputs-card" onSubmit={handleRunScenario}>
              <h3>Adjust Patient Inputs</h3>
              <p className="whatif-helper">
                Adjust any slider below — the modified score updates automatically.
              </p>

              <div className="whatif-control-row">
                <span>Age (Years)</span>
                <input
                  type="number"
                  min="0"
                  max="120"
                  step="0.5"
                  value={inputs.age}
                  onChange={(e) => handleFieldChange('age', e.target.value)}
                />
              </div>

              <div className="whatif-control-row">
                <span>Gender</span>
                <select
                  value={inputs.gender}
                  onChange={(e) => handleFieldChange('gender', e.target.value)}
                >
                  <option value="F">Female</option>
                  <option value="M">Male</option>
                </select>
              </div>

              {SLIDERS.map((s) => (
                <div key={s.key} className="whatif-slider-row">
                  <span className="whatif-slider-label">{s.label}</span>
                  <input
                    type="range"
                    min={s.min}
                    max={Math.max(s.max, Number(inputs[s.key]) || 0)}
                    step={s.step}
                    value={inputs[s.key]}
                    onChange={(e) => handleFieldChange(s.key, e.target.value)}
                  />
                  <input
                    type="number"
                    min={s.min}
                    max={3650}
                    value={inputs[s.key]}
                    onChange={(e) => handleFieldChange(s.key, e.target.value)}
                  />
                </div>
              ))}

              <div className="whatif-actions">
                <button
                  type="button"
                  className="whatif-reset-btn"
                  onClick={handleReset}
                >
                  <RotateCcw size={15} />
                  Reset
                </button>
                <button
                  type="submit"
                  className="whatif-run-btn"
                  disabled={running}
                >
                  <Play size={15} />
                  {running ? 'Simulating...' : 'Run Scenario'}
                </button>
              </div>

              {simError && (
                <div className="alert-banner" style={{ marginTop: '0.75rem' }}>
                  <span>{simError}</span>
                </div>
              )}
            </form>
          ) : subTab === 'saved' ? (
            <div className="whatif-inputs-card">
              <h3>Saved Hypothetical Scenarios</h3>
              {savedScenarios.length === 0 ? (
                <div className="trend-empty-inline">
                  Run a scenario and click <strong>Save Scenario</strong> to keep
                  hypothetical runs for side-by-side planning.
                </div>
              ) : (
                <div className="saved-scenarios-list">
                  {savedScenarios.map((item) => (
                    <div key={item.id} className="saved-scenario-item">
                      <div>
                        <strong>{item.patientName}</strong>{' '}
                        <span className="field-tag">{item.savedAt}</span>
                        <div className="whatif-helper" style={{ margin: '0.2rem 0 0' }}>
                          {item.baselineScore.toFixed(1)} →{' '}
                          <strong>{item.scenarioScore.toFixed(1)}</strong> (
                          {item.scoreDifference >= 0 ? '+' : ''}
                          {item.scoreDifference.toFixed(1)} pts)
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="preset-btn"
                          onClick={() => {
                            setInputs(item.inputs);
                            setSubTab('modify');
                          }}
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() =>
                            setSavedScenarios((prev) =>
                              prev.filter((s) => s.id !== item.id)
                            )
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="whatif-inputs-card ai-opt-card">
              <div className="ai-opt-head">
                <div>
                  <h3>AI Care-Path Optimizer</h3>
                </div>
              </div>

              <div className="ai-opt-target-row">
                <label htmlFor="ai-opt-target">
                  Target Risk Score: <strong>{targetScore}</strong>
                </label>
                <input
                  id="ai-opt-target"
                  type="range"
                  min="15"
                  max="70"
                  step="5"
                  value={targetScore}
                  onChange={(e) => setTargetScore(Number(e.target.value))}
                />
                <button
                  type="button"
                  className="whatif-run-btn"
                  disabled={optimizing}
                  onClick={handleRunOptimizer}
                >
                  <Sparkles size={15} />
                  {optimizing ? 'Optimizing...' : 'Find Optimal Paths'}
                </button>
              </div>

              {optError && (
                <div className="alert-banner" style={{ marginTop: '0.75rem' }}>
                  <span>{optError}</span>
                </div>
              )}

              {!optResult && !optimizing && (
                <div className="trend-empty-inline" style={{ marginTop: '0.85rem' }}>
                  Click <strong>Find Optimal Paths</strong> to automatically discover the
                  highest-impact, lowest-effort interventions for{' '}
                  <strong>{baseline.patientName}</strong>.
                </div>
              )}

              {optResult && (
                <div className="ai-opt-results">
                  <div className="ai-opt-summary">
                    <span className="field-tag">{optResult.engine_source}</span>
                    <p>{optResult.executive_summary}</p>
                  </div>

                  <div className="ai-opt-options">
                    {(optResult.options || []).map((opt) => (
                      <div key={opt.id} className="ai-opt-option-card">
                        <div className="ai-opt-option-top">
                          <div>
                            <strong>{opt.strategy_name}</strong>
                            <div className="ai-opt-score-line">
                              {optResult.baseline_score.toFixed(1)} →{' '}
                              <span className={`risk-badge ${opt.projected_level}`}>
                                {opt.projected_score.toFixed(1)} {opt.projected_level}
                              </span>{' '}
                              <strong className="delta-down">
                                ({opt.score_delta >= 0 ? '+' : ''}
                                {opt.score_delta.toFixed(1)} pts)
                              </strong>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="preset-btn"
                            onClick={() => handleApplyCounterfactual(opt)}
                          >
                            Load &amp; Simulate →
                          </button>
                        </div>

                        <div className="ai-opt-changes">
                          {(opt.changes || []).map((c) => (
                            <span key={c.field} className="ai-opt-change-chip">
                              {c.label}: {c.from} → <strong>{c.to}</strong>
                            </span>
                          ))}
                        </div>
                        <p className="ai-opt-rationale">{opt.rationale}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right column: Scenario Comparison */}
        <div className="whatif-right">
          <div className="whatif-compare-header">
            <h3>Scenario Comparison</h3>
            {simResult && (
              <button
                type="button"
                className="preset-btn"
                onClick={handleSaveScenario}
              >
                <BookmarkPlus size={14} style={{ verticalAlign: 'text-bottom', marginRight: '0.3rem' }} />
                {justSaved ? 'Saved ✓' : 'Save Scenario'}
              </button>
            )}
          </div>

          <div className="whatif-gauges-row">
            {/* Current Actual */}
            <div className="whatif-score-card">
              <span className="whatif-pill actual">Current (Actual)</span>
              <div className="whatif-card-body">
                <MiniGauge
                  score={baseline.riskScore}
                  riskLevel={baseline.riskLevel}
                />
                <div className="whatif-card-meta">
                  <div className="whatif-meta-label">Risk Level</div>
                  <span className={`risk-badge ${baseline.riskLevel}`}>
                    {baseline.riskLevel}
                  </span>
                </div>
              </div>
              <div className="whatif-card-foot">
                <div>
                  <span>Model Probability</span>
                  <strong>{(baseline.riskProbability * 100).toFixed(2)}%</strong>
                </div>
                <div>
                  <span>Predicted Class</span>
                  <strong>
                    {baseline.predictedClass === 1 ? 'Elevated (1)' : 'Baseline (0)'}
                  </strong>
                </div>
              </div>
            </div>

            <div className="whatif-arrow-mid">
              <ArrowRight size={22} color="#0f766e" />
            </div>

            {/* What-if Modified */}
            <div className="whatif-score-card modified">
              <span className="whatif-pill modified">
                What-if (Modified){running ? ' • Updating...' : ''}
              </span>
              {scenData ? (
                <>
                  <div className="whatif-card-body">
                    <MiniGauge
                      score={scenData.risk_score}
                      riskLevel={scenData.risk_level}
                    />
                    <div className="whatif-card-meta">
                      <div className="whatif-meta-label">Risk Level</div>
                      <span className={`risk-badge ${scenData.risk_level}`}>
                        {scenData.risk_level}
                      </span>
                    </div>
                  </div>
                  <div className="whatif-card-foot">
                    <div>
                      <span>Model Probability</span>
                      <strong>
                        {(scenData.risk_probability * 100).toFixed(2)}%
                      </strong>
                    </div>
                    <div>
                      <span>Predicted Class</span>
                      <strong>
                        {scenData.predicted_class === 1
                          ? 'Elevated (1)'
                          : 'Baseline (0)'}
                      </strong>
                    </div>
                  </div>
                </>
              ) : (
                <div className="whatif-pending">
                  Adjust sliders on the left and click <strong>Run Scenario</strong>{' '}
                  to compute a FastAPI LightGBM estimate.
                </div>
              )}
            </div>
          </div>

          {/* Risk Change Banner */}
          <div className={`whatif-diff-banner ${simResult ? diffTone : 'flat'}`}>
            {simResult ? (
              <>
                {diff < 0 ? (
                  <ArrowDown size={18} />
                ) : diff > 0 ? (
                  <ArrowUp size={18} />
                ) : null}
                <span>
                  Risk Change{' '}
                  <strong>
                    {diff >= 0 ? '+' : ''}
                    {diff.toFixed(1)} points
                  </strong>{' '}
                  ({pct >= 0 ? '+' : ''}
                  {pct.toFixed(1)}%)
                </span>
              </>
            ) : (
              <span>Waiting for scenario run — baseline is {baseline.riskScore.toFixed(1)} / 100.</span>
            )}
          </div>

          {/* Factor Shift Breakdown */}
          {simResult && (
            <div className="whatif-factors-grid">
              <div className="whatif-factor-card">
                <div className="whatif-factor-title down">
                  <ArrowDown size={15} />
                  Top Factors Reducing Risk
                </div>
                {simResult.factorsReducingRisk.length === 0 ? (
                  <div className="whatif-factor-empty">No reducing shifts</div>
                ) : (
                  simResult.factorsReducingRisk.slice(0, 4).map((f) => (
                    <div key={f.feature} className="whatif-factor-row">
                      <span>
                        {f.label} ({f.originalValue} → {f.scenarioValue})
                      </span>
                      <strong className="delta-down">
                        {f.contributionDelta.toFixed(3)}
                      </strong>
                    </div>
                  ))
                )}
              </div>

              <div className="whatif-factor-card">
                <div className="whatif-factor-title up">
                  <ArrowUp size={15} />
                  Top Factors Increasing Risk
                </div>
                {simResult.factorsIncreasingRisk.length === 0 ? (
                  <div className="whatif-factor-empty">No increasing shifts</div>
                ) : (
                  simResult.factorsIncreasingRisk.slice(0, 4).map((f) => (
                    <div key={f.feature} className="whatif-factor-row">
                      <span>
                        {f.label} ({f.originalValue} → {f.scenarioValue})
                      </span>
                      <strong className="delta-up">
                        +{f.contributionDelta.toFixed(3)}
                      </strong>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Clinical Note Disclaimer */}
          <div className="whatif-disclaimer">
            <Info size={16} />
            <span>
              {simResult?.disclaimer ||
                'Note: This is a model-based simulation that shows an estimated change in risk score. It is for planning and discussion only, not a clinical treatment recommendation.'}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
