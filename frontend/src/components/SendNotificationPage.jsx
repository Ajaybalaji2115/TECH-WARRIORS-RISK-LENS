import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Megaphone,
  Send,
  User,
  Users,
} from 'lucide-react';
import {
  fetchNotificationRecipients,
  sendCustomNotification,
} from '../api/risklensApi';

export default function SendNotificationPage({ activeActor, onSent }) {
  const [recipients, setRecipients] = useState([]);
  const [target, setTarget] = useState('USER'); // 'USER' | 'ALL'
  const [recipientUserId, setRecipientUserId] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [success, setSuccess] = useState('');
  const [sentHistory, setSentHistory] = useState([]);

  useEffect(() => {
    setLoading(true);
    fetchNotificationRecipients()
      .then((list) => {
        const filtered = (Array.isArray(list) ? list : []).filter(
          (u) => u.id !== activeActor?.id
        );
        setRecipients(filtered);
        if (filtered.length > 0 && !recipientUserId) {
          setRecipientUserId(String(filtered[0].id));
        }
      })
      .catch((e) => setErr(e.message || 'Could not load recipients.'))
      .finally(() => setLoading(false));
  }, [activeActor?.id]);

  async function handleSend(e) {
    e.preventDefault();
    if (!message.trim()) return;
    if (target === 'USER' && !recipientUserId) {
      setErr('Please select a recipient user.');
      return;
    }
    setSending(true);
    setErr('');
    setSuccess('');
    try {
      const payload =
        target === 'ALL'
          ? { target: 'ALL', message: message.trim() }
          : {
              target: 'USER',
              recipientUserId: Number(recipientUserId),
              message: message.trim(),
            };
      const saved = await sendCustomNotification(payload);
      setSentHistory((prev) => [saved, ...prev]);
      const destLabel =
        target === 'ALL'
          ? 'All Users (Common Broadcast)'
          : saved?.recipientName || 'Selected User';
      setSuccess(`Notification sent to ${destLabel}. It will appear in their Notification panel.`);
      setMessage('');
      if (onSent) onSent(saved);
    } catch (e2) {
      setErr(e2.message || 'Failed to send notification.');
    } finally {
      setSending(false);
    }
  }

  const quickTemplates = [
    'Please schedule your follow-up consultation this week.',
    'Scheduled platform maintenance tonight from 11:00 PM to 11:30 PM.',
    'Your recent assessment has been reviewed. Check your portal for updates.',
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <section className="card" style={{ padding: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
          <Megaphone size={20} color="#0f766e" />
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Send Notification</h2>
        </div>
        <p style={{ margin: '0 0 16px', fontSize: '0.84rem', color: '#64748b' }}>
          Send a private notification to a <strong>specific user</strong> or a <strong>common announcement</strong> to everyone. Recipients will see it inside their top-right Notification Bell panel.
        </p>

        {err && (
          <div className="hl-error-pill" style={{ marginBottom: '12px' }}>
            <AlertCircle size={15} />
            <span>{err}</span>
          </div>
        )}
        {success && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#ecfdf5', border: '1px solid #6ee7b7', color: '#065f46', padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem', marginBottom: '12px' }}>
            <CheckCircle2 size={15} />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Audience Toggle */}
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => setTarget('USER')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 14px',
                borderRadius: '9px',
                border: target === 'USER' ? '2px solid #0f766e' : '1px solid #cbd5e1',
                background: target === 'USER' ? '#f0fdfa' : '#fff',
                color: target === 'USER' ? '#0f766e' : '#334155',
                fontWeight: 600,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              <User size={15} />
              Particular User
            </button>
            <button
              type="button"
              onClick={() => setTarget('ALL')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 14px',
                borderRadius: '9px',
                border: target === 'ALL' ? '2px solid #0f766e' : '1px solid #cbd5e1',
                background: target === 'ALL' ? '#f0fdfa' : '#fff',
                color: target === 'ALL' ? '#0f766e' : '#334155',
                fontWeight: 600,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              <Users size={15} />
              All Users (Common)
            </button>
          </div>

          {target === 'USER' && (
            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#475569', marginBottom: '5px' }}>
                Select Recipient *
              </label>
              <select
                value={recipientUserId}
                disabled={loading}
                onChange={(e) => setRecipientUserId(e.target.value)}
                required
                style={{ width: '100%', maxWidth: '460px', padding: '9px 12px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.86rem' }}
              >
                {recipients.length === 0 ? (
                  <option value="">No active recipients found</option>
                ) : (
                  recipients.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.role}) — {u.email}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: '#475569', marginBottom: '5px' }}>
              Notification Message *
            </label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                target === 'ALL'
                  ? 'Write a common announcement visible to all users...'
                  : 'Write a private message visible only to the selected user...'
              }
              style={{ width: '100%', padding: '10px 12px', borderRadius: '9px', border: '1px solid #cbd5e1', fontSize: '0.88rem' }}
            />
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px' }}>
              {quickTemplates.map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  className="preset-btn"
                  style={{ fontSize: '0.74rem', padding: '4px 9px' }}
                  onClick={() => setMessage(tpl)}
                >
                  {tpl}
                </button>
              ))}
            </div>
          </div>

          <div>
            <button
              type="submit"
              className="new-assess-btn"
              disabled={sending || !message.trim()}
            >
              <Send size={15} />
              {sending
                ? 'Sending...'
                : target === 'ALL'
                ? 'Send to All Users'
                : 'Send to User'}
            </button>
          </div>
        </form>
      </section>

      {sentHistory.length > 0 && (
        <section className="card" style={{ padding: '18px 20px' }}>
          <h3 style={{ margin: '0 0 10px', fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Bell size={16} color="#0f766e" />
            Sent This Session ({sentHistory.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {sentHistory.map((item) => (
              <div
                key={item.id}
                style={{ padding: '10px 12px', borderRadius: '9px', border: '1px solid #e2e8f0', background: '#f8fafc', fontSize: '0.83rem' }}
              >
                <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '2px' }}>
                  To: {item.recipientRole === 'ALL' ? 'All Users (Common)' : `${item.recipientName} (${item.recipientRole})`}
                </div>
                <div style={{ color: '#334155' }}>{item.message}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
