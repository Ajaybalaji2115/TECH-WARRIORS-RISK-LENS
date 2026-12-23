import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  Info,
  Lock,
  Mic,
  Paperclip,
  Send,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  User,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  askRecordConversation,
  clearConversationHistory,
  deleteConversationHistoryItem,
  fetchAuthorizedChatPatients,
  fetchConversationHistory,
  getStoredRbacActor,
} from '../api/risklensApi';

function formatClock(dateObj = new Date()) {
  return dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatHistoryTimestamp(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `Today, ${timeStr}`;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const isYest =
    d.getFullYear() === yest.getFullYear() &&
    d.getMonth() === yest.getMonth() &&
    d.getDate() === yest.getDate();
  if (isYest) return `Yesterday, ${timeStr}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;
}

function riskColor(level) {
  const upper = String(level || '').toUpperCase();
  if (upper === 'HIGH') return '#dc2626';
  if (upper === 'MODERATE') return '#f59e0b';
  return '#16a34a';
}

function InlineTrendChart({ points }) {
  if (!points || points.length === 0) return null;

  const width = 260;
  const height = 128;
  const padL = 24;
  const padR = 24;
  const padT = 24;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const scores = points.map((p) => Number(p.score) || 0);
  const minVal = Math.max(0, Math.floor((Math.min(...scores) - 10) / 5) * 5);
  const maxVal = Math.min(100, Math.ceil((Math.max(...scores) + 10) / 5) * 5);
  const span = Math.max(15, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW;
    const y = padT + (1 - (Number(p.score) - minVal) / span) * plotH;
    return { ...p, x, y };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} ` +
        coords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ') +
        ` L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  return (
    <div className="ai-mini-trend-card">
      <div className="ai-mini-trend-title">
        <TrendingUp size={15} color="#0f766e" />
        <span>Risk Trend</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="ai-mini-trend-svg">
        <defs>
          <linearGradient id="aiTrendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0d9488" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#0d9488" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line
          x1={padL}
          y1={padT + plotH}
          x2={width - padR}
          y2={padT + plotH}
          stroke="#e2e8f0"
          strokeWidth="1"
        />
        {areaPath && <path d={areaPath} fill="url(#aiTrendGrad)" />}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke="#0d9488"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}
        {coords.map((c, idx) => (
          <g key={`${c.label}-${idx}`}>
            <circle
              cx={c.x}
              cy={c.y}
              r="4.5"
              fill={riskColor(c.riskLevel)}
              stroke="#ffffff"
              strokeWidth="1.5"
            />
            <text
              x={c.x}
              y={c.y - 9}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="700"
              fill="#0f172a"
            >
              {Number(c.score).toFixed(1)}
            </text>
            <text
              x={c.x}
              y={height - 6}
              textAnchor="middle"
              fontSize="10"
              fill="#64748b"
            >
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

const INITIAL_BARS = Array.from({ length: 28 }, (_, i) =>
  Math.round(18 + 12 * Math.sin(i * 0.55))
);

export default function RecordConversationPanel({
  activeActor,
  activePatient,
  patients,
  perms,
  onOpenPatientProfile,
}) {
  const actor = activeActor || getStoredRbacActor();
  const role = (actor?.role || 'PATIENT').toUpperCase();
  const isPatient = role === 'PATIENT';
  const isDoctor = role === 'DOCTOR';
  const canManageHistory = perms ? Boolean(perms.CHAT_HISTORY_MANAGE) : role === 'ADMIN' || role === 'DOCTOR';

  const [authorizedPatients, setAuthorizedPatients] = useState([]);
  const [focusedPatientCode, setFocusedPatientCode] = useState(
    isPatient ? actor?.patientCode || '' : activePatient?.patientCode || ''
  );
  const [queryInput, setQueryInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [recentQueries, setRecentQueries] = useState([]);

  // Voice Assistant states
  const [voiceState, setVoiceState] = useState('idle'); // 'idle' | 'listening' | 'speaking'
  const [voiceLang, setVoiceLang] = useState('en-US'); // 'en-US' | 'ta-IN' | 'hi-IN'
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [waveBars, setWaveBars] = useState(INITIAL_BARS);

  const [messages, setMessages] = useState([
    {
      id: 'welcome-1',
      role: 'assistant',
      time: formatClock(),
      text: "Hello! I'm RiskLens AI, your clinical assistant.",
      subtitle:
        'You can ask me about patient risk, assessments, trends, follow-ups, or get a summary of any patient record.',
      payload: null,
    },
  ]);

  const chatEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const audioCtxRef = useRef(null);
  const micStreamRef = useRef(null);
  const rafRef = useRef(null);
  const synthTimerRef = useRef(null);

  useEffect(() => {
    fetchAuthorizedChatPatients()
      .then((rows) => {
        if (Array.isArray(rows)) {
          setAuthorizedPatients(rows);
          if (isPatient && actor?.patientCode) {
            setFocusedPatientCode(actor.patientCode);
          } else if (isDoctor && rows.length > 0 && !rows.some((r) => r.patientCode === focusedPatientCode)) {
            setFocusedPatientCode('');
          }
        }
      })
      .catch(() => setAuthorizedPatients([]));
  }, [role, actor?.patientCode]);

  const scopedPatients = useMemo(() => {
    if (role === 'ADMIN') return patients || [];
    return authorizedPatients;
  }, [role, patients, authorizedPatients]);

  useEffect(() => {
    if (isPatient && actor?.patientCode) {
      setFocusedPatientCode(actor.patientCode);
    } else if (!isPatient && activePatient?.patientCode && !focusedPatientCode) {
      if (role === 'ADMIN' || authorizedPatients.some((p) => p.patientCode === activePatient.patientCode)) {
        setFocusedPatientCode(activePatient.patientCode);
      }
    }
  }, [activePatient?.patientCode, focusedPatientCode, isPatient, actor?.patientCode, role, authorizedPatients]);

  useEffect(() => {
    fetchConversationHistory()
      .then((rows) => {
        if (Array.isArray(rows)) setRecentQueries(rows);
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      stopAllVoice();
    };
  }, []);

  const focusedPatient = useMemo(
    () =>
      scopedPatients.find((p) => p.patientCode === focusedPatientCode) ||
      (isPatient ? { patientCode: actor?.patientCode || '', patientName: actor?.fullName || 'My Record' } : null) ||
      (role === 'ADMIN' ? activePatient : null),
    [scopedPatients, focusedPatientCode, activePatient, isPatient, actor, role]
  );

  const suggestedQuestions = useMemo(() => {
    if (isPatient) {
      return [
        {
          icon: Info,
          color: '#0f766e',
          text: 'What is my current risk score and main risk factors?',
        },
        {
          icon: TrendingUp,
          color: '#0d9488',
          text: 'Summarize my recent risk trend.',
        },
        {
          icon: CalendarClock,
          color: '#0284c7',
          text: 'What care recommendations are listed for my record?',
        },
        {
          icon: Users,
          color: '#0d9488',
          text: 'Summarize my care team and follow-up plan.',
        },
      ];
    }
    const pName = focusedPatient?.patientName;
    const pLevel = (focusedPatient?.riskLevel || focusedPatient?.latestLevel || 'high').toLowerCase();
    return [
      {
        icon: TrendingUp,
        color: '#0d9488',
        text: isDoctor
          ? 'Show my assigned high-risk patients.'
          : 'Show patients whose risk score increased.',
      },
      {
        icon: CalendarClock,
        color: '#0284c7',
        text: isDoctor
          ? 'Which of my assigned patients have pending follow-ups?'
          : 'Which patients have pending follow-ups?',
      },
      {
        icon: Info,
        color: '#0f766e',
        text: pName
          ? `Explain why ${pName}'s assessment is ${pLevel} risk.`
          : 'Explain why this assessment is high risk.',
      },
      {
        icon: Users,
        color: '#0d9488',
        text: pName
          ? `Generate a summary for the care team about ${pName}.`
          : 'Generate a summary for the care team.',
      },
    ];
  }, [focusedPatient, isPatient, isDoctor]);

  function stopMicStream() {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => null);
      audioCtxRef.current = null;
    }
  }

  function stopSpeaking() {
    if (synthTimerRef.current) {
      clearInterval(synthTimerRef.current);
      synthTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
    setWaveBars(INITIAL_BARS);
  }

  function stopListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop race
      }
      recognitionRef.current = null;
    }
    stopMicStream();
    setVoiceState((prev) => (prev === 'listening' ? 'idle' : prev));
    setWaveBars(INITIAL_BARS);
  }

  function stopAllVoice() {
    stopListening();
    stopSpeaking();
    setLiveTranscript('');
  }

  function speakText(text, langOverride) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) {
      return;
    }
    stopSpeaking();
    const targetLang = langOverride || voiceLang || 'en-US';
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = targetLang;
    const voices = window.speechSynthesis.getVoices?.() || [];
    const prefix = targetLang.split('-')[0].toLowerCase();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }
    utterance.rate = 1.02;
    utterance.pitch = 1.0;

    utterance.onstart = () => {
      setVoiceState('speaking');
      synthTimerRef.current = setInterval(() => {
        setWaveBars(
          Array.from({ length: 28 }, (_, idx) =>
            Math.round(22 + Math.random() * 68 * (0.65 + 0.35 * Math.sin(idx * 0.4)))
          )
        );
      }, 90);
    };
    const cleanup = () => {
      if (synthTimerRef.current) {
        clearInterval(synthTimerRef.current);
        synthTimerRef.current = null;
      }
      setVoiceState('idle');
      setWaveBars(INITIAL_BARS);
    };
    utterance.onend = cleanup;
    utterance.onerror = cleanup;

    window.speechSynthesis.speak(utterance);
  }

  async function startLiveWaveform() {
    if (!navigator?.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCls) return;
      const ctx = new AudioContextCls();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(dataArray);
        const bars = Array.from({ length: 28 }, (_, i) => {
          const val = dataArray[i % dataArray.length] || 0;
          return Math.max(14, Math.min(96, Math.round((val / 255) * 90 + 14)));
        });
        setWaveBars(bars);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Fallback animated wave if mic permission UI handles stream separately
    }
  }

  function handleToggleVoice() {
    setVoiceError('');
    if (voiceState === 'listening' || voiceState === 'speaking') {
      stopAllVoice();
      return;
    }

    const SpeechRecognitionCls =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognitionCls) {
      setVoiceError(
        'Live voice capture requires Chrome, Edge, or Safari SpeechRecognition support. You can still type questions and click Play to hear spoken answers.'
      );
      return;
    }

    const recognition = new SpeechRecognitionCls();
    recognition.lang = voiceLang || 'en-US';
    recognition.interimResults = true;
    recognition.continuous = false;

    let finalSpoken = '';

    recognition.onstart = () => {
      setVoiceState('listening');
      setLiveTranscript('');
      startLiveWaveform();
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalSpoken += `${piece} `;
        } else {
          interim += piece;
        }
      }
      const combined = (finalSpoken + interim).trim();
      setLiveTranscript(combined);
      setQueryInput(combined);
    };

    recognition.onerror = (event) => {
      stopMicStream();
      setVoiceState('idle');
      setWaveBars(INITIAL_BARS);
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setVoiceError(`Microphone error: ${event.error}. Check browser mic permission.`);
      }
    };

    recognition.onend = () => {
      stopMicStream();
      setVoiceState('idle');
      setWaveBars(INITIAL_BARS);
      recognitionRef.current = null;
      const cleaned = finalSpoken.trim();
      if (cleaned) {
        setLiveTranscript('');
        submitQuestion(cleaned, true);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (err) {
      setVoiceError(err?.message || 'Unable to start voice recognition.');
      stopAllVoice();
    }
  }

  async function submitQuestion(rawQuestion, viaVoice = false) {
    const q = (rawQuestion ?? queryInput).trim();
    if (!q || loading) return;

    setErrorMsg('');
    setQueryInput('');
    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      time: formatClock(),
      text: q,
      viaVoice,
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const data = await askRecordConversation({
        query: q,
        activePatientCode: focusedPatientCode || null,
        voiceInput: viaVoice,
        preferredLanguage: voiceLang,
      });

      const assistantMsg = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        time: formatClock(),
        text: data.reply,
        payload: data,
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (data.historyItem) {
        setRecentQueries((prev) => [
          data.historyItem,
          ...prev.filter((item) => item.id !== data.historyItem.id),
        ]);
      }

      if ((viaVoice || autoSpeak) && (data.voice_summary || data.reply)) {
        speakText(data.voice_summary || data.reply, data.response_language || voiceLang);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Unable to reach AI conversation service.');
    } finally {
      setLoading(false);
    }
  }

  function handleRestoreHistoryItem(item) {
    if (!item) return;
    const restoredUser = {
      id: `hist-u-${item.id}-${Date.now()}`,
      role: 'user',
      time: formatHistoryTimestamp(item.createdAt),
      text: item.queryText,
      viaVoice: item.voiceInput,
    };
    const payload =
      item.responsePayload && Object.keys(item.responsePayload).length > 0
        ? item.responsePayload
        : null;
    const restoredBot = {
      id: `hist-a-${item.id}-${Date.now()}`,
      role: 'assistant',
      time: formatHistoryTimestamp(item.createdAt),
      text: payload?.reply || item.replyText,
      payload,
    };
    setMessages((prev) => [...prev, restoredUser, restoredBot]);
  }

  async function handleDeleteHistory(e, id) {
    e.stopPropagation();
    try {
      await deleteConversationHistoryItem(id);
      setRecentQueries((prev) => prev.filter((item) => item.id !== id));
    } catch {
      // ignore
    }
  }

  async function handleClearAllHistory() {
    try {
      await clearConversationHistory();
      setRecentQueries([]);
    } catch {
      // ignore
    }
  }

  const displayedRecent = showAllHistory
    ? recentQueries
    : recentQueries.slice(0, 4);

  return (
    <div className="ai-conv-layout">
      {/* Left/Center Chat Workspace */}
      <section className="ai-chat-shell card">
        <div className="ai-chat-context-bar">
          <div className="ai-context-left">
            <Sparkles size={15} color="#0f766e" />
            <span>Grounded in live MySQL records + LightGBM TreeSHAP + NVIDIA NIM</span>
          </div>
          <div className="ai-context-picker">
            <label htmlFor="ai-patient-scope">Focus Patient:</label>
            {isPatient ? (
              <span
                style={{
                  padding: '5px 10px',
                  borderRadius: '8px',
                  background: '#f0fdfa',
                  border: '1px solid #99f6e4',
                  color: '#0f766e',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                }}
              >
                <Lock size={12} style={{ verticalAlign: 'text-bottom', marginRight: '4px' }} />
                {actor?.fullName || 'My Record'} ({actor?.patientCode || 'N/A'}) — Private
              </span>
            ) : (
              <select
                id="ai-patient-scope"
                value={focusedPatientCode}
                onChange={(e) => setFocusedPatientCode(e.target.value)}
              >
                <option value="">
                  {isDoctor
                    ? `All My Assigned Patients (${scopedPatients.length})`
                    : 'All Cohort Records'}
                </option>
                {scopedPatients.map((p) => {
                  const score = p.riskScore ?? p.latestScore;
                  return (
                    <option key={p.patientCode} value={p.patientCode}>
                      {p.patientName} ({p.patientCode}){score !== undefined && !Number.isNaN(Number(score)) ? ` — ${Number(score).toFixed(1)}` : ''}
                    </option>
                  );
                })}
              </select>
            )}
          </div>
        </div>

        <div className="ai-chat-messages">
          {messages.map((msg) =>
            msg.role === 'user' ? (
              <div key={msg.id} className="ai-msg-row user">
                <div className="ai-msg-stack user">
                  <div className="ai-user-bubble">
                    <span className="ai-user-avatar">
                      <User size={15} />
                    </span>
                    <div className="ai-user-text">
                      <p>{msg.text}</p>
                      {msg.viaVoice && (
                        <span className="ai-voice-chip">
                          <Mic size={11} /> Voice query
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="ai-msg-time">{msg.time}</span>
                </div>
              </div>
            ) : (
              <div key={msg.id} className="ai-msg-row assistant">
                <div className="ai-bot-avatar">
                  <Bot size={18} />
                </div>
                <div className="ai-msg-stack assistant">
                  <div className="ai-bot-card">
                    <div className="ai-bot-head">
                      <div>
                        <p className="ai-bot-lead">{msg.text}</p>
                        {msg.subtitle && (
                          <p className="ai-bot-sub">{msg.subtitle}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        className="ai-speak-btn"
                        title="Read response aloud"
                        onClick={() =>
                          voiceState === 'speaking'
                            ? stopSpeaking()
                            : speakText(
                                msg.payload?.voice_summary || msg.text,
                                msg.payload?.response_language || voiceLang
                              )
                        }
                      >
                        {voiceState === 'speaking' ? (
                          <VolumeX size={15} />
                        ) : (
                          <Volume2 size={15} />
                        )}
                      </button>
                    </div>

                    {msg.payload?.patient && (
                      <div className="ai-patient-pill-row">
                        <button
                          type="button"
                          className="ai-patient-link-pill"
                          onClick={() =>
                            onOpenPatientProfile?.(msg.payload.patient.patientCode)
                          }
                        >
                          <strong>
                            {msg.payload.patient.patientName} (
                            {msg.payload.patient.patientCode})
                          </strong>
                          <span>
                            Latest:{' '}
                            {Number(msg.payload.patient.latestScore).toFixed(1)}{' '}
                            {msg.payload.patient.latestLevel} • Open 360° →
                          </span>
                        </button>
                      </div>
                    )}

                    {/* Patient Assessment Table + Embedded Risk Trend Chart */}
                    {(msg.payload?.assessment_table?.length > 0 ||
                      msg.payload?.trend_points?.length > 0) && (
                      <div className="ai-visual-grid">
                        {msg.payload.assessment_table?.length > 0 && (
                          <div className="ai-mini-table-wrap">
                            <table className="ai-mini-table">
                              <thead>
                                <tr>
                                  <th>Assessment</th>
                                  <th>Date</th>
                                  <th>Risk Score</th>
                                  <th>Risk Level</th>
                                </tr>
                              </thead>
                              <tbody>
                                {msg.payload.assessment_table.map((row) => (
                                  <tr key={`${row.index}-${row.date}`}>
                                    <td>#{row.index}</td>
                                    <td>{row.date}</td>
                                    <td>
                                      <strong>{Number(row.riskScore).toFixed(1)}</strong>
                                    </td>
                                    <td>
                                      <span className={`risk-badge ${row.riskLevel}`}>
                                        {row.riskLevel}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {msg.payload.trend_points?.length > 0 && (
                          <InlineTrendChart points={msg.payload.trend_points} />
                        )}
                      </div>
                    )}

                    {/* Cohort Query Table */}
                    {msg.payload?.cohort_rows?.length > 0 && (
                      <div className="ai-mini-table-wrap">
                        <table className="ai-mini-table">
                          <thead>
                            <tr>
                              <th>Patient</th>
                              <th>Risk Score</th>
                              <th>Risk Level</th>
                              <th>Clinical Signal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {msg.payload.cohort_rows.map((row) => (
                              <tr
                                key={row.patientCode}
                                className="ai-cohort-row"
                                onClick={() =>
                                  onOpenPatientProfile?.(row.patientCode)
                                }
                              >
                                <td>
                                  <strong>{row.patientName}</strong>{' '}
                                  <span className="ai-code-muted">
                                    ({row.patientCode})
                                  </span>
                                </td>
                                <td>
                                  <strong>{Number(row.latestScore).toFixed(1)}</strong>
                                </td>
                                <td>
                                  <span className={`risk-badge ${row.riskLevel}`}>
                                    {row.riskLevel}
                                  </span>
                                </td>
                                <td>{row.detail}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* AI Insights Box */}
                    {msg.payload?.insights?.length > 0 && (
                      <div className="ai-insights-box">
                        <div className="ai-insights-head">
                          <span className="ai-insights-title">
                            <Sparkles size={15} color="#0f766e" /> AI Insights
                          </span>
                          {msg.payload.engine_source && (
                            <span className="ai-engine-tag">
                              {msg.payload.engine_source.includes('NVIDIA')
                                ? 'NVIDIA NIM'
                                : 'Clinical Rules'}
                            </span>
                          )}
                        </div>
                        <ul className="ai-insights-list">
                          {msg.payload.insights.map((ins, idx) => (
                            <li key={idx}>{ins}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                  <span className="ai-msg-time">{msg.time}</span>
                </div>
              </div>
            )
          )}

          {loading && (
            <div className="ai-msg-row assistant">
              <div className="ai-bot-avatar">
                <Bot size={18} />
              </div>
              <div className="ai-bot-card ai-thinking-card">
                <span className="ai-typing-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span>Analyzing MySQL records, SHAP drivers, and care trends...</span>
              </div>
            </div>
          )}

          {errorMsg && <div className="error-banner">{errorMsg}</div>}
          <div ref={chatEndRef} />
        </div>

        {/* Bottom Composer */}
        <form
          className="ai-composer-bar"
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(queryInput, false);
          }}
        >
          <button
            type="button"
            className="ai-composer-attach"
            title={
              focusedPatientCode
                ? `Scoped to ${focusedPatient?.patientName || focusedPatientCode} (click to switch to All Records)`
                : 'Click to scope to Active Patient'
            }
            onClick={() =>
              setFocusedPatientCode((prev) =>
                prev ? '' : activePatient?.patientCode || ''
              )
            }
          >
            <Paperclip size={18} />
          </button>

          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder={
              voiceState === 'listening'
                ? 'Listening... speak your question'
                : 'Ask a question about patient records...'
            }
            disabled={loading}
          />

          <button
            type="button"
            className={`ai-composer-mic ${voiceState === 'listening' ? 'active' : ''}`}
            title={
              voiceState === 'listening'
                ? 'Stop listening'
                : 'Speak question via microphone'
            }
            onClick={handleToggleVoice}
          >
            <Mic size={18} />
          </button>

          <button
            type="submit"
            className="ai-composer-send"
            disabled={loading || !queryInput.trim()}
            title="Send question"
          >
            <Send size={17} />
          </button>
        </form>
      </section>

      {/* Right Utility Column */}
      <aside className="ai-side-column">
        {/* 1. Live Voice Assistant */}
        <section className="card ai-side-card">
          <div className="ai-side-head">
            <div className="ai-voice-badge">
              <Mic size={18} color="#0f766e" />
            </div>
            <div>
              <h3>Voice Assistant</h3>
              <p>Live voice query &amp; spoken summary</p>
            </div>
            <label className="ai-autospeak-toggle" title="Auto-read AI answers aloud">
              <input
                type="checkbox"
                checked={autoSpeak}
                onChange={(e) => {
                  setAutoSpeak(e.target.checked);
                  if (!e.target.checked) stopSpeaking();
                }}
              />
              <span>Auto-speak</span>
            </label>
          </div>

          <div className="ai-voice-lang-row">
            <label htmlFor="ai-voice-lang">Voice Language:</label>
            <select
              id="ai-voice-lang"
              value={voiceLang}
              onChange={(e) => setVoiceLang(e.target.value)}
              disabled={voiceState !== 'idle'}
            >
              <option value="en-US">English (en-US)</option>
              <option value="ta-IN">தமிழ் • Tamil (ta-IN)</option>
              <option value="hi-IN">हिन्दी • Hindi (hi-IN)</option>
            </select>
          </div>

          <div className="ai-waveform-row">
            <div
              className={`ai-waveform-bars ${voiceState}`}
              aria-label="Live voice waveform"
            >
              {waveBars.map((h, idx) => (
                <span
                  key={idx}
                  className="ai-wave-bar"
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>

            <button
              type="button"
              className={`ai-voice-action-btn ${voiceState}`}
              onClick={handleToggleVoice}
              title={
                voiceState === 'idle'
                  ? 'Start live voice question'
                  : 'Stop voice assistant'
              }
            >
              {voiceState === 'idle' ? <Mic size={18} /> : <Square size={16} />}
            </button>
          </div>

          <div className="ai-voice-status-line">
            {voiceState === 'listening'
              ? liveTranscript
                ? `Listening: "${liveTranscript}"`
                : 'Listening... speak now'
              : voiceState === 'speaking'
              ? 'Speaking...'
              : 'Ready — Click mic for live voice'}
          </div>
          {voiceError && <p className="ai-voice-error">{voiceError}</p>}
        </section>

        {/* 2. Try Asking (Suggested Clinician Questions) */}
        <section className="card ai-side-card">
          <div className="ai-side-title-row">
            <Zap size={17} color="#0f766e" />
            <h3>Try Asking</h3>
          </div>
          <div className="ai-try-asking-list">
            {suggestedQuestions.map((item, idx) => {
              const Icon = item.icon;
              return (
                <button
                  key={idx}
                  type="button"
                  className="ai-try-item"
                  disabled={loading}
                  onClick={() => submitQuestion(item.text, false)}
                >
                  <Icon size={16} color={item.color} className="ai-try-icon" />
                  <span>{item.text}</span>
                  <ChevronRight size={15} color="#94a3b8" />
                </button>
              );
            })}
          </div>
        </section>

        {/* 3. Recent Queries */}
        <section className="card ai-side-card">
          <div className="ai-side-title-row between">
            <div className="ai-side-title-left">
              <Clock size={17} color="#0f766e" />
              <h3>Recent Queries</h3>
            </div>
            <div className="ai-recent-actions">
              {recentQueries.length > 4 && (
                <button
                  type="button"
                  className="ai-link-btn"
                  onClick={() => setShowAllHistory((v) => !v)}
                >
                  {showAllHistory ? 'Show Less' : 'View All'}
                </button>
              )}
              {recentQueries.length > 0 && canManageHistory && (
                <button
                  type="button"
                  className="ai-link-btn muted"
                  onClick={handleClearAllHistory}
                  title="Clear recent conversation history"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="ai-recent-list">
            {displayedRecent.length === 0 ? (
              <p className="ai-empty-recent">
                No queries yet. Ask a clinical question or click Try Asking above.
              </p>
            ) : (
              displayedRecent.map((item) => (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  className="ai-recent-item"
                  onClick={() => handleRestoreHistoryItem(item)}
                  onKeyDown={(e) =>
                    e.key === 'Enter' && handleRestoreHistoryItem(item)
                  }
                >
                  <CheckCircle2
                    size={16}
                    color="#16a34a"
                    className="ai-recent-check"
                  />
                  <div className="ai-recent-body">
                    <div className="ai-recent-q">{item.queryText}</div>
                    <div className="ai-recent-meta">
                      {formatHistoryTimestamp(item.createdAt)}
                      {item.voiceInput ? ' • Voice' : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={!canManageHistory}
                    title={
                      canManageHistory
                        ? 'Delete query'
                        : 'Restricted: requires ADMIN or DOCTOR role'
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      if (canManageHistory) handleDeleteHistory(e, item.id);
                    }}
                  >
                    {canManageHistory ? <Trash2 size={13} /> : <Lock size={12} />}
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}
