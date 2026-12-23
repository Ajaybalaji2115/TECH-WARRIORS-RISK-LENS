import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Pencil,
  RefreshCw,
  Shield,
  Stethoscope,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  User,
} from 'lucide-react';
import {
  adminCreateUser,
  adminDeleteUser,
  adminListUsers,
  adminResetUserPassword,
  adminUpdateUser,
  adminUpdateUserRole,
  adminUpdateUserStatus,
} from '../api/risklensApi';

export default function AdminUserManagement({ activeActor }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Create form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('DOCTOR');
  const [specialty, setSpecialty] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  // Reset password modal/inline state
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState('');
  const [busyId, setBusyId] = useState(null);

  // Edit user inline state
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    email: '',
    role: 'DOCTOR',
    specialty: '',
    phoneNumber: '',
    experienceYears: 0,
    bio: '',
  });

  async function loadUsers() {
    setLoading(true);
    setError('');
    try {
      const data = await adminListUsers();
      setUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Failed to load user accounts.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreateUser(e) {
    e.preventDefault();
    setCreating(true);
    setError('');
    setSuccess('');
    try {
      const created = await adminCreateUser({
        fullName: fullName.trim(),
        email: email.trim(),
        role,
        specialty: specialty.trim(),
        phoneNumber: phoneNumber.trim(),
        password,
      });
      setSuccess(`Created ${created.role} account for ${created.fullName} (${created.email}).`);
      setFullName('');
      setEmail('');
      setSpecialty('');
      setPhoneNumber('');
      setPassword('');
      setRole('DOCTOR');
      await loadUsers();
    } catch (err) {
      setError(err.message || 'Failed to create account.');
    } finally {
      setCreating(false);
    }
  }

  async function handleRoleChange(user, newRole) {
    setBusyId(user.id);
    setError('');
    setSuccess('');
    try {
      await adminUpdateUserRole(user.id, newRole);
      setSuccess(`Updated ${user.fullName}'s role to ${newRole}.`);
      await loadUsers();
    } catch (err) {
      setError(err.message || 'Failed to update role.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleStatus(user) {
    const nextStatus = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    setBusyId(user.id);
    setError('');
    setSuccess('');
    try {
      await adminUpdateUserStatus(user.id, nextStatus);
      setSuccess(`${user.fullName} is now ${nextStatus}.`);
      await loadUsers();
    } catch (err) {
      setError(err.message || 'Failed to update account status.');
    } finally {
      setBusyId(null);
    }
  }

  function openEditUser(user) {
    setResetTarget(null);
    setEditTarget(user);
    setEditForm({
      fullName: user.fullName || '',
      email: user.email || '',
      role: user.role || 'DOCTOR',
      specialty: user.specialty || '',
      phoneNumber: user.phoneNumber || '',
      experienceYears: user.experienceYears ?? 0,
      bio: user.bio || '',
    });
    setError('');
    setSuccess('');
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editTarget) return;
    setBusyId(editTarget.id);
    setError('');
    setSuccess('');
    try {
      const payload = {
        fullName: editForm.fullName.trim(),
        email: editForm.email.trim(),
        specialty: editForm.specialty.trim(),
        phoneNumber: editForm.phoneNumber.trim(),
        experienceYears: Number(editForm.experienceYears) || 0,
        bio: editForm.bio.trim(),
      };
      if (editTarget.role === 'ADMIN' || editTarget.role === 'DOCTOR') {
        payload.role = editForm.role;
      }
      const updated = await adminUpdateUser(editTarget.id, payload);
      setSuccess(`Updated details for ${updated.fullName} (${updated.email}).`);
      setEditTarget(null);
      await loadUsers();
    } catch (err) {
      setError(err.message || 'Failed to update user details.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteUser(user) {
    const ok = window.confirm(
      `Permanently delete "${user.fullName}" (${user.email}) from the database? This cannot be undone.`
    );
    if (!ok) return;
    setBusyId(user.id);
    setError('');
    setSuccess('');
    try {
      await adminDeleteUser(user.id);
      if (editTarget?.id === user.id) setEditTarget(null);
      if (resetTarget?.id === user.id) setResetTarget(null);
      setSuccess(`Deleted account ${user.fullName} (${user.email}).`);
      await loadUsers();
    } catch (err) {
      setError(err.message || 'Failed to delete user.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    if (!resetTarget) return;
    setBusyId(resetTarget.id);
    setError('');
    setSuccess('');
    try {
      await adminResetUserPassword(resetTarget.id, resetPassword);
      setSuccess(`Password reset for ${resetTarget.fullName}.`);
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      setError(err.message || 'Failed to reset password.');
    } finally {
      setBusyId(null);
    }
  }

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter === 'ACTIVE' && u.status !== 'ACTIVE') return false;
      if (roleFilter === 'DISABLED' && u.status !== 'DISABLED') return false;
      if (['ADMIN', 'DOCTOR', 'PATIENT'].includes(roleFilter) && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        (u.fullName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.role || '').toLowerCase().includes(q) ||
        (u.specialty || '').toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, search]);

  const counts = useMemo(() => {
    return {
      total: users.length,
      admins: users.filter((u) => u.role === 'ADMIN' && u.status === 'ACTIVE').length,
      doctors: users.filter((u) => u.role === 'DOCTOR' && u.status === 'ACTIVE').length,
      patients: users.filter((u) => u.role === 'PATIENT' && u.status === 'ACTIVE').length,
      disabled: users.filter((u) => u.status === 'DISABLED').length,
    };
  }, [users]);

  const RoleIcon = ({ value }) => {
    if (value === 'ADMIN') return <Shield size={13} />;
    if (value === 'DOCTOR') return <Stethoscope size={13} />;
    return <User size={13} />;
  };

  return (
    <div className="alerts-panel" style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Header KPI Summary */}
      <div className="card" style={{ padding: '18px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Shield size={19} color="#0f766e" />
              User &amp; Role Provisioning
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
              Only <strong>Admins</strong> can create new Admin or Doctor accounts. Patients register via Email/Password or Google SSO.
            </p>
          </div>
          <button type="button" className="preset-btn" onClick={loadUsers} disabled={loading}>
            <RefreshCw size={14} />
            Refresh
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px', marginTop: '14px' }}>
          <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: '10px', padding: '10px 14px' }}>
            <div style={{ fontSize: '0.72rem', color: '#0f766e', fontWeight: 600 }}>Active Admins</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#134e4a' }}>{counts.admins}</div>
          </div>
          <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '10px 14px' }}>
            <div style={{ fontSize: '0.72rem', color: '#1d4ed8', fontWeight: 600 }}>Active Doctors</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1e3a8a' }}>{counts.doctors}</div>
          </div>
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '10px 14px' }}>
            <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 600 }}>Active Patients</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>{counts.patients}</div>
          </div>
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '10px 14px' }}>
            <div style={{ fontSize: '0.72rem', color: '#b91c1c', fontWeight: 600 }}>Disabled Accounts</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#7f1d1d' }}>{counts.disabled}</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="hl-error-pill" style={{ margin: 0 }}>
          <AlertCircle size={15} />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#ecfdf5', border: '1px solid #6ee7b7', color: '#065f46', padding: '10px 14px', borderRadius: '10px', fontSize: '0.85rem' }}>
          <CheckCircle2 size={15} />
          <span>{success}</span>
        </div>
      )}

      {/* Create Staff Account Form */}
      <div className="card" style={{ padding: '18px 20px' }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '0.98rem', display: 'flex', alignItems: 'center', gap: '7px' }}>
          <UserPlus size={16} color="#0f766e" />
          Create Admin or Doctor Account
        </h3>
        <form onSubmit={handleCreateUser} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '12px', alignItems: 'end' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Role *</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            >
              <option value="DOCTOR">DOCTOR</option>
              <option value="ADMIN">ADMIN</option>
            </select>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Full Name *</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={role === 'DOCTOR' ? 'Dr. Priya Nair' : 'Operations Admin'}
              style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Email *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@risklens.health"
              style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Temporary Password *</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 characters"
              style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Specialty</label>
            <input
              type="text"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder={role === 'DOCTOR' ? 'Cardiology' : 'Clinical Operations'}
              style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 600, color: '#475569', marginBottom: '4px' }}>Phone (Optional)</label>
            <input
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="+91 98765 43210"
              style={{ width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            style={{
              padding: '9px 16px',
              borderRadius: '8px',
              border: 'none',
              background: '#0f766e',
              color: '#fff',
              fontWeight: 600,
              fontSize: '0.85rem',
              cursor: creating ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
            }}
          >
            <UserPlus size={15} />
            {creating ? 'Creating...' : `Create ${role === 'ADMIN' ? 'Admin' : 'Doctor'}`}
          </button>
        </form>
      </div>

      {/* Edit User Details Inline Card */}
      {editTarget && (
        <div className="card" style={{ padding: '18px 20px', border: '1px solid #5eead4', background: '#f0fdfa' }}>
          <h3 style={{ margin: '0 0 12px', fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: '7px', color: '#134e4a' }}>
            <Pencil size={15} />
            Edit User Details — {editTarget.fullName}
          </h3>
          <form onSubmit={handleSaveEdit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px', alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 600, color: '#0f766e', marginBottom: '4px' }}>Full Name *</label>
              <input
                type="text"
                required
                value={editForm.fullName}
                onChange={(e) => setEditForm((f) => ({ ...f, fullName: e.target.value }))}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #99f6e4', fontSize: '0.84rem' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 600, color: '#0f766e', marginBottom: '4px' }}>Email *</label>
              <input
                type="email"
                required
                value={editForm.email}
                onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #99f6e4', fontSize: '0.84rem' }}
              />
            </div>
            {(editTarget.role === 'ADMIN' || editTarget.role === 'DOCTOR') && (
              <div>
                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 600, color: '#0f766e', marginBottom: '4px' }}>Role</label>
                <select
                  value={editForm.role}
                  disabled={activeActor?.id === editTarget.id}
                  onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
                  style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #99f6e4', fontSize: '0.84rem' }}
                >
                  <option value="ADMIN">ADMIN</option>
                  <option value="DOCTOR">DOCTOR</option>
                </select>
              </div>
            )}
            <div>
              <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 600, color: '#0f766e', marginBottom: '4px' }}>Specialty</label>
              <input
                type="text"
                value={editForm.specialty}
                onChange={(e) => setEditForm((f) => ({ ...f, specialty: e.target.value }))}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #99f6e4', fontSize: '0.84rem' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 600, color: '#0f766e', marginBottom: '4px' }}>Phone</label>
              <input
                type="tel"
                value={editForm.phoneNumber}
                onChange={(e) => setEditForm((f) => ({ ...f, phoneNumber: e.target.value }))}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #99f6e4', fontSize: '0.84rem' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 600, color: '#0f766e', marginBottom: '4px' }}>Experience (yrs)</label>
              <input
                type="number"
                min={0}
                value={editForm.experienceYears}
                onChange={(e) => setEditForm((f) => ({ ...f, experienceYears: e.target.value }))}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #99f6e4', fontSize: '0.84rem' }}
              />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 600, color: '#0f766e', marginBottom: '4px' }}>Bio / Notes</label>
              <input
                type="text"
                value={editForm.bio}
                onChange={(e) => setEditForm((f) => ({ ...f, bio: e.target.value }))}
                style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: '1px solid #99f6e4', fontSize: '0.84rem' }}
              />
            </div>
            <div style={{ display: 'flex', gap: '8px', gridColumn: '1 / -1' }}>
              <button
                type="submit"
                className="preset-btn"
                disabled={busyId === editTarget.id}
                style={{ background: '#0f766e', color: '#fff', borderColor: '#0f766e' }}
              >
                Save Changes
              </button>
              <button type="button" className="preset-btn" onClick={() => setEditTarget(null)}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Password Reset Inline Card */}
      {resetTarget && (
        <div className="card" style={{ padding: '16px 20px', border: '1px solid #93c5fd', background: '#eff6ff' }}>
          <form onSubmit={handleResetPassword} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <KeyRound size={16} color="#1d4ed8" />
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e3a8a' }}>
              Reset password for {resetTarget.fullName}:
            </span>
            <input
              type="password"
              required
              minLength={6}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="New password (min 6 chars)"
              style={{ padding: '7px 10px', borderRadius: '8px', border: '1px solid #93c5fd', fontSize: '0.85rem', minWidth: '220px' }}
            />
            <button type="submit" className="preset-btn" disabled={busyId === resetTarget.id} style={{ background: '#1d4ed8', color: '#fff', borderColor: '#1d4ed8' }}>
              Save Password
            </button>
            <button type="button" className="preset-btn" onClick={() => { setResetTarget(null); setResetPassword(''); }}>
              Cancel
            </button>
          </form>
        </div>
      )}

      {/* Accounts Table */}
      <div className="card" style={{ padding: '18px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
          <h3 style={{ margin: 0, fontSize: '0.98rem' }}>All Accounts ({filteredUsers.length})</h3>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email..."
              style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
            />
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '0.82rem' }}
            >
              <option value="ALL">All Roles</option>
              <option value="ADMIN">Admins</option>
              <option value="DOCTOR">Doctors</option>
              <option value="PATIENT">Patients</option>
              <option value="ACTIVE">Active Only</option>
              <option value="DISABLED">Disabled Only</option>
            </select>
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.83rem' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                <th style={{ padding: '8px 10px' }}>User</th>
                <th style={{ padding: '8px 10px' }}>Role</th>
                <th style={{ padding: '8px 10px' }}>Status</th>
                <th style={{ padding: '8px 10px' }}>Provider</th>
                <th style={{ padding: '8px 10px' }}>Created By</th>
                <th style={{ padding: '8px 10px' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} style={{ padding: '18px', textAlign: 'center', color: '#64748b' }}>Loading accounts...</td></tr>
              ) : filteredUsers.length === 0 ? (
                <tr><td colSpan={6} style={{ padding: '18px', textAlign: 'center', color: '#64748b' }}>No accounts match this filter.</td></tr>
              ) : (
                filteredUsers.map((u) => {
                  const isSelf = activeActor?.id === u.id;
                  const isStaff = u.role === 'ADMIN' || u.role === 'DOCTOR';
                  return (
                    <tr key={u.id} style={{ borderBottom: '1px solid #f1f5f9', opacity: u.status === 'DISABLED' ? 0.65 : 1 }}>
                      <td style={{ padding: '10px' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>
                          {u.fullName} {isSelf && <span style={{ fontSize: '0.7rem', color: '#0f766e' }}>(You)</span>}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{u.email}</div>
                      </td>
                      <td style={{ padding: '10px' }}>
                        {isStaff ? (
                          <select
                            value={u.role}
                            disabled={busyId === u.id || isSelf}
                            onChange={(e) => handleRoleChange(u, e.target.value)}
                            style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.78rem', fontWeight: 600 }}
                          >
                            <option value="ADMIN">ADMIN</option>
                            <option value="DOCTOR">DOCTOR</option>
                          </select>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '3px 8px', borderRadius: '999px', background: '#f1f5f9', color: '#334155', fontSize: '0.75rem', fontWeight: 600 }}>
                            <RoleIcon value={u.role} />
                            {u.role}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px' }}>
                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: '999px',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            background: u.status === 'ACTIVE' ? '#dcfce7' : '#fee2e2',
                            color: u.status === 'ACTIVE' ? '#166534' : '#991b1b',
                          }}
                        >
                          {u.status || 'ACTIVE'}
                        </span>
                      </td>
                      <td style={{ padding: '10px', fontSize: '0.76rem', color: '#475569' }}>
                        {u.authProvider || 'LOCAL'}
                      </td>
                      <td style={{ padding: '10px', fontSize: '0.76rem', color: '#64748b' }}>
                        {u.createdBy || 'SYSTEM'}
                      </td>
                      <td style={{ padding: '10px' }}>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="preset-btn"
                            style={{ padding: '4px 8px', fontSize: '0.74rem' }}
                            onClick={() => openEditUser(u)}
                          >
                            <Pencil size={12} /> Edit
                          </button>
                          {u.authProvider !== 'GOOGLE' && (
                            <button
                              type="button"
                              className="preset-btn"
                              style={{ padding: '4px 8px', fontSize: '0.74rem' }}
                              onClick={() => { setEditTarget(null); setResetTarget(u); setResetPassword(''); }}
                            >
                              <KeyRound size={12} /> Reset PW
                            </button>
                          )}
                          {!isSelf && (
                            <>
                              <button
                                type="button"
                                className="preset-btn"
                                disabled={busyId === u.id}
                                style={{
                                  padding: '4px 8px',
                                  fontSize: '0.74rem',
                                  color: u.status === 'ACTIVE' ? '#b91c1c' : '#166534',
                                  borderColor: u.status === 'ACTIVE' ? '#fecaca' : '#bbf7d0',
                                }}
                                onClick={() => handleToggleStatus(u)}
                              >
                                {u.status === 'ACTIVE' ? <><UserX size={12} /> Disable</> : <><UserCheck size={12} /> Enable</>}
                              </button>
                              <button
                                type="button"
                                className="preset-btn"
                                disabled={busyId === u.id}
                                style={{
                                  padding: '4px 8px',
                                  fontSize: '0.74rem',
                                  color: '#991b1b',
                                  borderColor: '#fca5a5',
                                  background: '#fef2f2',
                                }}
                                onClick={() => handleDeleteUser(u)}
                              >
                                <Trash2 size={12} /> Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
