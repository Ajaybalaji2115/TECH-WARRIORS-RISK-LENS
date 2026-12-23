import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  deleteInsurancePolicy,
  fetchMyInsurancePolicies,
  submitInsurancePolicy,
} from '../api/risklensApi';

const INITIAL_POLICY = {
  providerName: '',
  policyNumber: '',
  planName: '',
  coverageType: 'Individual',
  coverageAmount: '',
  policyHolderName: '',
  validFrom: '',
  validUntil: '',
  tpaOrGroupId: '',
  notes: '',
};

export default function InsurancePolicyForm({ activeActor, onBackToDashboard }) {
  const [form, setForm] = useState({
    ...INITIAL_POLICY,
    policyHolderName: activeActor?.fullName || '',
  });
  const [policies, setPolicies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  async function loadPolicies() {
    setLoading(true);
    try {
      const list = await fetchMyInsurancePolicies();
      setPolicies(Array.isArray(list) ? list : []);
    } catch (e) {
      setErr(e.message || 'Could not load insurance policies.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPolicies();
  }, [activeActor?.patientCode]);

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErr('');
    setSuccessMsg('');
    if (!form.providerName.trim() || !form.policyNumber.trim()) {
      setErr('Insurance Provider and Policy Number are required.');
      return;
    }

    setSubmitting(true);
    try {
      await submitInsurancePolicy({
        patientCode: activeActor?.patientCode || '',
        patientName: activeActor?.fullName || '',
        providerName: form.providerName.trim(),
        policyNumber: form.policyNumber.trim(),
        planName: form.planName.trim(),
        coverageType: form.coverageType,
        coverageAmount: form.coverageAmount.trim(),
        policyHolderName: form.policyHolderName.trim() || activeActor?.fullName || '',
        validFrom: form.validFrom,
        validUntil: form.validUntil,
        tpaOrGroupId: form.tpaOrGroupId.trim(),
        notes: form.notes.trim(),
      });
      setSuccessMsg('Insurance policy saved! Administrators can now view these details on your patient profile.');
      setForm({
        ...INITIAL_POLICY,
        policyHolderName: activeActor?.fullName || '',
      });
      await loadPolicies();
    } catch (error) {
      setErr(error.message || 'Failed to save insurance policy.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(id) {
    setErr('');
    try {
      await deleteInsurancePolicy(id);
      setPolicies((prev) => prev.filter((p) => p.id !== id));
    } catch (error) {
      setErr(error.message || 'Could not delete policy.');
    }
  }

  const inputStyle = {
    width: '100%',
    padding: '9px 11px',
    borderRadius: '8px',
    border: '1px solid #cbd5e1',
    fontSize: '0.86rem',
    background: '#fff',
    boxSizing: 'border-box',
  };

  const labelStyle = {
    display: 'block',
    fontSize: '0.76rem',
    fontWeight: 600,
    color: '#475569',
    marginBottom: '4px',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        {onBackToDashboard && (
          <button type="button" className="preset-btn" onClick={onBackToDashboard} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <ArrowLeft size={15} />
            Back to Dashboard
          </button>
        )}
        <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
          Patient ID: <strong>{activeActor?.patientCode || 'N/A'}</strong>
        </span>
      </div>

      {err && (
        <div className="hl-error-pill" style={{ margin: 0 }}>
          <AlertCircle size={15} />
          <span>{err}</span>
        </div>
      )}
      {successMsg && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#ecfdf5', border: '1px solid #6ee7b7', color: '#065f46', padding: '10px 14px', borderRadius: '10px', fontSize: '0.86rem' }}>
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      <section className="card" style={{ padding: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '14px' }}>
          <ShieldCheck size={20} color="#0f766e" />
          <div>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Add Insurance Policy</h2>
            <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
              Enter your health insurance policy details. Once submitted, they will be visible to the admin on your patient details page.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px' }}>
            <div>
              <label style={labelStyle}>Insurance Provider / Company *</label>
              <input
                type="text"
                required
                value={form.providerName}
                onChange={(e) => updateField('providerName', e.target.value)}
                placeholder="e.g., Star Health, HDFC ERGO, Aetna"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Policy Number *</label>
              <input
                type="text"
                required
                value={form.policyNumber}
                onChange={(e) => updateField('policyNumber', e.target.value)}
                placeholder="e.g., POL-2026-88412"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Plan / Policy Name</label>
              <input
                type="text"
                value={form.planName}
                onChange={(e) => updateField('planName', e.target.value)}
                placeholder="e.g., Family Floater Gold"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Coverage Type</label>
              <select
                value={form.coverageType}
                onChange={(e) => updateField('coverageType', e.target.value)}
                style={inputStyle}
              >
                <option value="Individual">Individual</option>
                <option value="Family Floater">Family Floater</option>
                <option value="Corporate / Employer">Corporate / Employer</option>
                <option value="Government / Public">Government / Public</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Coverage Amount / Sum Insured</label>
              <input
                type="text"
                value={form.coverageAmount}
                onChange={(e) => updateField('coverageAmount', e.target.value)}
                placeholder="e.g., ₹10,00,000 or $100,000"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Policy Holder Name</label>
              <input
                type="text"
                value={form.policyHolderName}
                onChange={(e) => updateField('policyHolderName', e.target.value)}
                placeholder="Full name on policy"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Valid From</label>
              <input
                type="date"
                value={form.validFrom}
                onChange={(e) => updateField('validFrom', e.target.value)}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Valid Until</label>
              <input
                type="date"
                value={form.validUntil}
                onChange={(e) => updateField('validUntil', e.target.value)}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>TPA / Group ID (Optional)</label>
              <input
                type="text"
                value={form.tpaOrGroupId}
                onChange={(e) => updateField('tpaOrGroupId', e.target.value)}
                placeholder="e.g., TPA-99120"
                style={inputStyle}
              />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Additional Notes (Optional)</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => updateField('notes', e.target.value)}
              placeholder="Co-pay terms, cashless hospital network, or remarks..."
              style={inputStyle}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
            {onBackToDashboard && (
              <button type="button" className="preset-btn" onClick={onBackToDashboard}>
                Cancel
              </button>
            )}
            <button type="submit" className="new-assess-btn" disabled={submitting} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Plus size={15} />
              {submitting ? 'Saving Policy...' : 'Save Insurance Policy'}
            </button>
          </div>
        </form>
      </section>

      <section className="card" style={{ padding: '18px 20px' }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '0.96rem' }}>
          My Submitted Insurance Policies ({policies.length})
        </h3>
        {loading ? (
          <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>Loading policies...</p>
        ) : policies.length === 0 ? (
          <p style={{ margin: 0, fontSize: '0.84rem', color: '#64748b' }}>
            No insurance policies submitted yet.
          </p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '12px' }}>
            {policies.map((p) => (
              <div
                key={p.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '14px',
                  background: '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#0f172a' }}>{p.providerName}</div>
                    <div style={{ fontSize: '0.78rem', color: '#0f766e', fontWeight: 600 }}>
                      Policy #{p.policyNumber}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Remove policy"
                    onClick={() => handleDelete(p.id)}
                    style={{ color: '#dc2626' }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                {p.planName && <div style={{ fontSize: '0.8rem', color: '#334155' }}>Plan: {p.planName}</div>}
                <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                  Type: {p.coverageType || 'Individual'}
                  {p.coverageAmount ? ` • Cover: ${p.coverageAmount}` : ''}
                </div>
                {(p.validFrom || p.validUntil) && (
                  <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                    Valid: {p.validFrom || '—'} to {p.validUntil || '—'}
                  </div>
                )}
                {p.notes && <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{p.notes}</div>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
