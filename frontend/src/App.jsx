import { useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart2,
  Bell,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  Database,
  FileText,
  FlaskConical,
  HeartPulse,
  LayoutDashboard,
  LineChart,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import {
  clearStoredRbacActor,
  deleteAssessment,
  extractClinicalNote,
  fetchAssessments,
  fetchCareTeamOverview,
  fetchCohortBriefing,
  fetchPatientTrend,
  fetchRbacMatrix,
  fetchRisingAlerts,
  fetchScopedSelectionRequests,
  fetchStats,
  getPermissionsForRole,
  getStoredRbacActor,
  isTabAllowedForRole,
  markAllNotificationsRead,
  markNotificationRead,
  predictRisk,
  ROLE_ALLOWED_TABS,
  setStoredRbacActor,
  updateAlertStatus,
} from './api/risklensApi';
import AiClinicalLab from './components/AiClinicalLab';
import AlertsCareTeamsPanel from './components/AlertsCareTeamsPanel';
import DoctorPriorityQueue from './components/DoctorPriorityQueue';
import IncomingRequestsPanel from './components/IncomingRequestsPanel';
import InsurancePolicyForm from './components/InsurancePolicyForm';
import LoginPage from './components/LoginPage';
import LongitudinalMedicalHistory from './components/LongitudinalMedicalHistory';
import MedicalRecordGovernance from './components/MedicalRecordGovernance';
import AdminUserManagement from './components/AdminUserManagement';
import SendNotificationPage from './components/SendNotificationPage';
import PatientDoctorMappingView from './components/PatientDoctorMappingView';
import PatientProfile360 from './components/PatientProfile360';
import PatientSelectionPortal from './components/PatientSelectionPortal';
import PlatformHelpChatbot from './components/PlatformHelpChatbot';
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

const NOTE_SAMPLES = [
  {
    label: 'Cardiology Discharge Note',
    text: 'Discharge Summary: Patient Priya Menon (ID RL-4120), 66-year-old female discharged 2 weeks ago after acute CHF decompensation (her 2nd inpatient hospitalization in 12 months). She has 14 clinic visits over the past year and 7 active conditions (CHF, Type 2 Diabetes, CKD Stage 3, Hypertension, Atrial Fibrillation, Dyslipidemia, Anemia). Active meds (11): Furosemide, Lisinopril, Carvedilol, Apixaban, Metformin, Empagliflozin, Atorvastatin, Spironolactone, Potassium Chloride, Pantoprazole, Aspirin. Weight up 2 kg since discharge; mild ankle edema reported.',
  },
  {
    label: 'Diabetes Follow-Up Note',
    text: 'Outpatient Progress Note: Mr. Vikram Rao, 52 y/o male seen 4 months ago (120 days since last visit). History of 5 chronic conditions: Type 2 Diabetes, Hypertension, Hyperlipidemia, Obesity, Mild Neuropathy. Taking 7 medications (Metformin, Glimepiride, Telmisartan, Rosuvastatin, Pregabalin, Vitamin D3, Low-dose Aspirin). 8 prior outpatient visits, 0 inpatient admissions. Missed last two lab checks; HbA1c overdue.',
  },
];

function RiskGauge({ score, riskLevel }) {
  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, Number(score) || 0));
  const offset = circumference - (clamped / 100) * circumference;

  const palette =
    riskLevel === 'HIGH'
      ? { start: '#fb7185', end: '#dc2626', text: '#b91c1c', track: '#fee2e2', glow: 'rgba(220,38,38,0.18)' }
      : riskLevel === 'MODERATE'
      ? { start: '#fbbf24', end: '#d97706', text: '#b45309', track: '#fef3c7', glow: 'rgba(217,119,6,0.18)' }
      : { start: '#34d399', end: '#059669', text: '#047857', track: '#d1fae5', glow: 'rgba(5,150,105,0.18)' };

  const gradId = `riskGaugeGrad-${riskLevel || 'LOW'}`;

  return (
    <div className="gauge-wrap" style={{ filter: `drop-shadow(0 6px 14px ${palette.glow})` }}>
      <svg width="148" height="148" viewBox="0 0 148 148">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.start} />
            <stop offset="100%" stopColor={palette.end} />
          </linearGradient>
        </defs>
        <circle
          cx="74"
          cy="74"
          r="67"
          fill="none"
          stroke="rgba(15,23,42,0.08)"
          strokeWidth="1"
          strokeDasharray="3 5"
        />
        <circle
          cx="74"
          cy="74"
          r={radius - 9}
          fill="#ffffff"
        />
        <circle
          cx="74"
          cy="74"
          r={radius}
          fill="none"
          stroke={palette.track}
          strokeWidth="11"
        />
        <circle
          cx="74"
          cy="74"
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 74 74)"
          style={{ transition: 'stroke-dashoffset 0.55s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="gauge-center">
        <span className="gauge-number" style={{ color: palette.text }}>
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
  const [profileMode, setProfileMode] = useState('mapping'); // 'mapping' | 'full'
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [alertCounts, setAlertCounts] = useState({ activeAlertsCount: 0, unreadNotificationsCount: 0 });
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifItems, setNotifItems] = useState([]);
  const [notifAlerts, setNotifAlerts] = useState([]);
  const [careOverviewData, setCareOverviewData] = useState(null);
  const [activeActor, setActiveActor] = useState(() => getStoredRbacActor());
  const [rbacInfo, setRbacInfo] = useState(null);

  const [noteText, setNoteText] = useState('');
  const [extractingNote, setExtractingNote] = useState(false);
  const [extractedMeta, setExtractedMeta] = useState(null);
  const [extractError, setExtractError] = useState('');

  const [briefing, setBriefing] = useState(null);
  const [briefingLoading, setBriefingLoading] = useState(false);
  const [briefingError, setBriefingError] = useState('');

  const perms = getPermissionsForRole(activeActor?.role || 'PATIENT', rbacInfo);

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
      const [statsData, listData, alertsData, fullList, careOverview, rbacData, selectionData] = await Promise.all([
        fetchStats(),
        fetchAssessments(query),
        fetchRisingAlerts(),
        query ? fetchAssessments('') : Promise.resolve(null),
        fetchCareTeamOverview().catch(() => null),
        fetchRbacMatrix().catch(() => null),
        fetchScopedSelectionRequests().catch(() => null),
      ]);
      if (rbacData) {
        setRbacInfo(rbacData);
      }
      if (careOverview) {
        setCareOverviewData(careOverview);
      }
      const selectionNotifs = Array.isArray(selectionData?.notifications)
        ? selectionData.notifications
        : [];
      if (activeActor?.role === 'PATIENT') {
        const careNotifs = Array.isArray(careOverview?.notifications) ? careOverview.notifications : [];
        const seenIds = new Set(careNotifs.map((n) => n.id));
        const merged = [...careNotifs, ...selectionNotifs.filter((n) => !seenIds.has(n.id))];
        setAlertCounts({
          activeAlertsCount: 0,
          unreadNotificationsCount: merged.filter((n) => n.deliveryStatus !== 'READ').length,
        });
        setNotifItems(merged);
        setNotifAlerts([]);
      } else if (careOverview?.kpis) {
        const careNotifs = Array.isArray(careOverview.notifications) ? careOverview.notifications : [];
        const seenIds = new Set(careNotifs.map((n) => n.id));
        const mergedNotifs = [...careNotifs, ...selectionNotifs.filter((n) => !seenIds.has(n.id))];
        const unreadMerged = mergedNotifs.filter((n) => n.deliveryStatus !== 'READ').length;
        setAlertCounts({
          activeAlertsCount: careOverview.kpis.activeAlertsCount ?? 0,
          unreadNotificationsCount: unreadMerged,
        });
        setNotifItems(mergedNotifs);
        setNotifAlerts((careOverview.alerts || []).filter((a) => a.status !== 'RESOLVED'));
      }
      const masterList = fullList || listData;
      setStats(statsData);
      setAssessments(listData);
      setAllAssessments(masterList);
      setRisingAlerts(alertsData);
      setBackendOnline(true);
      setError('');

      if (activeActor?.role === 'PATIENT') {
        const ownCode = (activeActor.patientCode || '').toUpperCase();
        const ownAssessment = ownCode
          ? listData.find((a) => (a.patientCode || '').toUpperCase() === ownCode)
          : null;
        setActiveResult(ownAssessment || null);
      } else if (activeActor?.role === 'DOCTOR') {
        // Only auto-select an assessment if it belongs to one of this doctor's assigned patients
        const myCodes = new Set(
          (careOverview?.assignments || [])
            .filter(
              (a) =>
                (activeActor.id && a.doctorId === activeActor.id) ||
                (a.doctorName &&
                  activeActor.fullName &&
                  a.doctorName.toLowerCase() === activeActor.fullName.toLowerCase())
            )
            .map((a) => (a.patientCode || '').toUpperCase())
        );
        const ownDocAssessment = listData.find((a) =>
          myCodes.has((a.patientCode || '').toUpperCase())
        );
        setActiveResult(ownDocAssessment || null);
      } else if (!activeResult && listData.length > 0) {
        setActiveResult(listData[0]);
      }

      const targetCode =
        activeActor?.role === 'PATIENT'
          ? activeActor.patientCode || ''
          : preferredPatientCode ||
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
    if (activeActor) {
      loadDashboard('');
    } else {
      setInitialLoaded(true);
    }
  }, [activeActor?.id, activeActor?.role, activeActor?.fullName, activeTab]);

  useEffect(() => {
    if (activeActor && activeActor.role === 'PATIENT') {
      setForm((prev) => ({
        ...prev,
        patientName: activeActor.fullName || prev.patientName,
        patientCode: activeActor.patientCode || prev.patientCode,
      }));
    }
  }, [activeActor?.role, activeActor?.fullName, activeActor?.patientCode, activeTab]);

  useEffect(() => {
    if (activeActor && !isTabAllowedForRole(activeTab, activeActor.role)) {
      setActiveTab('dashboard');
    }
  }, [activeActor?.role, activeTab]);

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

  function handleLoginSuccess(actor) {
    setActiveResult(null);
    setSelectedPatientCode('');
    setAssessments([]);
    setAllAssessments([]);
    setRisingAlerts([]);
    setPatientTrend(null);
    setActiveActor(actor);
    setStoredRbacActor(actor);
    if (actor?.rbac) {
      setRbacInfo(actor.rbac);
    }
    setActiveTab('dashboard');
    setError('');
  }

  function handleLogout() {
    try {
      window.google?.accounts?.id?.disableAutoSelect?.();
    } catch {
      // ignore GSI cleanup errors
    }
    clearStoredRbacActor();
    setActiveResult(null);
    setSelectedPatientCode('');
    setAssessments([]);
    setAllAssessments([]);
    setRisingAlerts([]);
    setPatientTrend(null);
    setActiveActor(null);
    setRbacInfo(null);
    setNotifOpen(false);
    setNotifItems([]);
    setNotifAlerts([]);
    setAlertCounts({ activeAlertsCount: 0, unreadNotificationsCount: 0 });
    setActiveTab('dashboard');
  }

  async function handleExtractNote(autoScore = false) {
    if (!noteText.trim() || noteText.trim().length < 10) {
      setExtractError('Paste or upload a clinical note (at least 10 characters).');
      return;
    }
    setExtractingNote(true);
    setExtractError('');
    try {
      const data = await extractClinicalNote(noteText.trim());
      setExtractedMeta(data);
      const nextForm = {
        patientName: data.patient_name || form.patientName || 'Clinical Note Patient',
        patientCode: data.patient_code || '',
        age: Number(data.age ?? form.age),
        gender: data.gender === 'M' ? 'M' : 'F',
        previousVisits: Number(data.previous_visits ?? form.previousVisits),
        previousInpatients: Number(data.previous_inpatients ?? form.previousInpatients),
        conditionCount: Number(data.condition_count ?? form.conditionCount),
        medicationCount: Number(data.medication_count ?? form.medicationCount),
        daysSinceLastVisit: Number(data.days_since_last_visit ?? form.daysSinceLastVisit),
        assessedDate: form.assessedDate || '',
      };
      setForm(nextForm);

      if (autoScore) {
        setSubmitting(true);
        const saved = await predictRisk({
          patientName: nextForm.patientName,
          patientCode: nextForm.patientCode,
          age: Number(nextForm.age),
          gender: nextForm.gender,
          previousVisits: Number(nextForm.previousVisits),
          previousInpatients: Number(nextForm.previousInpatients),
          conditionCount: Number(nextForm.conditionCount),
          medicationCount: Number(nextForm.medicationCount),
          daysSinceLastVisit: Number(nextForm.daysSinceLastVisit),
          assessedAt: nextForm.assessedDate ? `${nextForm.assessedDate}T10:00:00Z` : null,
        });
        setActiveResult(saved);
        await loadDashboard(searchQuery, saved.patientCode);
      }
    } catch (err) {
      setExtractError(err.message || 'AI note extraction failed.');
    } finally {
      setExtractingNote(false);
      setSubmitting(false);
    }
  }

  function handleNoteFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setNoteText(reader.result.slice(0, 7500));
        setExtractError('');
      }
    };
    reader.readAsText(file);
  }

  async function handleQuickAckAlert(alertId) {
    try {
      await updateAlertStatus(alertId, {
        status: 'ACKNOWLEDGED',
        actorName: `${activeActor.fullName} (${activeActor.role})`,
      });
      await loadDashboard(searchQuery);
    } catch (err) {
      setError(err.message || 'Unable to acknowledge alert.');
    }
  }

  async function handleGenerateCohortBriefing() {
    setBriefingLoading(true);
    setBriefingError('');
    try {
      const data = await fetchCohortBriefing();
      setBriefing(data);
    } catch (err) {
      setBriefingError(err.message || 'Failed to generate AI cohort briefing.');
    } finally {
      setBriefingLoading(false);
    }
  }

  const pendingReviewsCount = (activeResult?.structuredRecommendations || []).filter(
    (r) => r.review_status === 'PENDING_REVIEW'
  ).length;

  const NAV_ITEMS = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'myhealth', label: 'My Health — Medical History', icon: HeartPulse },
    { id: 'users', label: 'User Management', icon: Users },
    { id: 'messages', label: 'Send Notification', icon: Bell },
    { id: 'teamselect', label: 'Find Doctor', icon: UserCheck },
    { id: 'governance', label: 'Medical Record Governance', icon: ShieldAlert },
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
      id: 'profile',
      label: 'Patient Profiles',
      icon: UserCheck,
    },
    {
      id: 'ailab',
      label: 'AI Clinical Lab',
      icon: Wand2,
    },
    {
      id: 'conversation',
      label: 'AI Record Conversation',
      icon: MessageSquare,
    },
    {
      id: 'monitoring',
      label: 'Model & Fairness',
      icon: BrainCircuit,
      locked: !perms.MODEL_MONITORING_VIEW,
    },
    { id: 'history', label: 'Assessment History', icon: Database },
  ];

  const VIEW_TITLES = {
    dashboard: {
      title: 'Clinical Risk Dashboard',
      sub: 'Overview of patient risk scores, active alerts, and LightGBM visualizations.',
    },
    myhealth: {
      title: 'My Medical History',
      sub: '',
    },
    users: {
      title: 'Admin → User & Role Management',
      sub: '',
    },
    messages: {
      title: 'Send Notification',
      sub: 'Send a targeted notification to a specific user or a common announcement to everyone.',
    },
    governance: {
      title: 'Patient Management → Medical Record Governance',
      sub: '',
    },
    teamselect: {
      title: 'Select Doctor',
      sub: 'Browse verified Doctors, submit assignment requests, and track multi-channel request updates.',
    },
    insurance: {
      title: 'Insurance Policy',
      sub: 'Add and manage your health insurance policy details for administrator review.',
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
      sub:
        activeActor?.role === 'DOCTOR'
          ? ''
          : 'SHAP-driven clinical follow-up actions with clinician review & approval.',
    },
    alerts: {
      title: 'Alerts & Care Team Assignment',
      sub: 'Early warning alerts, doctor/nurse/care manager assignment, notifications, and audit trail.',
    },
    profile: {
      title: 'Patient 360° Profile',
      sub: 'Comprehensive view of patient history, risk trends, care plans, and recommendations.',
    },
    ailab: {
      title: 'AI Clinical Lab',
      sub: '',
      beta: true,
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

  if (!activeActor) {
    return <LoginPage onAuthenticated={handleLoginSuccess} />;
  }

  const visibleNavItems = NAV_ITEMS.filter((item) =>
    isTabAllowedForRole(item.id, activeActor.role)
  );
  const effectiveTab = isTabAllowedForRole(activeTab, activeActor.role)
    ? activeTab
    : 'dashboard';
  const ROLE_DASHBOARD_META = {
    ADMIN: {
      title: 'Admin Governance Command Center',
      sub: '',
    },
    DOCTOR: {
      title: 'Physician Clinical Rounds',
      sub: '',
    },
    PATIENT: {
      title: 'Patient Care Portal',
      sub: 'Find an available Doctor, manage your requests, calculate your risk score, and view notifications.',
    },
  };

  const currentMeta =
    effectiveTab === 'dashboard' && ROLE_DASHBOARD_META[activeActor.role]
      ? ROLE_DASHBOARD_META[activeActor.role]
      : VIEW_TITLES[effectiveTab] || VIEW_TITLES.dashboard;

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
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`sidebar-link ${isActive ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id === 'profile') setProfileMode('mapping');
                  setMobileMenuOpen(false);
                }}
              >
                <span className="sidebar-link-left">
                  <Icon size={18} />
                  <span>{item.label}</span>
                </span>
                {item.locked ? (
                  <span className="sidebar-badge" title="Restricted for current role">
                    <Lock size={12} />
                  </span>
                ) : (
                  item.badge !== null &&
                  item.badge !== undefined && (
                    <span className={`sidebar-badge ${item.badgeTone || ''}`}>
                      {item.badge}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-logout-btn"
            onClick={handleLogout}
          >
            <LogOut size={16} />
            <span>Logout</span>
          </button>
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
              {currentMeta.sub && (
                <p className="dash-page-sub">{currentMeta.sub}</p>
              )}
            </div>
          </div>

          <div className="dash-topbar-right">
            <div
              className="rbac-topbar-btn"
              style={{ cursor: 'default' }}
              title="Signed-in account"
            >
              {activeActor.picture ? (
                <img src={activeActor.picture} alt="" className="rbac-avatar-img" />
              ) : (
                <Shield size={15} color="#0f766e" />
              )}
              <span className="rbac-topbar-name">{activeActor.fullName}</span>
              <span className={`rbac-role-badge role-${activeActor.role}`}>
                {activeActor.role}
              </span>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={handleLogout}
              title="Sign out to RBAC Login page"
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>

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
                    const [ov, sel] = await Promise.all([
                      fetchCareTeamOverview().catch(() => null),
                      fetchScopedSelectionRequests().catch(() => null),
                    ]);
                    const careNotifs = Array.isArray(ov?.notifications) ? ov.notifications : [];
                    const selNotifs = Array.isArray(sel?.notifications) ? sel.notifications : [];
                    const seenIds = new Set(careNotifs.map((n) => n.id));
                    const merged = [...careNotifs, ...selNotifs.filter((n) => !seenIds.has(n.id))];
                    setNotifItems(merged);
                    if (activeActor?.role === 'PATIENT') {
                      setNotifAlerts([]);
                      setAlertCounts({
                        activeAlertsCount: 0,
                        unreadNotificationsCount: merged.filter((n) => n.deliveryStatus !== 'READ').length,
                      });
                    } else if (ov) {
                      setNotifAlerts((ov.alerts || []).filter((a) => a.status !== 'RESOLVED'));
                      setAlertCounts({
                        activeAlertsCount: ov.kpis?.activeAlertsCount ?? 0,
                        unreadNotificationsCount: merged.filter((n) => n.deliveryStatus !== 'READ').length,
                      });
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

                    {(activeActor.role === 'ADMIN' || activeActor.role === 'DOCTOR') && (
                      <div className="notif-drawer-foot">
                        <button
                          type="button"
                          className="new-assess-btn"
                          style={{ width: '100%', justifyContent: 'center' }}
                          onClick={() => {
                            setNotifOpen(false);
                            setActiveTab('messages');
                          }}
                        >
                          Send Notification →
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
            {activeResult &&
              (activeActor.role !== 'PATIENT' ||
                (activeActor.patientCode &&
                  (activeResult.patientCode || '').toUpperCase() ===
                    activeActor.patientCode.toUpperCase())) && (
                <div className="active-patient-chip">
                  <span>Active:</span>
                  <strong>{activeResult.patientName}</strong>
                  <span className={`risk-badge ${activeResult.riskLevel}`}>
                    {activeResult.riskScore.toFixed(1)}
                  </span>
                </div>
              )}
            {isTabAllowedForRole('calculator', activeActor.role) && (
              <button
                type="button"
                className="new-assess-btn"
                onClick={() => setActiveTab('calculator')}
              >
                <Sparkles size={15} />
                New Assessment
              </button>
            )}
          </div>
        </header>

        <main className="main-container dash-main">
          {error && (
            <div className="alert-banner">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {effectiveTab === 'dashboard' && (
            <>
              {/* Role-Specific Workspace Banner */}
              <section className={`role-hero-strip role-${activeActor.role}`}>
                <div className={activeActor.role === 'ADMIN' ? 'admin-hero-left' : ''}>
                  {activeActor.role === 'ADMIN' && (
                    <div className="admin-hero-icon">
                      <Shield size={24} />
                    </div>
                  )}
                  <div>
                    <div className="role-hero-top">
                      <span className={`rbac-role-badge role-${activeActor.role}`}>
                        {activeActor.role === 'ADMIN' && <span className="admin-live-dot" />}
                        {activeActor.role} WORKSPACE
                      </span>
                    </div>
                    <h3>
                      Welcome, {activeActor.fullName}
                    </h3>
                    {ROLE_DASHBOARD_META[activeActor.role]?.sub && (
                      <p>{ROLE_DASHBOARD_META[activeActor.role].sub}</p>
                    )}
                  </div>
                </div>

                <div className="role-hero-actions">
                  {activeActor.role === 'ADMIN' && (
                    <>
                      <button type="button" className="admin-hero-btn primary" onClick={() => setActiveTab('users')}>
                        <Users size={15} />
                        Create Admin / Doctor
                      </button>
                      <button type="button" className="admin-hero-btn ghost" onClick={() => setActiveTab('governance')}>
                        <Shield size={15} />
                        Record Governance
                      </button>
                      <button type="button" className="admin-hero-btn ghost" onClick={() => setActiveTab('messages')}>
                        <Bell size={15} />
                        Send Notification
                      </button>
                    </>
                  )}
                  {activeActor.role === 'DOCTOR' && (
                    <>
                      <button type="button" className="preset-btn" onClick={() => setActiveTab('recommendations')}>
                        Review Orders ({pendingReviewsCount}) →
                      </button>
                      <button type="button" className="new-assess-btn" onClick={() => setActiveTab('ailab')}>
                        Open AI Clinical Lab →
                      </button>
                    </>
                  )}
                  {activeActor.role === 'CARE_MANAGER' && (
                    <>
                      <button type="button" className="preset-btn" onClick={() => setActiveTab('profile')}>
                        Patient 360 → Medical History →
                      </button>
                      <button type="button" className="preset-btn" onClick={() => setActiveTab('trend')}>
                        Rising Risk Trends ({risingAlerts.length}) →
                      </button>
                      <button type="button" className="new-assess-btn" onClick={() => setActiveTab('alerts')}>
                        Assign Care Teams →
                      </button>
                    </>
                  )}
                  {activeActor.role === 'NURSE' && (
                    <>
                      <button type="button" className="preset-btn" onClick={() => setActiveTab('profile')}>
                        Assigned Patients 360 →
                      </button>
                      <button type="button" className="preset-btn" onClick={() => setActiveTab('alerts')}>
                        Alert Queue ({alertCounts.activeAlertsCount}) →
                      </button>
                      <button type="button" className="new-assess-btn" onClick={() => setActiveTab('calculator')}>
                        New Bedside Intake →
                      </button>
                    </>
                  )}
                  {activeActor.role === 'PATIENT' && (
                    <>
                      <button type="button" className="preset-btn" onClick={() => setActiveTab('myhealth')}>
                        My Medical History →
                      </button>
                      <button type="button" className="preset-btn" onClick={() => setActiveTab('conversation')}>
                        AI Record Assistant →
                      </button>
                      <button type="button" className="new-assess-btn" onClick={() => setActiveTab('teamselect')}>
                        Find Doctor →
                      </button>
                    </>
                  )}
                </div>
              </section>

              {/* PATIENT DEDICATED PORTAL DASHBOARD */}
              {activeActor.role === 'PATIENT' && (
                <PatientSelectionPortal
                  activeActor={activeActor}
                  mode="dashboard"
                  onNavigateTab={setActiveTab}
                  onRequestsChanged={() => loadDashboard(searchQuery)}
                />
              )}

              {/* ADMIN & DOCTOR KPIs */}
              {(activeActor.role === 'ADMIN' || activeActor.role === 'DOCTOR') && (
                <section className="kpi-grid">
                  <div className="kpi-card">
                    <div>
                      <div className="kpi-label">
                        {activeActor.role === 'DOCTOR' ? 'Patients Tracked' : 'Total Assessments'}
                      </div>
                      <div className="kpi-value">
                        {activeActor.role === 'DOCTOR' ? uniquePatients.length : stats.totalAssessments}
                      </div>
                      <div className="kpi-sub">
                        {activeActor.role === 'DOCTOR'
                          ? `${stats.totalAssessments} total encounters`
                          : 'Stored in MySQL'}
                      </div>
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
                      <div className="kpi-label">
                        {activeActor.role === 'DOCTOR' ? 'Pending Approvals' : 'Staff Accounts (RBAC)'}
                      </div>
                      <div className="kpi-value">
                        {activeActor.role === 'DOCTOR'
                          ? pendingReviewsCount
                          : rbacInfo?.users?.length || 7}
                      </div>
                      <div className="kpi-sub">
                        {activeActor.role === 'DOCTOR'
                          ? 'Active patient orders'
                          : `${stats.modelInfo?.n_estimators || 110} LightGBM Trees`}
                      </div>
                    </div>
                    <div className="kpi-icon">
                      <BrainCircuit size={20} />
                    </div>
                  </div>
                </section>
              )}

              {/* CARE MANAGER DEDICATED DASHBOARD */}
              {activeActor.role === 'CARE_MANAGER' && (
                <>
                  <section className="kpi-grid">
                    <div className="kpi-card">
                      <div>
                        <div className="kpi-label">Assigned Patients</div>
                        <div className="kpi-value">
                          {careOverviewData?.kpis?.assignedPatientsCount ?? 0}
                        </div>
                        <div className="kpi-sub">Care team linked</div>
                      </div>
                      <div className="kpi-icon">
                        <Users size={20} />
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div>
                        <div className="kpi-label">Active Care Plans</div>
                        <div className="kpi-value">
                          {careOverviewData?.kpis?.activeCarePlansCount ?? 0}
                        </div>
                        <div className="kpi-sub">Open coordination notes</div>
                      </div>
                      <div className="kpi-icon">
                        <ClipboardList size={20} />
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div>
                        <div className="kpi-label">Follow-ups Due</div>
                        <div className="kpi-value">
                          {careOverviewData?.kpis?.followUpsDueCount ?? 0}
                        </div>
                        <div className="kpi-sub">Scheduled outreach</div>
                      </div>
                      <div className="kpi-icon">
                        <Clock size={20} />
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div>
                        <div className="kpi-label">Active Alerts</div>
                        <div className="kpi-value">{alertCounts.activeAlertsCount}</div>
                        <div className="kpi-sub">Need team coordination</div>
                      </div>
                      <div className="kpi-icon">
                        <Bell size={20} />
                      </div>
                    </div>
                  </section>

                  <IncomingRequestsPanel
                    activeActor={activeActor}
                    onOpenPatientProfile={(code) => {
                      handleSelectPatientCode(code);
                      setActiveTab('profile');
                    }}
                    onChanged={() => loadDashboard(searchQuery)}
                  />

                  <section className="card">
                    <div className="card-header">
                      <h3 className="card-title">
                        <Users size={18} color="#0f766e" />
                        Care Coordination Outreach Queue
                      </h3>
                      <button
                        type="button"
                        className="new-assess-btn"
                        onClick={() => setActiveTab('alerts')}
                      >
                        Open Team Assignment →
                      </button>
                    </div>
                    {(careOverviewData?.alerts || []).filter((a) => a.status !== 'RESOLVED').length === 0 ? (
                      <div className="trend-empty-inline">
                        All active patients are assigned and up to date.
                      </div>
                    ) : (
                      <div className="role-queue-grid">
                        {(careOverviewData?.alerts || [])
                          .filter((a) => a.status !== 'RESOLVED')
                          .slice(0, 6)
                          .map((al) => (
                            <div key={al.id} className="role-queue-card">
                              <div className="role-queue-top">
                                <strong>
                                  {al.patientName} ({al.patientCode})
                                </strong>
                                <span className={`risk-badge ${al.severity === 'HIGH' ? 'HIGH' : 'MODERATE'}`}>
                                  {al.severity}
                                </span>
                              </div>
                              <p>{al.reason}</p>
                              <div className="role-queue-actions">
                                <button
                                  type="button"
                                  className="preset-btn"
                                  onClick={() => {
                                    handleSelectPatientCode(al.patientCode);
                                    setActiveTab('profile');
                                  }}
                                >
                                  Open 360° Care Plan
                                </button>
                                <button
                                  type="button"
                                  className="preset-btn"
                                  onClick={() => setActiveTab('alerts')}
                                >
                                  Assign Team →
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </section>
                </>
              )}

              {/* NURSE DEDICATED TRIAGE DASHBOARD */}
              {activeActor.role === 'NURSE' && (
                <>
                  <IncomingRequestsPanel
                    activeActor={activeActor}
                    onOpenPatientProfile={(code) => {
                      handleSelectPatientCode(code);
                      setActiveTab('profile');
                    }}
                    onChanged={() => loadDashboard(searchQuery)}
                  />

                  <section className="kpi-grid">
                    <div className="kpi-card">
                      <div>
                        <div className="kpi-label">Alerts to Acknowledge</div>
                        <div className="kpi-value">
                          {(careOverviewData?.alerts || []).filter((a) => a.status === 'NEW' || a.status === 'ASSIGNED').length}
                        </div>
                        <div className="kpi-sub">Awaiting nurse triage</div>
                      </div>
                      <div className="kpi-icon" style={{ color: '#d97706', background: '#fef3c7' }}>
                        <Bell size={20} />
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div>
                        <div className="kpi-label">High-Risk Triage</div>
                        <div className="kpi-value">{stats.highRiskCount}</div>
                        <div className="kpi-sub">Immediate monitoring</div>
                      </div>
                      <div className="kpi-icon" style={{ color: '#dc2626', background: '#fee2e2' }}>
                        <ShieldAlert size={20} />
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div>
                        <div className="kpi-label">Bedside Intakes</div>
                        <div className="kpi-value">{stats.totalAssessments}</div>
                        <div className="kpi-sub">Recorded assessments</div>
                      </div>
                      <div className="kpi-icon">
                        <ClipboardList size={20} />
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div>
                        <div className="kpi-label">Shift Notifications</div>
                        <div className="kpi-value">{alertCounts.unreadNotificationsCount}</div>
                        <div className="kpi-sub">Unread shift alerts</div>
                      </div>
                      <div className="kpi-icon">
                        <HeartPulse size={20} />
                      </div>
                    </div>
                  </section>

                  <section className="card">
                    <div className="card-header">
                      <h3 className="card-title">
                        <HeartPulse size={18} color="#d97706" />
                        Live Bedside Alert Triage Feed
                      </h3>
                      <button
                        type="button"
                        className="new-assess-btn"
                        onClick={() => setActiveTab('calculator')}
                      >
                        Start Patient Intake →
                      </button>
                    </div>
                    {(careOverviewData?.alerts || []).filter((a) => a.status !== 'RESOLVED').length === 0 ? (
                      <div className="trend-empty-inline">
                        No active alerts awaiting nurse acknowledgement.
                      </div>
                    ) : (
                      <div className="role-queue-grid">
                        {(careOverviewData?.alerts || [])
                          .filter((a) => a.status !== 'RESOLVED')
                          .slice(0, 6)
                          .map((al) => (
                            <div key={al.id} className="role-queue-card">
                              <div className="role-queue-top">
                                <strong>
                                  {al.patientName} ({al.patientCode})
                                </strong>
                                <span className={`risk-badge ${al.status === 'ACKNOWLEDGED' ? 'LOW' : 'HIGH'}`}>
                                  {al.status}
                                </span>
                              </div>
                              <p>{al.reason}</p>
                              <div className="role-queue-actions">
                                {(al.status === 'NEW' || al.status === 'ASSIGNED') && (
                                  <button
                                    type="button"
                                    className="preset-btn"
                                    onClick={() => handleQuickAckAlert(al.id)}
                                  >
                                    <CheckCircle2 size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }} />
                                    Acknowledge
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="preset-btn"
                                  onClick={() => {
                                    handleSelectPatientCode(al.patientCode);
                                    setActiveTab('profile');
                                  }}
                                >
                                  Add Care Note →
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </section>

                  <VisualizationsPanel assessment={activeResult} />
                </>
              )}

              {/* AI Shift Briefing + Visualizations for ADMIN & DOCTOR */}
              {(activeActor.role === 'ADMIN' || activeActor.role === 'DOCTOR') && (
                <>
                  {activeActor.role === 'DOCTOR' && (
                    <>
                      <IncomingRequestsPanel
                        activeActor={activeActor}
                        onOpenPatientProfile={(code) => {
                          handleSelectPatientCode(code);
                          setActiveTab('profile');
                        }}
                        onChanged={() => loadDashboard(searchQuery)}
                      />

                      <DoctorPriorityQueue
                        activeActor={activeActor}
                        refreshTrigger={stats.totalAssessments + alertCounts.activeAlertsCount}
                        onOpenProfile={(code) => {
                          handleSelectPatientCode(code);
                          setActiveTab('profile');
                        }}
                        onOpenRecommendations={(code) => {
                          handleSelectPatientCode(code);
                          setActiveTab('recommendations');
                        }}
                        onOpenAiLab={(code) => {
                          handleSelectPatientCode(code);
                          setActiveTab('ailab');
                        }}
                      />
                    </>
                  )}
                  <section className="card ai-briefing-card">
                    <div className="card-header" style={{ marginBottom: briefing ? '0.75rem' : 0 }}>
                      <div>
                        <h3 className="card-title">
                          <Sparkles size={18} color="#0f766e" />
                          AI Clinical Shift Briefing (Cohort Radar)
                        </h3>
                      </div>
                      <button
                        type="button"
                        className="new-assess-btn"
                        disabled={briefingLoading || stats.totalAssessments === 0}
                        onClick={handleGenerateCohortBriefing}
                      >
                        <Sparkles size={14} />
                        {briefingLoading
                          ? 'Analyzing Cohort...'
                          : briefing
                          ? 'Refresh AI Briefing'
                          : 'Generate AI Shift Briefing'}
                      </button>
                    </div>

                    {briefingError && (
                      <div className="alert-banner" style={{ marginTop: '0.65rem' }}>
                        <span>{briefingError}</span>
                      </div>
                    )}

                    {briefing && (
                      <div className="ai-briefing-body">
                        <div className="ai-briefing-head">
                          <strong>{briefing.headline}</strong>
                          <span className="field-tag">{briefing.engine_source}</span>
                        </div>
                        <p className="ai-briefing-narrative">{briefing.briefing_summary}</p>

                        <div className="ai-briefing-cols">
                          <div>
                            <div className="section-heading" style={{ marginTop: 0 }}>
                              Priority Outreach Queue
                            </div>
                            <div className="ai-briefing-queue">
                              {(briefing.priority_queue || []).map((item, idx) => (
                                <button
                                  key={`${item.patientCode}-${idx}`}
                                  type="button"
                                  className="ai-briefing-qitem"
                                  onClick={() => {
                                    if (item.patientCode) {
                                      handleSelectPatientCode(item.patientCode);
                                      setActiveTab('profile');
                                    }
                                  }}
                                >
                                  <div className="ai-briefing-qtop">
                                    <strong>{item.patientName}</strong>
                                    <span className={`risk-badge ${item.urgency === 'HIGH' ? 'HIGH' : 'MODERATE'}`}>
                                      {item.urgency}
                                    </span>
                                  </div>
                                  <span>{item.action}</span>
                                </button>
                              ))}
                            </div>
                          </div>

                          <div>
                            <div className="section-heading" style={{ marginTop: 0 }}>
                              Cross-Cohort Clinical Patterns
                            </div>
                            <ul className="ai-briefing-patterns">
                              {(briefing.cohort_patterns || []).map((pat, idx) => (
                                <li key={idx}>{pat}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    )}
                  </section>

                  <VisualizationsPanel assessment={activeResult} />
                </>
              )}
            </>
          )}

          {effectiveTab === 'teamselect' && (
            <PatientSelectionPortal
              activeActor={activeActor}
              mode="full"
              onNavigateTab={setActiveTab}
              onRequestsChanged={() => loadDashboard(searchQuery)}
            />
          )}

          {effectiveTab === 'insurance' && (
            <InsurancePolicyForm
              activeActor={activeActor}
              onBackToDashboard={() => setActiveTab('dashboard')}
            />
          )}

          {effectiveTab === 'calculator' && (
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

            <div className="ai-extract-box">
              <div className="ai-extract-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <FileText size={16} color="#0f766e" />
                  <strong>AI Clinical Note &amp; Discharge Extractor (NVIDIA NIM)</strong>
                </div>
                <div className="preset-row">
                  {activeActor.role !== 'DOCTOR' &&
                    NOTE_SAMPLES.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        className="preset-btn"
                        onClick={() => {
                          setNoteText(s.text);
                          setExtractError('');
                        }}
                      >
                        {s.label}
                      </button>
                    ))}
                  <label className="preset-btn" style={{ cursor: 'pointer' }}>
                    <Upload size={12} style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }} />
                    Upload .txt
                    <input
                      type="file"
                      accept=".txt,.md,.csv,.log"
                      style={{ display: 'none' }}
                      onChange={handleNoteFileUpload}
                    />
                  </label>
                </div>
              </div>

              <textarea
                className="ai-extract-textarea"
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Paste any unstructured doctor note, hospital discharge summary, or referral text — NVIDIA AI will extract clinical entities, red flags, and auto-fill the risk model below..."
              />

              <div className="ai-extract-actions">
                <button
                  type="button"
                  className="preset-btn"
                  disabled={extractingNote || submitting}
                  onClick={() => handleExtractNote(false)}
                >
                  <Sparkles size={13} style={{ verticalAlign: 'text-bottom', marginRight: '0.25rem' }} />
                  {extractingNote ? 'Extracting with AI...' : 'Extract & Auto-Fill Form'}
                </button>
                <button
                  type="button"
                  className="new-assess-btn"
                  disabled={extractingNote || submitting}
                  onClick={() => handleExtractNote(true)}
                >
                  <Sparkles size={13} />
                  {extractingNote ? 'Extracting & Scoring...' : 'Extract & Score Immediately'}
                </button>
              </div>

              {extractError && (
                <div className="alert-banner" style={{ marginTop: '0.6rem' }}>
                  <span>{extractError}</span>
                </div>
              )}

              {extractedMeta && (
                <div className="ai-extract-result">
                  <div className="ai-extract-summary-row">
                    <span className="field-tag">{extractedMeta.engine_source}</span>
                    <span>{extractedMeta.clinical_summary}</span>
                  </div>

                  {(extractedMeta.conditions_detected?.length > 0 ||
                    extractedMeta.medications_detected?.length > 0 ||
                    extractedMeta.red_flags?.length > 0) && (
                    <div className="ai-extract-chips">
                      {(extractedMeta.conditions_detected || []).map((c, i) => (
                        <span key={`c-${i}`} className="ai-entity-chip cond">
                          Dx: {c}
                        </span>
                      ))}
                      {(extractedMeta.medications_detected || []).map((m, i) => (
                        <span key={`m-${i}`} className="ai-entity-chip med">
                          Rx: {m}
                        </span>
                      ))}
                      {(extractedMeta.red_flags || []).map((rf, i) => (
                        <span key={`rf-${i}`} className="ai-entity-chip flag">
                          ⚠ {rf}
                        </span>
                      ))}
                    </div>
                  )}

                  {extractedMeta.evidence && Object.keys(extractedMeta.evidence).length > 0 && (
                    <div className="ai-extract-evidence">
                      {Object.entries(extractedMeta.evidence)
                        .slice(0, 5)
                        .map(([k, quote]) => (
                          <span key={k}>
                            <strong>{k}:</strong> “{quote}”
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleSubmit}>
              <div className="form-grid">
                <div className="field">
                  <label>
                    Patient Name{' '}
                    <span className="field-tag">
                      {activeActor.role === 'PATIENT' ? 'LOCKED TO YOU' : 'REQUIRED'}
                    </span>
                  </label>
                  <input
                    name="patientName"
                    value={activeActor.role === 'PATIENT' ? (activeActor.fullName || form.patientName) : form.patientName}
                    onChange={handleChange}
                    readOnly={activeActor.role === 'PATIENT'}
                    style={activeActor.role === 'PATIENT' ? { background: '#f1f5f9', cursor: 'not-allowed', color: '#334155', fontWeight: 600 } : undefined}
                    placeholder="e.g. Priya Menon"
                    required
                  />
                </div>

                <div className="field">
                  <label>
                    Patient ID{' '}
                    <span className="field-tag">
                      {activeActor.role === 'PATIENT' ? 'LOCKED TO YOU' : 'OPTIONAL'}
                    </span>
                  </label>
                  <input
                    name="patientCode"
                    value={activeActor.role === 'PATIENT' ? (activeActor.patientCode || form.patientCode) : form.patientCode}
                    onChange={handleChange}
                    readOnly={activeActor.role === 'PATIENT'}
                    style={activeActor.role === 'PATIENT' ? { background: '#f1f5f9', cursor: 'not-allowed', color: '#334155', fontWeight: 600 } : undefined}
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
                <div className={`score-hero level-${(activeResult.riskLevel || 'LOW').toLowerCase()}`}>
                  <RiskGauge
                    score={activeResult.riskScore}
                    riskLevel={activeResult.riskLevel}
                  />
                  <div className="score-meta">
                    <div className="score-meta-top">
                      <span className={`risk-badge ${activeResult.riskLevel}`}>
                        <span className="risk-badge-dot" />
                        {activeResult.riskLevel} RISK
                      </span>
                      <span className="score-code-chip">{activeResult.patientCode}</span>
                    </div>
                    <h3 className="meta-patient">{activeResult.patientName}</h3>

                    <div className="score-stat-pills">
                      <div className="score-stat-pill">
                        <span className="score-stat-label">Model Probability</span>
                        <strong className="score-stat-val">
                          {(activeResult.riskProbability * 100).toFixed(2)}%
                        </strong>
                      </div>
                      <div className="score-stat-pill">
                        <span className="score-stat-label">Predicted Class</span>
                        <strong className="score-stat-val">
                          {activeResult.predictedClass === 1
                            ? 'Elevated (1)'
                            : 'Baseline (0)'}
                        </strong>
                      </div>
                    </div>

                    <div className="score-profile-chips">
                      <span>Age {activeResult.age}</span>
                      <span>Gender {activeResult.gender}</span>
                      <span>{activeResult.conditionCount} conditions</span>
                      <span>{activeResult.medicationCount} meds</span>
                    </div>

                    {activeActor.role !== 'DOCTOR' && (
                      <div className="meta-sub" style={{ marginTop: '0.45rem', fontSize: '0.74rem' }}>
                        Model: <strong>{activeResult.modelName || 'LightGBM v3.0-monotonic'}</strong> •{' '}
                        Basis: LACE Utilization &amp; Polypharmacy Counts
                      </div>
                    )}
                  </div>
                </div>

                <div className="section-heading-row">
                  <div className="section-heading" style={{ margin: 0 }}>
                    Per-Patient Feature Contributions (LightGBM TreeSHAP)
                  </div>
                  <div className="shap-legend">
                    <span><i className="shap-dot up" /> Raises risk</span>
                    <span><i className="shap-dot down" /> Lowers risk</span>
                    <span><i className="shap-dot neutral" /> Neutral</span>
                  </div>
                </div>
                <div className="drivers-panel">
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
                              style={{
                                width:
                                  Math.abs(driver.contribution) < 0.001
                                    ? '3%'
                                    : `${Math.max(4, widthPct)}%`,
                              }}
                            />
                          </div>
                          <span className={`driver-val ${barClass}`}>
                            {sign}
                            {driver.contribution.toFixed(3)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="section-heading">Clinical Recommendations</div>
                <div className="recs-cards">
                  {(activeResult.recommendations || []).map((rec, idx) => {
                    const text = String(rec || '');
                    const colonIdx = text.indexOf(':');
                    const hasTitle = colonIdx > 0 && colonIdx < 48;
                    const recTitle = hasTitle ? text.slice(0, colonIdx).trim() : `Action ${idx + 1}`;
                    const recBody = hasTitle ? text.slice(colonIdx + 1).trim() : text;
                    return (
                      <div key={idx} className="rec-action-card">
                        <span className="rec-action-num">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="rec-action-content">
                          <div className="rec-action-title">{recTitle}</div>
                          <p className="rec-action-body">{recBody}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="score-card-actions">
                  <button
                    type="button"
                    className="score-cta-primary"
                    onClick={() => setActiveTab('recommendations')}
                  >
                    <Sparkles size={15} />
                    Open Recommendation Engine
                  </button>
                  <button
                    type="button"
                    className="score-cta-secondary"
                    onClick={() => setActiveTab('whatif')}
                  >
                    <FlaskConical size={15} />
                    Simulate What-if Scenario
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
        )}

        {effectiveTab === 'visualizations' && (
          <VisualizationsPanel assessment={activeResult} />
        )}

        {effectiveTab === 'trend' && (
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

        {effectiveTab === 'whatif' && (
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

        {effectiveTab === 'recommendations' && (
        <RecommendationsPanel
          assessments={allAssessments}
          selectedAssessment={activeResult}
          perms={perms}
          activeActor={activeActor}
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

        {effectiveTab === 'alerts' && (
        <AlertsCareTeamsPanel
          activeActor={activeActor}
          onSwitchActor={handleLogout}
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

        {effectiveTab === 'myhealth' && activeActor.role === 'PATIENT' && (
        <LongitudinalMedicalHistory
          patientCode={activeActor.patientCode || 'RL-1042'}
          activeActor={activeActor}
        />
        )}

        {effectiveTab === 'users' && activeActor.role === 'ADMIN' && (
        <AdminUserManagement activeActor={activeActor} />
        )}

        {effectiveTab === 'messages' && (activeActor.role === 'ADMIN' || activeActor.role === 'DOCTOR') && (
        <SendNotificationPage
          activeActor={activeActor}
          onSent={() => loadDashboard(searchQuery)}
        />
        )}

        {effectiveTab === 'governance' && activeActor.role === 'ADMIN' && (
        <MedicalRecordGovernance activeActor={activeActor} />
        )}

        {effectiveTab === 'profile' &&
          (profileMode === 'full' ? (
            <PatientProfile360
              patients={uniquePatients}
              patientCode={selectedPatientCode || uniquePatients[0]?.patientCode || ''}
              perms={perms}
              activeActor={activeActor}
              onSelectPatientCode={(code) => handleSelectPatientCode(code)}
              onBackToPatients={() => setProfileMode('mapping')}
              onNewAssessmentForPatient={(prof) => {
                setForm((prev) => ({
                  ...prev,
                  patientName: prof.patientName,
                  patientCode: prof.patientCode,
                  age: prof.age,
                  gender: prof.gender,
                }));
                setActiveTab(isTabAllowedForRole('calculator', activeActor.role) ? 'calculator' : 'whatif');
              }}
              onInspectAssessment={(item) => {
                setActiveResult(item);
                if (isTabAllowedForRole('calculator', activeActor.role)) {
                  setActiveTab('calculator');
                }
              }}
              onOpenRecommendations={(item) => {
                setActiveResult(item);
                if (isTabAllowedForRole('recommendations', activeActor.role)) {
                  setActiveTab('recommendations');
                }
              }}
            />
          ) : (
            <PatientDoctorMappingView
              assessments={allAssessments}
              onOpenFullProfile={(code) => {
                handleSelectPatientCode(code);
                setProfileMode('full');
              }}
            />
          ))}

        {effectiveTab === 'ailab' && (
        <AiClinicalLab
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

        {effectiveTab === 'conversation' && (
        <RecordConversationPanel
          activeActor={activeActor}
          activePatient={activeResult}
          patients={uniquePatients}
          perms={perms}
          onOpenPatientProfile={(code) => {
            handleSelectPatientCode(code);
            setActiveTab('profile');
          }}
        />
        )}

        {effectiveTab === 'monitoring' &&
          (perms.MODEL_MONITORING_VIEW ? (
            <ModelMonitoringDashboard onRescored={() => loadDashboard(searchQuery)} />
          ) : (
            <section className="card rbac-restricted-card">
              <div className="rbac-restricted-icon">
                <Lock size={28} color="#92400e" />
              </div>
              <h3>Access Restricted by Role-Based Access Control</h3>
              <p>
                Signed in as <strong>{activeActor.fullName}</strong> (
                <span className={`rbac-role-badge role-${activeActor.role}`}>
                  {activeActor.role}
                </span>
                ). Viewing <strong>Model Performance &amp; Fairness</strong> requires{' '}
                <strong>ADMIN</strong> or <strong>DOCTOR</strong> permission (
                <code>MODEL_MONITORING_VIEW</code>).
              </p>
              <button
                type="button"
                className="new-assess-btn"
                onClick={handleLogout}
              >
                <LogOut size={15} />
                Sign In with Authorized Account
              </button>
            </section>
          ))}

        {(effectiveTab === 'history' || (effectiveTab === 'dashboard' && activeActor.role === 'ADMIN')) && (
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
                          disabled={!perms.ASSESSMENT_DELETE}
                          title={
                            perms.ASSESSMENT_DELETE
                              ? 'Delete assessment'
                              : 'Restricted: requires ADMIN role (ASSESSMENT_DELETE)'
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            if (perms.ASSESSMENT_DELETE) {
                              handleDelete(e, row.id);
                            }
                          }}
                        >
                          {perms.ASSESSMENT_DELETE ? <Trash2 size={15} /> : <Lock size={14} />}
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

      <PlatformHelpChatbot activeActor={activeActor} onNavigateTab={setActiveTab} />
    </div>
  );
}

