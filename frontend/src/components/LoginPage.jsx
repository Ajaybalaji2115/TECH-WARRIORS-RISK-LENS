import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Ambulance,
  ArrowLeft,
  ArrowRight,
  BedDouble,
  BrainCircuit,
  ClipboardList,
  Droplet,
  Eye,
  EyeOff,
  FlaskConical,
  HeartPulse,
  Lock,
  LogIn,
  Mail,
  Microscope,
  Phone,
  Pill,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Syringe,
  User,
  UserPlus,
} from 'lucide-react';
import {
  loginWithCredentials,
  loginWithGoogleToken,
  registerPatientAccount,
} from '../api/risklensApi';

const GOOGLE_CLIENT_ID =
  '596400670062-ge2o9okc7afst4r103nsss0lkvfiglgn.apps.googleusercontent.com';

const PORTALS = [
  {
    role: 'ADMIN',
    title: 'Admin',
    heading: 'Admin Login',
    subtitle: 'Hospital Governance',
    logo: '/role-admin.jpg',
    emailPlaceholder: 'admin@risklens.health',
  },
  {
    role: 'DOCTOR',
    title: 'Doctor',
    heading: 'Doctor Login',
    subtitle: 'Clinical Workspace',
    logo: '/role-doctor.jpg',
    emailPlaceholder: 'doctor@risklens.health',
  },
  {
    role: 'PATIENT',
    title: 'Patient',
    heading: 'Patient Login',
    subtitle: 'Personal Care Portal',
    logo: '/role-patient.jpg',
    emailPlaceholder: 'patient@example.com',
  },
];

const ORBIT_ICONS = [
  { icon: HeartPulse, label: 'LightGBM Risk Engine', color: '#e11d48', bg: '#ffe4e6' },
  { icon: Stethoscope, label: 'Clinical Triage', color: '#0284c7', bg: '#e0f2fe' },
  { icon: Syringe, label: 'Care Interventions', color: '#0d9488', bg: '#ccfbf1' },
  { icon: BrainCircuit, label: 'NVIDIA NIM AI', color: '#4f46e5', bg: '#e0e7ff' },
  { icon: FlaskConical, label: 'What-If Simulator', color: '#7c3aed', bg: '#ede9fe' },
  { icon: Pill, label: 'Polypharmacy Audit', color: '#059669', bg: '#d1fae5' },
  { icon: ClipboardList, label: 'Patient 360° Plans', color: '#0369a1', bg: '#e0f2fe' },
  { icon: Microscope, label: '90-Day Forecast', color: '#0f766e', bg: '#ccfbf1' },
  { icon: Ambulance, label: 'Early Warning Alerts', color: '#dc2626', bg: '#fee2e2' },
  { icon: BedDouble, label: 'Inpatient Tracking', color: '#2563eb', bg: '#dbeafe' },
  { icon: Droplet, label: 'SHAP Attribution', color: '#0891b2', bg: '#cffafe' },
  { icon: ShieldCheck, label: 'RBAC Governance', color: '#0f766e', bg: '#f0fdfa' },
];

export default function LoginPage({ onAuthenticated }) {
  const [selectedRole, setSelectedRole] = useState(null); // null | 'ADMIN' | 'DOCTOR' | 'PATIENT'
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passInput, setPassInput] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [authError, setAuthError] = useState('');
  const [busy, setBusy] = useState(false);
  const [gsiReady, setGsiReady] = useState(false);
  const [hoveredOrbit, setHoveredOrbit] = useState(null);

  const googleBtnRef = useRef(null);
  const activePortal = PORTALS.find((p) => p.role === selectedRole) || null;

  function finishAuth(authRes, fallbackEmail = '') {
    onAuthenticated({
      id: authRes.user?.id ?? 0,
      fullName: authRes.user?.fullName || 'RiskLens User',
      email: authRes.user?.email || fallbackEmail,
      role: authRes.role,
      specialty: authRes.user?.specialty || '',
      patientCode: authRes.user?.patientCode || '',
      authProvider: authRes.authProvider || 'LOCAL',
      picture: authRes.picture || null,
      token: authRes.token || '',
      rbac: authRes.rbac || null,
    });
  }

  function openPortal(role) {
    setSelectedRole(role);
    setMode('login');
    setAuthError('');
    setEmailInput('');
    setPassInput('');
    setShowPass(false);
  }

  function backToPortals() {
    setSelectedRole(null);
    setMode('login');
    setAuthError('');
    setGsiReady(false);
  }

  useEffect(() => {
    if (selectedRole !== 'PATIENT') return undefined;
    let cancelled = false;
    let timer = null;

    function initGoogle() {
      if (cancelled) return;
      const gsi = window.google?.accounts?.id;
      if (!gsi || !googleBtnRef.current) {
        timer = setTimeout(initGoogle, 250);
        return;
      }
      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response) => {
          if (!response?.credential) {
            setAuthError('Google sign-in did not return an ID token.');
            return;
          }
          setBusy(true);
          setAuthError('');
          try {
            const authRes = await loginWithGoogleToken(response.credential);
            if (authRes.role !== 'PATIENT') {
              setAuthError(
                `This Google account is registered as ${authRes.role}. Please use the ${authRes.role} portal.`
              );
              return;
            }
            finishAuth(authRes);
          } catch (err) {
            setAuthError(err.message || 'Google Sign-In verification failed.');
          } finally {
            setBusy(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      gsi.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        width: 300,
      });
      setGsiReady(true);
    }

    initGoogle();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [selectedRole, onAuthenticated]);

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setAuthError('');
    try {
      if (selectedRole === 'PATIENT' && mode === 'register') {
        const authRes = await registerPatientAccount({
          fullName: fullName.trim(),
          email: emailInput.trim(),
          password: passInput,
          phoneNumber: phoneNumber.trim(),
        });
        finishAuth(authRes, emailInput.trim());
      } else {
        const authRes = await loginWithCredentials(emailInput.trim(), passInput);
        if (selectedRole && authRes.role !== selectedRole) {
          setAuthError(
            `This account belongs to ${authRes.role}, not ${selectedRole}. Please sign in from the ${authRes.role} portal.`
          );
          return;
        }
        finishAuth(authRes, emailInput.trim());
      }
    } catch (err) {
      setAuthError(
        err.message ||
          (mode === 'register'
            ? 'Unable to create patient account.'
            : 'Invalid email or password.')
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hl-login-stage">
      {/* Split 50/50 Backdrop */}
      <div className="hl-backdrop-left" />
      <div className="hl-backdrop-right" />

      {/* Animated Floating Ambient Particles */}
      <div className="hl-ambient-orb orb-1" />
      <div className="hl-ambient-orb orb-2" />

      {/* Top Split Hero Title */}
      <header className="hl-hero-wordmark" aria-hidden="true">
        <div className="hl-wordmark-main">
          <span className="hl-word-left">RISK</span>
          <span className="hl-word-right">LENS</span>
        </div>
        <div className="hl-wordmark-sub">LOGIN</div>
      </header>

      {/* Elevated Split Card */}
      <main className="hl-split-card">
        {/* LEFT PANEL: Portal Selector OR Dedicated Role Login */}
        <section className="hl-card-left">
          <div className="hl-left-inner">
            {!activePortal ? (
              <>
                <div className="hl-brand-badge">
                  <HeartPulse size={18} />
                </div>

                <div className="hl-form-header">
                  <h1>RISKLENS</h1>
                  <p>Select your portal to continue</p>
                </div>

                <div className="hl-portal-grid" role="group" aria-label="Choose Login Portal">
                  {PORTALS.map((portal) => (
                    <button
                      key={portal.role}
                      type="button"
                      className={`hl-portal-card role-${portal.role.toLowerCase()}`}
                      onClick={() => openPortal(portal.role)}
                    >
                      <div className="hl-portal-logo-wrap">
                        <img
                          src={portal.logo}
                          alt={`${portal.title} logo`}
                          className="hl-portal-logo-img"
                        />
                      </div>
                      <div className="hl-portal-text">
                        <strong>{portal.title}</strong>
                        <span>{portal.subtitle}</span>
                      </div>
                      <ArrowRight size={17} className="hl-portal-arrow" />
                    </button>
                  ))}
                </div>

                <div className="hl-dev-credit">
                  Powered by <strong>RiskLens</strong>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="hl-back-portal-btn"
                  onClick={backToPortals}
                >
                  <ArrowLeft size={14} />
                  <span>All Portals</span>
                </button>

                <div className="hl-selected-portal-head">
                  <div className={`hl-portal-logo-wrap lg role-${activePortal.role.toLowerCase()}`}>
                    <img
                      src={activePortal.logo}
                      alt={`${activePortal.title} logo`}
                      className="hl-portal-logo-img"
                    />
                  </div>
                  <div className="hl-form-header" style={{ marginBottom: 0 }}>
                    <h1>{activePortal.heading}</h1>
                    <p>{activePortal.subtitle}</p>
                  </div>
                </div>

                {authError && (
                  <div className="hl-error-pill">
                    <AlertCircle size={15} />
                    <span>{authError}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="hl-form">
                  {selectedRole === 'PATIENT' && mode === 'register' && (
                    <>
                      <div className="hl-float-field with-icon">
                        <label htmlFor="hl-full-name">Full Name</label>
                        <User size={15} className="hl-field-prefix" />
                        <input
                          id="hl-full-name"
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Your full name"
                          required
                        />
                      </div>
                      <div className="hl-float-field with-icon">
                        <label htmlFor="hl-phone">Phone (Optional)</label>
                        <Phone size={15} className="hl-field-prefix" />
                        <input
                          id="hl-phone"
                          type="tel"
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          placeholder="+91 98765 43210"
                        />
                      </div>
                    </>
                  )}

                  <div className="hl-float-field with-icon">
                    <label htmlFor="hl-staff-email">Email Address</label>
                    <Mail size={15} className="hl-field-prefix" />
                    <input
                      id="hl-staff-email"
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder={activePortal.emailPlaceholder}
                      autoComplete="email"
                      required
                    />
                  </div>

                  <div className="hl-float-field with-icon">
                    <label htmlFor="hl-staff-pass">Password</label>
                    <Lock size={15} className="hl-field-prefix" />
                    <input
                      id="hl-staff-pass"
                      type={showPass ? 'text' : 'password'}
                      value={passInput}
                      onChange={(e) => setPassInput(e.target.value)}
                      placeholder={
                        selectedRole === 'PATIENT' && mode === 'register'
                          ? 'At least 6 characters'
                          : 'Enter your password'
                      }
                      autoComplete={
                        selectedRole === 'PATIENT' && mode === 'register'
                          ? 'new-password'
                          : 'current-password'
                      }
                      minLength={
                        selectedRole === 'PATIENT' && mode === 'register' ? 6 : undefined
                      }
                      required
                    />
                    <button
                      type="button"
                      className="hl-eye-btn"
                      onClick={() => setShowPass((v) => !v)}
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                    >
                      {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>

                  <button
                    type="submit"
                    className={`hl-submit-btn shimmer portal-${activePortal.role.toLowerCase()}`}
                    disabled={busy}
                  >
                    <span>
                      {busy
                        ? mode === 'register'
                          ? 'Creating Account...'
                          : 'Signing in...'
                        : selectedRole === 'PATIENT' && mode === 'register'
                        ? 'Create Patient Account'
                        : `Sign In as ${activePortal.title}`}
                    </span>
                    <ArrowRight size={16} />
                  </button>
                </form>

                {selectedRole === 'PATIENT' && (
                  <>
                    <div className="hl-google-divider">
                      <span>or continue with Google</span>
                    </div>

                    <div className="hl-google-btn-holder">
                      <div ref={googleBtnRef} />
                      {!gsiReady && (
                        <button
                          type="button"
                          className="hl-google-fallback"
                          onClick={() => window.google?.accounts?.id?.prompt?.()}
                        >
                          Continue with Google
                        </button>
                      )}
                    </div>

                    <div className="hl-seg-bar" role="tablist" aria-label="Authentication Mode">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'login'}
                        className={`hl-seg-btn ${mode === 'login' ? 'active' : ''}`}
                        onClick={() => {
                          setMode('login');
                          setAuthError('');
                        }}
                      >
                        <LogIn size={14} />
                        <span>Sign In</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'register'}
                        className={`hl-seg-btn ${mode === 'register' ? 'active' : ''}`}
                        onClick={() => {
                          setMode('register');
                          setAuthError('');
                        }}
                      >
                        <UserPlus size={14} />
                        <span>Patient Sign Up</span>
                      </button>
                    </div>
                  </>
                )}

                <div className="hl-dev-credit">
                  Powered by <strong>RiskLens</strong>
                </div>
              </>
            )}
          </div>
        </section>

        {/* RIGHT PANEL: Soft Ice-Cyan Animated Medical Orbit */}
        <section className="hl-card-right">
          <div className="hl-orbit-stage">
            <div className="hl-orbit-ring outer" />
            <div className="hl-orbit-ring inner" />

            <div className="hl-orbit-wheel">
              {ORBIT_ICONS.map((item, idx) => {
                const Icon = item.icon;
                const angleDeg = (idx / ORBIT_ICONS.length) * 360;
                const isHover = hoveredOrbit === idx;
                return (
                  <div
                    key={item.label}
                    className="hl-orbit-spoke"
                    style={{ '--angle': `${angleDeg}deg` }}
                  >
                    <div
                      className={`hl-orbit-node ${isHover ? 'active' : ''}`}
                      style={{
                        backgroundColor: item.bg,
                        color: item.color,
                      }}
                      onMouseEnter={() => setHoveredOrbit(idx)}
                      onMouseLeave={() => setHoveredOrbit(null)}
                      title={item.label}
                    >
                      <Icon size={17} strokeWidth={2.1} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hl-orbit-center">
              <div className="hl-center-pulse" />
              <div className="hl-center-badge">
                <Activity size={18} color="#0097a7" className="hl-center-ecg" />
                <strong>RISKLENS</strong>
                <span>
                  {hoveredOrbit !== null
                    ? ORBIT_ICONS[hoveredOrbit].label
                    : 'Clinical AI Suite'}
                </span>
              </div>
            </div>
          </div>

          <div className="hl-right-pill">
            <Sparkles size={13} color="#0097a7" />
            <span>Admin • Doctor • Patient</span>
          </div>
        </section>

        {/* Subtle Faint Hospital Skyline & ECG Trace */}
        <svg
          className="hl-skyline-svg"
          viewBox="0 0 1000 72"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 72 L0 54 L60 54 L60 36 L88 36 L88 54 L120 54 L120 44 L175 44 L175 54 L230 54 L230 22 L285 22 L285 54 L340 54 L340 48 L410 48 L410 54 L470 54 L470 30 L515 30 L515 54 L595 54 L595 38 L645 38 L645 54 L710 54 L710 26 L770 26 L770 54 L835 54 L835 42 L910 42 L910 54 L1000 54 L1000 72 Z"
            fill="rgba(0,151,167,0.06)"
          />
          <polyline
            points="0,48 210,48 228,48 238,34 248,60 258,20 268,54 278,48 480,48 498,48 508,34 518,60 528,20 538,54 548,48 760,48 778,48 788,36 798,58 808,26 818,52 828,48 1000,48"
            fill="none"
            stroke="rgba(0,151,167,0.16)"
            strokeWidth="1.6"
          />
        </svg>
      </main>
    </div>
  );
}
