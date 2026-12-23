import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  MessageCircleHeart,
  Send,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { askPlatformHelp, isTabAllowedForRole } from '../api/risklensApi';

const ROLE_QUICK_QUESTIONS = {
  PATIENT: [
    'How do I select a Doctor in Find Doctor?',
    'How do I view my medical history or request a correction?',
    'How will I know when my doctor request is accepted?',
  ],
  DOCTOR: [
    'How do I score a patient in Patient Assessment?',
    'How do I approve clinical recommendations and resolve alerts?',
    'How does the AI 90-Day Trajectory Forecaster work?',
  ],
  ADMIN: [
    'How do I create a new Doctor or Admin account?',
    'How do I edit or delete a user in User Management?',
    'How do I configure alert thresholds and Medical Record Governance?',
  ],
};

export default function PlatformHelpChatbot({ activeActor, onNavigateTab }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const role = activeActor?.role || 'PATIENT';

  const welcomeText = `Hi ${activeActor?.fullName || 'there'}! I'm RiskLens Guide AI. Ask me only about the pages available in your ${role} workspace.`;

  const [messages, setMessages] = useState([
    {
      id: 'guide-welcome',
      sender: 'bot',
      text: welcomeText,
      steps: [],
      suggestedPage: null,
      followUps: ROLE_QUICK_QUESTIONS[role] || ROLE_QUICK_QUESTIONS.PATIENT,
      engineSource: 'RISKLENS_GUIDE',
    },
  ]);

  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open]);

  useEffect(() => {
    setMessages([
      {
        id: 'guide-welcome',
        sender: 'bot',
        text: `Hi ${activeActor?.fullName || 'there'}! I'm RiskLens Guide AI. Ask me only about the pages available in your ${role} workspace.`,
        steps: [],
        suggestedPage: null,
        followUps: ROLE_QUICK_QUESTIONS[role] || ROLE_QUICK_QUESTIONS.PATIENT,
        engineSource: 'RISKLENS_GUIDE',
      },
    ]);
  }, [role, activeActor?.fullName]);

  async function sendQuestion(qText) {
    const trimmed = (qText || '').trim();
    if (!trimmed || loading) return;

    const userMsg = { id: `u-${Date.now()}`, sender: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const historyPayload = messages
        .filter((m) => m.id !== 'guide-welcome')
        .slice(-4)
        .map((m) => ({
          role: m.sender === 'user' ? 'user' : 'assistant',
          text: m.text,
        }));
      const res = await askPlatformHelp(trimmed, role, historyPayload);
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: 'bot',
          text: res.answer || 'Here is how to use that feature in RiskLens.',
          steps: res.steps || [],
          suggestedPage: res.suggested_page || null,
          followUps: res.follow_ups || [],
          engineSource: res.engine_source || 'NVIDIA_NIM',
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          sender: 'bot',
          text:
            err.message ||
            'I could not reach the AI guide right now, but you can navigate using the left sidebar for your role.',
          steps: [],
          suggestedPage: 'dashboard',
          followUps: [],
          engineSource: 'OFFLINE',
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="phelp-root">
      {open && (
        <section className="phelp-drawer" role="dialog" aria-label="RiskLens AI Platform Guide">
          <header className="phelp-head">
            <div className="phelp-head-left">
              <div className="phelp-avatar-glow">
                <Bot size={19} color="#ffffff" />
              </div>
              <div>
                <div className="phelp-title-row">
                  <strong>RiskLens AI Guide</strong>
                  <span className="phelp-live-dot" />
                </div>
                <span>Guide for your {role} pages only</span>
              </div>
            </div>
            <button
              type="button"
              className="phelp-close-btn"
              onClick={() => setOpen(false)}
              aria-label="Close Platform Guide"
            >
              <X size={17} />
            </button>
          </header>

          <div className="phelp-messages">
            {messages.map((m) =>
              m.sender === 'user' ? (
                <div key={m.id} className="phelp-row user">
                  <div className="phelp-bubble user">
                    <span>{m.text}</span>
                    <User size={13} className="phelp-uicon" />
                  </div>
                </div>
              ) : (
                <div key={m.id} className="phelp-row bot">
                  <div className="phelp-bot-badge">
                    <Sparkles size={13} color="#0f766e" />
                  </div>
                  <div className="phelp-bubble bot">
                    <p>{m.text}</p>

                    {m.steps?.length > 0 && (
                      <ol className="phelp-steps">
                        {m.steps.map((st, idx) => (
                          <li key={idx}>{st}</li>
                        ))}
                      </ol>
                    )}

                    {m.suggestedPage &&
                      onNavigateTab &&
                      isTabAllowedForRole(m.suggestedPage, role) && (
                        <button
                          type="button"
                          className="phelp-jump-btn"
                          onClick={() => {
                            onNavigateTab(m.suggestedPage);
                            setOpen(false);
                          }}
                        >
                          Open {m.suggestedPage} page <ArrowRight size={13} />
                        </button>
                      )}

                    {m.followUps?.length > 0 && (
                      <div className="phelp-chips">
                        {m.followUps.map((fq, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className="phelp-chip"
                            onClick={() => sendQuestion(fq)}
                          >
                            {fq}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            )}

            {loading && (
              <div className="phelp-row bot">
                <div className="phelp-bot-badge">
                  <Sparkles size={13} color="#0f766e" />
                </div>
                <div className="phelp-bubble bot typing">
                  <span className="phelp-typing-dots">
                    <i /><i /><i />
                  </span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            className="phelp-composer"
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(input);
            }}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask about your ${role} pages...`}
              disabled={loading}
            />
            <button type="submit" disabled={loading || !input.trim()} aria-label="Send question">
              <Send size={15} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className={`phelp-fab ${open ? 'active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label="Open RiskLens AI Platform Help Chatbot"
      >
        <span className="phelp-fab-ring" />
        {open ? <X size={21} /> : <MessageCircleHeart size={22} />}
        {!open && <span className="phelp-fab-label">AI Help Guide</span>}
      </button>
    </div>
  );
}
