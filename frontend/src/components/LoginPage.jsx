import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Ambulance,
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

  useEffect(() => {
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
            // Backend enforces: new Google accounts are ALWAYS created as PATIENT;
            // existing accounts keep their DB role.
            const authRes = await loginWithGoogleToken(response.credential);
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
  }, [onAuthenticated]);

  async function handleSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setAuthError('');
    try {
      if (mode === 'register') {
        const authRes = await registerPatientAccount({
          fullName: fullName.trim(),
          email: emailInput.trim(),
          password: passInput,
          phoneNumber: phoneNumber.trim(),
        });
        finishAuth(authRes, emailInput.trim());
      } else {
        const authRes = await loginWithCredentials(emailInput.trim(), passInput);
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
        {/* LEFT PANEL: Secure Login + Patient Self-Registration */}
        <section className="hl-card-left">
          <div className="hl-left-inner">
            <div className="hl-brand-badge">
              <HeartPulse size={18} />
            </div>

            <div className="hl-form-header">
              <h1>RISKLENS</h1>
              <p>Healthcare Risk Management</p>
            </div>

            <div className="hl-active-user-caption">
              {mode === 'login' ? (
                <span>
                  Sign in with your <strong>Admin</strong>, <strong>Doctor</strong>, or{' '}
                  <strong>Patient</strong> account. Your role is assigned securely by the server.
                </span>
              ) : (
                <span>
                  Self-registration creates a <strong>Patient Portal</strong> account only.
                  Admin &amp; Doctor accounts are created by an Administrator.
                </span>
              )}
            </div>

            {authError && (
              <div className="hl-error-pill">
                <AlertCircle size={15} />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="hl-form">
              {mode === 'register' && (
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
                  placeholder="name@example.com"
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
                  placeholder={mode === 'register' ? 'At least 6 characters' : 'Enter your password'}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  minLength={mode === 'register' ? 6 : undefined}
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

              <button type="submit" className="hl-submit-btn shimmer" disabled={busy}>
                <span>
                  {busy
                    ? mode === 'register'
                      ? 'Creating Account...'
                      : 'Signing in...'
                    : mode === 'register'
                    ? 'Create Patient Account'
                    : 'Sign In'}
                </span>
                <ArrowRight size={16} />
              </button>
            </form>

            <div className="hl-google-divider">
              <span>or continue with Google (Patient Portal)</span>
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

            {/* Clean Mode Switcher: Sign In vs Patient Register (NO role picker!) */}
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

            <div className="hl-dev-credit">
              Powered by <strong>RiskLens</strong> • Admin-Controlled RBAC
            </div>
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
            <span>Admin • Doctor • Patient — Verified Access Control</span>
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
            d="M0,72 L0,52 L28,52 L28,36 L44,24 L60,36 L60,52 L92,52 L92,28 L124,28 L124,52 L145,52 L145,40 L170,40 L170,52 L215,52 L225,38 L235,52 L290,52 L310,44 L330,52 L390,52 L405,34 L420,52 L470,52 L485,22 L495,52 L505,40 L515,52 L560,52 L580,30 L615,30 L615,52 L650,52 L670,38 L690,52 L740,52 L755,26 L785,26 L800,52 L840,52 L855,34 L880,34 L895,52 L935,52 L945,28 L975,28 L985,52 L1000,52 L1000,72 Z"
            fill="rgba(15, 76, 92, 0.055)"
          />
          <polyline
            className="hl-ecg-line"
            fill="none"
            stroke="rgba(0, 151, 167, 0.24)"
            strokeWidth="1.6"
            points="0,56 180,56 195,56 205,44 214,64 224,28 234,62 243,56 420,56 435,56 445,45 454,63 464,30 474,60 483,56 720,56 735,56 745,45 754,63 764,30 774,60 783,56 1000,56"
          />
        </svg>
      </main>
    </div>
  );
}
