import { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart2,
  Bell,
  BrainCircuit,
  ChevronDown,
  ClipboardList,
  Database,
  FlaskConical,
  HeartPulse,
  LayoutDashboard,
  LineChart,
  Menu,
  MessageSquare,
  Search,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  deleteAssessment,
  fetchAssessments,
  fetchCareTeamOverview,
  fetchPatientTrend,
  fetchRisingAlerts,
  fetchStats,
  markAllNotificationsRead,
  markNotificationRead,
  predictRisk,
} from './api/risklensApi';
import AlertsCareTeamsPanel from './components/AlertsCareTeamsPanel';
import PatientProfile360 from './components/PatientProfile360';
import ModelMonitoringDashboard from './components/ModelMonitoringDashboard';
import RecordConversationPanel from './components/RecordConversationPanel';
import RiskTrendPanel from './components/RiskTrendPanel';
import RecommendationsPanel from './components/RecommendationsPanel';
import SplashLoader3D from './components/SplashLoader3D';
import VisualizationsPanel from './components/VisualizationsPanel';
import WhatIfSimulator from './components/WhatIfSimulator';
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
  assessedDate: '',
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
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [allAssessments, setAllAssessments] = useState([]);
  const [selectedPatientCode, setSelectedPatientCode] = useState('');
  const [patientTrend, setPatientTrend] = useState(null);
  const [risingAlerts, setRisingAlerts] = useState([]);
  const [trendLoading, setTrendLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [alertCounts, setAlertCounts] = useState({ activeAlertsCount: 0, unreadNotificationsCount: 0 });
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifItems, setNotifItems] = useState([]);
  const [notifAlerts, setNotifAlerts] = useState([]);

  async function loadPatientTrend(patientCode) {
    if (!patientCode) {
      setPatientTrend(null);
      return;
    }
    setTrendLoading(true);
    try {
      const data = await fetchPatientTrend({ patientCode });
      setPatientTrend(data);
    } catch {
      setPatientTrend(null);
    } finally {
      setTrendLoading(false);
    }
  }

  async function loadDashboard(query = searchQuery, preferredPatientCode = null) {
    try {
      const [statsData, listData, alertsData, fullList, careOverview] = await Promise.all([
        fetchStats(),
        fetchAssessments(query),
        fetchRisingAlerts(),
        query ? fetchAssessments('') : Promise.resolve(null),
        fetchCareTeamOverview().catch(() => null),
      ]);
      if (careOverview?.kpis) {
        setAlertCounts({
          activeAlertsCount: careOverview.kpis.activeAlertsCount ?? 0,
          unreadNotificationsCount: careOverview.kpis.unreadNotificationsCount ?? 0,
        });
        setNotifItems(careOverview.notifications || []);
        setNotifAlerts((careOverview.alerts || []).filter((a) => a.status !== 'RESOLVED'));
      }
      const masterList = fullList || listData;
      setStats(statsData);
      setAssessments(listData);
      setAllAssessments(masterList);
      setRisingAlerts(alertsData);
      setBackendOnline(true);
      setError('');

      if (!activeResult && listData.length > 0) {
        setActiveResult(listData[0]);
      }

      const targetCode =
        preferredPatientCode ||
        selectedPatientCode ||
        alertsData[0]?.patientCode ||
        masterList[0]?.patientCode ||
        '';

      if (targetCode && masterList.some((a) => a.patientCode === targetCode)) {
        setSelectedPatientCode(targetCode);
        await loadPatientTrend(targetCode);
      } else if (masterList.length > 0) {
        const fallbackCode = masterList[0].patientCode;
        setSelectedPatientCode(fallbackCode);
        await loadPatientTrend(fallbackCode);
      } else {
        setSelectedPatientCode('');
        setPatientTrend(null);
      }
    } catch (err) {
      setBackendOnline(false);
      setError(
        err.message ||
          'Unable to reach Spring Boot backend on http://localhost:8080.'
      );
    } finally {
      setInitialLoaded(true);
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
    setForm({ ...preset.data, assessedDate: form.assessedDate || '' });
    setError('');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        patientName: form.patientName,
        patientCode: form.patientCode,
        age: Number(form.age),
        gender: form.gender,
        previousVisits: Number(form.previousVisits),
        previousInpatients: Number(form.previousInpatients),
        conditionCount: Number(form.conditionCount),
        medicationCount: Number(form.medicationCount),
        daysSinceLastVisit: Number(form.daysSinceLastVisit),
        assessedAt: form.assessedDate
          ? `${form.assessedDate}T10:00:00Z`
          : null,
      };
      const saved = await predictRisk(payload);
      setActiveResult(saved);
      await loadDashboard(searchQuery, saved.patientCode);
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

  const uniquePatients = Object.values(
    allAssessments.reduce((acc, item) => {
      if (!acc[item.patientCode]) {
        acc[item.patientCode] = {
          patientCode: item.patientCode,
          patientName: item.patientName,
          count: 0,
        };
      }
      acc[item.patientCode].count += 1;
      return acc;
    }, {})
  );

  function handleSelectPatientCode(code) {
    setSelectedPatientCode(code);
    loadPatientTrend(code);
    const latestForPatient = allAssessments.find((a) => a.patientCode === code);
    if (latestForPatient) {
      setActiveResult(latestForPatient);
    }
  }

  function handleSelectAssessmentById(id) {
    const found = allAssessments.find((a) => a.id === id);
    if (found) {
      setActiveResult(found);
      if (found.patientCode !== selectedPatientCode) {
        setSelectedPatientCode(found.patientCode);
        loadPatientTrend(found.patientCode);
      }
    }
  }

  const pendingReviewsCount = (activeResult?.structuredRecommendations || []).filter(
    (r) => r.review_status === 'PENDING_REVIEW'
  ).length;

  const NAV_ITEMS = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'calculator', label: 'Patient Assessment', icon: ClipboardList },
    { id: 'visualizations', label: 'Visualizations', icon: BarChart2 },
    {
      id: 'trend',
      label: 'Risk Trend',
      icon: LineChart,
      badge: risingAlerts.length > 0 ? risingAlerts.length : null,
      badgeTone: 'danger',
    },
    { id: 'whatif', label: 'What-if Simulator', icon: FlaskConical },
    {
      id: 'recommendations',
      label: 'Recommendations',
      icon: Stethoscope,
      badge: pendingReviewsCount > 0 ? pendingReviewsCount : null,
      badgeTone: 'teal',
    },
    {
      id: 'alerts',
      label: 'Alerts & Care Teams',
      icon: Bell,
      badge: alertCounts.activeAlertsCount > 0 ? alertCounts.activeAlertsCount : null,
      badgeTone: 'danger',
    },
    { id: 'profile', label: 'Patient Profiles', icon: UserCheck },
    {
      id: 'conversation',
      label: 'AI Record Conversation',
      icon: MessageSquare,
    },
    { id: 'monitoring', label: 'Model & Fairness', icon: BrainCircuit },
    { id: 'history', label: 'Assessment History', icon: Database },
  ];

  const VIEW_TITLES = {
    dashboard: {
      title: 'Clinical Risk Dashboard',
      sub: 'Overview of patient risk scores, active alerts, and LightGBM visualizations.',
    },
    calculator: {
      title: 'Patient Clinical Assessment',
      sub: 'Score a patient using your Colab-trained LightGBM model and save to MySQL.',
    },
    visualizations: {
      title: 'Visualizations',
      sub: 'Clean clinical gauges, Score vs 100 breakdown, and prediction flow.',
    },
    trend: {
      title: 'Patient Risk Trend Monitoring',
      sub: 'Track longitudinal score progression, sudden spikes, and SHAP shifts.',
    },
    whatif: {
      title: 'What-if Scenario Simulator',
      sub: 'Simulate input changes against FastAPI LightGBM without altering saved records.',
    },
    recommendations: {
      title: 'Intelligent Recommendation Engine',
      sub: 'SHAP-driven clinical follow-up actions with clinician review & approval.',
    },
    alerts: {
      title: 'Alerts & Care Team Assignment',
      sub: 'Early warning alerts, doctor/nurse/care manager assignment, notifications, and audit trail.',
    },
    profile: {
      title: 'Patient 360° Profile',
      sub: 'Comprehensive view of patient history, risk trends, care plans, and recommendations.',
    },
    conversation: {
      title: 'AI Patient Record Conversation',
      sub: 'Ask questions about patient records, risk scores, trends and care recommendations using natural language or voice.',
      beta: true,
    },
    monitoring: {
      title: 'Model Performance & Fairness',
      sub: 'Accuracy, precision, recall, F1, ROC-AUC, PR-AUC, calibration, equity, and drift monitoring.',
    },
    history: {
      title: 'Patient Assessment History',
      sub: 'Click any patient row to open their full Patient 360° Profile.',
    },
  };

  const currentMeta = VIEW_TITLES[activeTab] || VIEW_TITLES.dashboard;

  return (
    <div className="dashboard-layout">
      {showSplash && (
        <SplashLoader3D
          ready={initialLoaded}
          onFinish={() => setShowSplash(false)}
        />
      )}

      {mobileMenuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside className={`sidebar ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="sidebar-top">
          <div className="brand">
            <div className="brand-icon">
              <HeartPulse size={22} />
            </div>
            <div>
              <h1>RiskLens</h1>
              <p>Healthcare Risk Platform</p>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-close-btn"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`sidebar-link ${isActive ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
              >
                <span className="sidebar-link-left">
                  <Icon size={18} />
                  <span>{item.label}</span>
                </span>
                {item.badge !== null && item.badge !== undefined && (
                  <span className={`sidebar-badge ${item.badgeTone || ''}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-status-title">System Status</div>
          <div className="sidebar-status-item">
            <span className={`dot ${backendOnline ? 'online' : 'offline'}`} />
            <span>Spring Boot + MySQL</span>
          </div>
          <div className="sidebar-status-item">
            <span
              className={`dot ${stats.mlServiceOnline ? 'online' : 'offline'}`}
            />
            <span>FastAPI ({stats.modelInfo?.model_type || 'LightGBM'})</span>
          </div>
          <div className="sidebar-status-item">
            <span
              className={`dot ${
                stats.modelInfo?.voice_assistant?.voice_model_loaded
                  ? 'online'
                  : 'offline'
              }`}
            />
            <span>Voice &amp; RAG AI</span>
          </div>
        </div>
      </aside>

      <div className="dashboard-content">
        <header className="dash-topbar">
          <div className="dash-topbar-left">
            <button
              type="button"
              className="menu-toggle-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <div>
              <div className="dash-title-row">
                <h2 className="dash-page-title">{currentMeta.title}</h2>
                {currentMeta.beta && <span className="beta-pill">Beta</span>}
              </div>
              <p className="dash-page-sub">{currentMeta.sub}</p>
            </div>
          </div>

          <div className="dash-topbar-right">
            <div className="notif-dropdown-anchor">
              <button
                type="button"
                className={`notif-bell-btn ${notifOpen ? 'open' : ''}`}
                title="Toggle Notification Centre"
                aria-expanded={notifOpen}
                onClick={async () => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next) {
                    const ov = await fetchCareTeamOverview().catch(() => null);
                    if (ov) {
                      setNotifItems(ov.notifications || []);
                      setNotifAlerts((ov.alerts || []).filter((a) => a.status !== 'RESOLVED'));
                      if (ov.kpis) {
                        setAlertCounts({
                          activeAlertsCount: ov.kpis.activeAlertsCount ?? 0,
                          unreadNotificationsCount: ov.kpis.unreadNotificationsCount ?? 0,
                        });
                      }
                    }
                  }
                }}
              >
                <Bell size={17} />
                <ChevronDown
                  size={14}
                  className={`notif-chevron ${notifOpen ? 'rotated' : ''}`}
                />
                {(alertCounts.activeAlertsCount > 0 || alertCounts.unreadNotificationsCount > 0) && (
                  <span className="notif-bell-count">
                    {alertCounts.activeAlertsCount + alertCounts.unreadNotificationsCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="notif-clickaway"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div className="notif-drawer-panel" role="menu">
                    <div className="notif-drawer-head">
                      <div>
                        <strong>Notifications &amp; Alerts</strong>
                        <span>
                          {notifAlerts.length} active alerts • {alertCounts.unreadNotificationsCount} unread
                        </span>
                      </div>
                      {alertCounts.unreadNotificationsCount > 0 && (
                        <button
                          type="button"
                          className="notif-markall-btn"
                          onClick={async () => {
                            await markAllNotificationsRead().catch(() => null);
                            await loadDashboard(searchQuery);
                          }}
                        >
                          Mark all read
                        </button>
                      )}
                    </div>

                    <div className="notif-drawer-body">
                      {notifAlerts.length === 0 && notifItems.length === 0 ? (
                        <div className="notif-empty">
                          No active alerts or notifications right now.
                        </div>
                      ) : (
                        <>
                          {notifAlerts.slice(0, 4).map((al) => (
                            <button
                              key={`al-${al.id}`}
                              type="button"
                              className="notif-drawer-item"
                              onClick={() => {
                                setNotifOpen(false);
                                setSelectedPatientCode(al.patientCode);
                                loadPatientTrend(al.patientCode);
                                const found = allAssessments.find(
                                  (a) => a.patientCode === al.patientCode
                                );
                                if (found) setActiveResult(found);
                                setActiveTab('profile');
                              }}
                            >
                              <div className="notif-item-top">
                                <span className={`risk-badge ${al.severity === 'HIGH' ? 'HIGH' : 'MODERATE'}`}>
                                  {al.severity}
                                </span>
                                <strong>{al.patientName}</strong>
                                <span className="field-tag">{al.status}</span>
                              </div>
                              <div className="notif-item-msg">{al.reason}</div>
                            </button>
                          ))}

                          {notifItems.slice(0, 5).map((n) => (
                            <div
                              key={`nf-${n.id}`}
                              className={`notif-drawer-item ${n.deliveryStatus === 'SENT' ? 'unread' : ''}`}
                            >
                              <div className="notif-item-top">
                                <strong>{n.recipientName}</strong>
                                <span className="field-tag">{n.recipientRole}</span>
                                {n.deliveryStatus === 'SENT' && (
                                  <button
                                    type="button"
                                    className="notif-read-pill"
                                    onClick={async () => {
                                      await markNotificationRead(n.id).catch(() => null);
                                      await loadDashboard(searchQuery);
                                    }}
                                  >
                                    Mark read
                                  </button>
                                )}
                              </div>
                              <div className="notif-item-msg">{n.message}</div>
                            </div>
                          ))}
                        </>
                      )}
                    </div>

                    <div className="notif-drawer-foot">
                      <button
                        type="button"
                        className="new-assess-btn"
                        style={{ width: '100%', justifyContent: 'center' }}
                        onClick={() => {
                          setNotifOpen(false);
                          setActiveTab('alerts');
                        }}
                      >
                        Open Alerts &amp; Care Teams →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
            {activeResult && (
              <div className="active-patient-chip">
                <span>Active:</span>
                <strong>{activeResult.patientName}</strong>
                <span className={`risk-badge ${activeResult.riskLevel}`}>
                  {activeResult.riskScore.toFixed(1)}
                </span>
              </div>
            )}
            <button
              type="button"
              className="new-assess-btn"
              onClick={() => setActiveTab('calculator')}
            >
              <Sparkles size={15} />
              New Assessment
            </button>
          </div>
        </header>

        <main className="main-container dash-main">
          {error && (
            <div className="alert-banner">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <>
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

              <VisualizationsPanel assessment={activeResult} />
            </>
          )}

          {activeTab === 'calculator' && (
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

                <div className="field">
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

                <div className="field">
                  <label>
                    Assessment Date <span className="field-tag">OPTIONAL</span>
                  </label>
                  <input
                    type="date"
                    name="assessedDate"
                    value={form.assessedDate}
                    onChange={handleChange}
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

                <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="preset-btn"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    onClick={() => setActiveTab('whatif')}
                  >
                    <FlaskConical size={15} />
                    Simulate What-if Scenario
                  </button>
                  <button
                    type="button"
                    className="preset-btn"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                    onClick={() => setActiveTab('recommendations')}
                  >
                    <Sparkles size={15} />
                    Open Recommendation Engine
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
        )}

        {activeTab === 'visualizations' && (
          <VisualizationsPanel assessment={activeResult} />
        )}

        {activeTab === 'trend' && (
        <RiskTrendPanel
          patients={uniquePatients}
          selectedPatientCode={selectedPatientCode}
          onSelectPatientCode={handleSelectPatientCode}
          trend={patientTrend}
          risingAlerts={risingAlerts}
          loading={trendLoading}
          selectedAssessmentId={activeResult?.id}
          onSelectAssessmentId={handleSelectAssessmentById}
        />
        )}

        {activeTab === 'whatif' && (
        <WhatIfSimulator
          assessments={allAssessments}
          selectedAssessment={activeResult}
          onSelectAssessment={(item) => {
            setActiveResult(item);
            if (item.patientCode !== selectedPatientCode) {
              setSelectedPatientCode(item.patientCode);
              loadPatientTrend(item.patientCode);
            }
          }}
        />
        )}

        {activeTab === 'recommendations' && (
        <RecommendationsPanel
          assessments={allAssessments}
          selectedAssessment={activeResult}
          onSelectAssessment={(item) => {
            setActiveResult(item);
            if (item.patientCode !== selectedPatientCode) {
              setSelectedPatientCode(item.patientCode);
              loadPatientTrend(item.patientCode);
            }
          }}
          onAssessmentUpdated={(updated) => {
            setActiveResult(updated);
            setAssessments((prev) =>
              prev.map((a) => (a.id === updated.id ? updated : a))
            );
            setAllAssessments((prev) =>
              prev.map((a) => (a.id === updated.id ? updated : a))
            );
          }}
        />
        )}

        {activeTab === 'alerts' && (
        <AlertsCareTeamsPanel
          onOpenPatientProfile={(code) => {
            setSelectedPatientCode(code);
            loadPatientTrend(code);
            const found = allAssessments.find((a) => a.patientCode === code);
            if (found) setActiveResult(found);
            setActiveTab('profile');
          }}
          onOverviewChanged={(ov) => {
            if (ov?.kpis) {
              setAlertCounts({
                activeAlertsCount: ov.kpis.activeAlertsCount ?? 0,
                unreadNotificationsCount: ov.kpis.unreadNotificationsCount ?? 0,
              });
            }
          }}
        />
        )}

        {activeTab === 'profile' && (
        <PatientProfile360
          patients={uniquePatients}
          patientCode={selectedPatientCode || uniquePatients[0]?.patientCode || ''}
          onSelectPatientCode={(code) => handleSelectPatientCode(code)}
          onBackToPatients={() => setActiveTab('history')}
          onNewAssessmentForPatient={(prof) => {
            setForm((prev) => ({
              ...prev,
              patientName: prof.patientName,
              patientCode: prof.patientCode,
              age: prof.age,
              gender: prof.gender,
            }));
            setActiveTab('calculator');
          }}
          onInspectAssessment={(item) => {
            setActiveResult(item);
            setActiveTab('calculator');
          }}
          onOpenRecommendations={(item) => {
            setActiveResult(item);
            setActiveTab('recommendations');
          }}
        />
        )}

        {activeTab === 'conversation' && (
        <RecordConversationPanel
          activePatient={activeResult}
          patients={uniquePatients}
          onOpenPatientProfile={(code) => {
            handleSelectPatientCode(code);
            setActiveTab('profile');
          }}
        />
        )}

        {activeTab === 'monitoring' && <ModelMonitoringDashboard />}

        {(activeTab === 'dashboard' || activeTab === 'history') && (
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
                      onClick={() => {
                        setActiveResult(row);
                        setSelectedPatientCode(row.patientCode);
                        loadPatientTrend(row.patientCode);
                        setActiveTab('profile');
                      }}
                    >
                      <td>
                        <strong>{row.patientName}</strong>
                        <div className="field-tag">{row.patientCode} • View 360° →</div>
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
        )}
        </main>
      </div>
    </div>
  );
}

