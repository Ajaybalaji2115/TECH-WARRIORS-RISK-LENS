import { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BrainCircuit,
  ClipboardList,
  Database,
  HeartPulse,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  deleteAssessment,
  fetchAssessments,
  fetchStats,
  predictRisk,
} from './api/risklensApi';
import './App.css';

const INITIAL_FORM = {
  patientName: '',
  patientCode: '',
  age: 54,
  gender: 'F',
  previousVisits: 4,
  previousInpatients: 0,
  conditionCount: 3,
  medicationCount: 5,
  daysSinceLastVisit: 45,
};

const PRESETS = [
  {
    label: 'Low Risk Wellness',
    data: {
      patientName: 'Aarav Sharma',
      patientCode: 'RL-1042',
      age: 48,
      gender: 'M',
      previousVisits: 5,
      previousInpatients: 0,
      conditionCount: 3,
      medicationCount: 4,
      daysSinceLastVisit: 90,
    },
  },
  {
    label: 'Moderate Chronic',
    data: {
      patientName: 'Meera Nair',
      patientCode: 'RL-2088',
      age: 62,
      gender: 'F',
      previousVisits: 9,
      previousInpatients: 1,
      conditionCount: 6,
      medicationCount: 9,
      daysSinceLastVisit: 120,
    },
  },
  {
    label: 'High Risk Care',
    data: {
      patientName: 'Ramesh Iyer',
      patientCode: 'RL-3195',
      age: 72,
      gender: 'M',
      previousVisits: 16,
      previousInpatients: 3,
      conditionCount: 10,
      medicationCount: 18,
      daysSinceLastVisit: 7,
    },
  },
];

function RiskGauge({ score, riskLevel }) {
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const offset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    riskLevel === 'HIGH'
      ? '#dc2626'
      : riskLevel === 'MODERATE'
      ? '#d97706'
      : '#059669';

  return (
    <div className="gauge-wrap">
      <svg width="144" height="144" viewBox="0 0 144 144">
        <circle
          cx="72"
          cy="72"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="12"
        />
        <circle
          cx="72"
          cy="72"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 72 72)"
          style={{ transition: 'stroke-dashoffset 0.5s ease' }}
        />
      </svg>
      <div className="gauge-center">
        <span className="gauge-number" style={{ color: strokeColor }}>
          {clamped.toFixed(1)}
        </span>
        <span className="gauge-caption">RISK / 100</span>
      </div>
    </div>
  );
}

export default function App() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [activeResult, setActiveResult] = useState(null);
  const [assessments, setAssessments] = useState([]);
  const [stats, setStats] = useState({
    totalAssessments: 0,
    averageRiskScore: 0,
    highRiskCount: 0,
    moderateRiskCount: 0,
    lowRiskCount: 0,
    mlServiceOnline: false,
    modelInfo: {},
  });
  const [backendOnline, setBackendOnline] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  async function loadDashboard(query = searchQuery) {
    try {
      const [statsData, listData] = await Promise.all([
        fetchStats(),
        fetchAssessments(query),
      ]);
      setStats(statsData);
      setAssessments(listData);
      setBackendOnline(true);
      setError('');
      if (!activeResult && listData.length > 0) {
        setActiveResult(listData[0]);
      }
    } catch (err) {
      setBackendOnline(false);
      setError(
        err.message ||
          'Unable to reach Spring Boot backend on http://localhost:8080.'
      );
    }
  }

  useEffect(() => {
    loadDashboard('');
  }, []);

  function handleChange(e) {
    const { name, value, type } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === 'number' ? (value === '' ? '' : Number(value)) : value,
    }));
  }

  function applyPreset(preset) {
    setForm(preset.data);
    setError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        ...form,
        age: Number(form.age),
        previousVisits: Number(form.previousVisits),
        previousInpatients: Number(form.previousInpatients),
        conditionCount: Number(form.conditionCount),
        medicationCount: Number(form.medicationCount),
        daysSinceLastVisit: Number(form.daysSinceLastVisit),
      };
      const saved = await predictRisk(payload);
      setActiveResult(saved);
      await loadDashboard(searchQuery);
    } catch (err) {
      setError(err.message || 'Prediction request failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSearch(e) {
    const q = e.target.value;
    setSearchQuery(q);
    try {
      const listData = await fetchAssessments(q);
      setAssessments(listData);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(e, id) {
    e.stopPropagation();
    try {
      await deleteAssessment(id);
      if (activeResult?.id === id) {
        setActiveResult(null);
      }
      await loadDashboard(searchQuery);
    } catch (err) {
      setError(err.message);
    }
  }

  const maxDriverAbs = activeResult?.riskDrivers?.length
    ? Math.max(
        0.05,
        ...activeResult.riskDrivers.map((d) => Math.abs(d.contribution))
      )
    : 1;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">
            <HeartPulse size={24} />
          </div>
          <div>
            <h1>RiskLens</h1>
            <p>Healthcare Risk Score Calculation Platform</p>
          </div>
        </div>

        <div className="status-pills">
          <span className="status-pill">
            <span className={`dot ${backendOnline ? 'online' : 'offline'}`} />
            Spring Boot + MySQL
          </span>
          <span className="status-pill">
            <span
              className={`dot ${stats.mlServiceOnline ? 'online' : 'offline'}`}
            />
            FastAPI ML ({stats.modelInfo?.model_type || 'LightGBM'})
          </span>
        </div>
      </header>

      <main className="main-container">
        {error && (
          <div className="alert-banner">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <section className="kpi-grid">
          <div className="kpi-card">
            <div>
              <div className="kpi-label">Total Assessments</div>
              <div className="kpi-value">{stats.totalAssessments}</div>
              <div className="kpi-sub">Stored in MySQL</div>
            </div>
            <div className="kpi-icon">
              <Users size={20} />
            </div>
          </div>

          <div className="kpi-card">
            <div>
              <div className="kpi-label">Average Risk Score</div>
              <div className="kpi-value">{stats.averageRiskScore}</div>
              <div className="kpi-sub">Scale 0 – 100</div>
            </div>
            <div className="kpi-icon">
              <Activity size={20} />
            </div>
          </div>

          <div className="kpi-card">
            <div>
              <div className="kpi-label">High Risk Flagged</div>
              <div className="kpi-value">{stats.highRiskCount}</div>
              <div className="kpi-sub">
                {stats.moderateRiskCount} Moderate • {stats.lowRiskCount} Low
              </div>
            </div>
            <div className="kpi-icon">
              <ShieldAlert size={20} />
            </div>
          </div>

          <div className="kpi-card">
            <div>
              <div className="kpi-label">Base Colab Model</div>
              <div className="kpi-value">
                {stats.modelInfo?.n_estimators || 100} Trees
              </div>
              <div className="kpi-sub">
                {stats.modelInfo?.features?.length || 8} Clinical Features
              </div>
            </div>
            <div className="kpi-icon">
              <BrainCircuit size={20} />
            </div>
          </div>
        </section>

        <section className="workspace-grid">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <ClipboardList size={19} color="#0f766e" />
                Patient Clinical Assessment
              </h2>
              <div className="preset-row">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="preset-btn"
                    onClick={() => applyPreset(preset)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="form-grid">
                <div className="field">
                  <label>
                    Patient Name <span className="field-tag">REQUIRED</span>
                  </label>
                  <input
                    name="patientName"
                    value={form.patientName}
                    onChange={handleChange}
                    placeholder="e.g. Priya Menon"
                    required
                  />
                </div>

                <div className="field">
                  <label>
                    Patient ID <span className="field-tag">OPTIONAL</span>
                  </label>
                  <input
                    name="patientCode"
                    value={form.patientCode}
                    onChange={handleChange}
                    placeholder="Auto-generated if blank"
                  />
                </div>

                <div className="field">
                  <label>
                    Age (Years) <span className="field-tag">AGE</span>
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="120"
                    name="age"
                    value={form.age}
                    onChange={handleChange}
                    required
                  />
                </div>

                <div className="field">
                  <label>
                    Gender <span className="field-tag">GENDER_F / M</span>
                  </label>
                  <select
                    name="gender"
                    value={form.gender}
                    onChange={handleChange}
                  >
                    <option value="F">Female (F)</option>
                    <option value="M">Male (M)</option>
                  </select>
                </div>

                <div className="field">
                  <label>
                    Previous Visits{' '}
                    <span className="field-tag">PREVIOUS_VISITS</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="500"
                    name="previousVisits"
                    value={form.previousVisits}
                    onChange={handleChange}
                    required
                  />
                </div>

                <div className="field">
                  <label>
                    Inpatient Stays{' '}
                    <span className="field-tag">PREVIOUS_INPATIENTS</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    name="previousInpatients"
                    value={form.previousInpatients}
                    onChange={handleChange}
                    required
                  />
                </div>

                <div className="field">
                  <label>
                    Active Conditions{' '}
                    <span className="field-tag">CONDITION_COUNT</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    name="conditionCount"
                    value={form.conditionCount}
                    onChange={handleChange}
                    required
                  />
                </div>

                <div className="field">
                  <label>
                    Active Medications{' '}
                    <span className="field-tag">MEDICATION_COUNT</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="150"
                    name="medicationCount"
                    value={form.medicationCount}
                    onChange={handleChange}
                    required
                  />
                </div>

                <div className="field" style={{ gridColumn: '1 / -1' }}>
                  <label>
                    Days Since Last Visit{' '}
                    <span className="field-tag">DAYS_SINCE_LAST_VISIT</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="3650"
                    name="daysSinceLastVisit"
                    value={form.daysSinceLastVisit}
                    onChange={handleChange}
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                className="submit-btn"
                disabled={submitting}
              >
                <Sparkles size={18} />
                {submitting
                  ? 'Scoring with LightGBM & Saving to MySQL...'
                  : 'Calculate & Save Risk Score'}
              </button>

              {error && (
                <div className="alert-banner" style={{ marginTop: '0.85rem' }}>
                  <AlertCircle size={18} />
                  <span>{error}</span>
                </div>
              )}
            </form>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <BrainCircuit size={19} color="#0f766e" />
                Risk Score & Feature Attribution
              </h2>
              {activeResult && (
                <span className="field-tag">{activeResult.patientCode}</span>
              )}
            </div>

            {!activeResult ? (
              <div className="empty-state">
                <HeartPulse size={40} color="#94a3b8" />
                <h3>No Assessment Selected</h3>
                <p>
                  Enter patient clinical parameters or select a demo preset on
                  the left to run the Colab LightGBM model via FastAPI and save
                  the record in MySQL.
                </p>
              </div>
            ) : (
              <>
                <div className="score-hero">
                  <RiskGauge
                    score={activeResult.riskScore}
                    riskLevel={activeResult.riskLevel}
                  />
                  <div className="score-meta">
                    <span className={`risk-badge ${activeResult.riskLevel}`}>
                      {activeResult.riskLevel} RISK
                    </span>
                    <h3 className="meta-patient">{activeResult.patientName}</h3>
                    <div className="meta-sub">
                      Model Probability:{' '}
                      <strong>
                        {(activeResult.riskProbability * 100).toFixed(2)}%
                      </strong>{' '}
                      • Predicted Class:{' '}
                      <strong>
                        {activeResult.predictedClass === 1
                          ? 'Elevated (1)'
                          : 'Baseline (0)'}
                      </strong>
                    </div>
                    <div className="meta-sub" style={{ marginTop: '0.2rem' }}>
                      Age {activeResult.age} • Gender {activeResult.gender} •{' '}
                      {activeResult.conditionCount} conditions •{' '}
                      {activeResult.medicationCount} meds
                    </div>
                  </div>
                </div>

                <div className="section-heading">
                  Per-Patient Feature Contributions (LightGBM TreeSHAP)
                </div>
                <div className="drivers-list">
                  {(activeResult.riskDrivers || []).map((driver) => {
                    const widthPct = Math.min(
                      100,
                      Math.round(
                        (Math.abs(driver.contribution) / maxDriverAbs) * 100
                      )
                    );
                    const barClass =
                      driver.direction === 'INCREASES_RISK'
                        ? 'up'
                        : driver.direction === 'DECREASES_RISK'
                        ? 'down'
                        : 'neutral';
                    const sign = driver.contribution > 0 ? '+' : '';
                    return (
                      <div key={driver.feature} className="driver-row">
                        <span className="driver-name" title={driver.feature}>
                          {driver.label}
                        </span>
                        <div className="driver-bar-track">
                          <div
                            className={`driver-bar-fill ${barClass}`}
                            style={{ width: `${Math.max(4, widthPct)}%` }}
                          />
                        </div>
                        <span className="driver-val">
                          {sign}
                          {driver.contribution.toFixed(3)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="section-heading">Clinical Recommendations</div>
                <ul className="recs-list">
                  {(activeResult.recommendations || []).map((rec, idx) => (
                    <li key={idx}>{rec}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Database size={19} color="#0f766e" />
              Patient Assessment History (MySQL)
            </h2>
            <div className="search-box">
              <Search size={15} color="#64748b" />
              <input
                value={searchQuery}
                onChange={handleSearch}
                placeholder="Search by patient name or ID..."
              />
            </div>
          </div>

          <div className="table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th>Age / Sex</th>
                  <th>Visits</th>
                  <th>Inpatient</th>
                  <th>Conditions</th>
                  <th>Meds</th>
                  <th>Days Gap</th>
                  <th>Risk Score</th>
                  <th>Tier</th>
                  <th>Assessed At</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {assessments.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11}
                      style={{
                        textAlign: 'center',
                        padding: '2rem',
                        color: '#64748b',
                      }}
                    >
                      No patient assessments recorded yet. Submit the form above
                      to create your first MySQL record.
                    </td>
                  </tr>
                ) : (
                  assessments.map((row) => (
                    <tr
                      key={row.id}
                      className={
                        activeResult?.id === row.id ? 'selected-row' : ''
                      }
                      onClick={() => setActiveResult(row)}
                    >
                      <td>
                        <strong>{row.patientName}</strong>
                        <div className="field-tag">{row.patientCode}</div>
                      </td>
                      <td>
                        {row.age} / {row.gender}
                      </td>
                      <td>{row.previousVisits}</td>
                      <td>{row.previousInpatients}</td>
                      <td>{row.conditionCount}</td>
                      <td>{row.medicationCount}</td>
                      <td>{row.daysSinceLastVisit}d</td>
                      <td>
                        <strong>{row.riskScore.toFixed(1)}</strong>
                      </td>
                      <td>
                        <span className={`risk-badge ${row.riskLevel}`}>
                          {row.riskLevel}
                        </span>
                      </td>
                      <td>{new Date(row.createdAt).toLocaleString()}</td>
                      <td>
                        <button
                          type="button"
                          className="icon-btn"
                          title="Delete assessment"
                          onClick={(e) => handleDelete(e, row.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}

