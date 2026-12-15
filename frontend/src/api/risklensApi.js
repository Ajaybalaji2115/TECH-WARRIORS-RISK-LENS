const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

async function handleResponse(res) {
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fieldMsg = data.fields ? Object.values(data.fields).join(', ') : '';
    const fallback =
      res.status >= 500 && !data.error
        ? `Backend service unreachable (HTTP ${res.status}). Ensure FastAPI (:8000) and Spring Boot + MySQL (:8080) are running.`
        : `Request failed (${res.status})`;
    throw new Error(data.error || fieldMsg || fallback);
  }
  return data;
}

export async function predictRisk(payload) {
  const res = await fetch(`${API_BASE}/assessments/predict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchAssessments(query = '') {
  const params = query ? `?q=${encodeURIComponent(query)}` : '';
  const res = await fetch(`${API_BASE}/assessments${params}`);
  return handleResponse(res);
}

export async function deleteAssessment(id) {
  const res = await fetch(`${API_BASE}/assessments/${id}`, {
    method: 'DELETE',
  });
  return handleResponse(res);
}

export async function fetchStats() {
  const res = await fetch(`${API_BASE}/stats`);
  return handleResponse(res);
}

export async function fetchPatientTrend({ patientCode, patientName }) {
  const qs = patientCode
    ? `patientCode=${encodeURIComponent(patientCode)}`
    : `patientName=${encodeURIComponent(patientName)}`;
  const res = await fetch(`${API_BASE}/assessments/trend?${qs}`);
  return handleResponse(res);
}

export async function fetchRisingAlerts() {
  const res = await fetch(`${API_BASE}/assessments/alerts/rising`);
  return handleResponse(res);
}

export async function simulateScenario(payload) {
  const res = await fetch(`${API_BASE}/assessments/simulate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function reviewRecommendation(assessmentId, recId, payload) {
  const res = await fetch(
    `${API_BASE}/assessments/${assessmentId}/recommendations/${encodeURIComponent(recId)}/review`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function fetchPatientProfile(patientCode) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/profile`
  );
  return handleResponse(res);
}

export async function addCareNote(patientCode, payload) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/care-notes`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function toggleCareNote(patientCode, noteId) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/care-notes/${noteId}/toggle`,
    { method: 'PATCH' }
  );
  return handleResponse(res);
}

export async function deleteCareNote(patientCode, noteId) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/care-notes/${noteId}`,
    { method: 'DELETE' }
  );
  return handleResponse(res);
}

export async function addPatientDocument(patientCode, payload) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/documents`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function deletePatientDocument(patientCode, docId) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/documents/${docId}`,
    { method: 'DELETE' }
  );
  return handleResponse(res);
}

export async function fetchModelMonitoring() {
  const res = await fetch(`${API_BASE}/model/monitoring`);
  return handleResponse(res);
}

const RBAC_STORAGE_KEY = 'risklens_rbac_actor';

export function getStoredRbacActor() {
  try {
    const raw = localStorage.getItem(RBAC_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.role) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return { id: 0, fullName: 'Admin Coordinator', role: 'ADMIN' };
}

export function setStoredRbacActor(actor) {
  try {
    localStorage.setItem(RBAC_STORAGE_KEY, JSON.stringify(actor));
  } catch {
    // ignore storage errors
  }
}

function rbacHeaders(extra = {}) {
  const actor = getStoredRbacActor();
  return {
    'X-User-Role': actor.role || 'ADMIN',
    'X-User-Name': actor.fullName || 'Admin Coordinator',
    ...extra,
  };
}

export async function fetchCareTeamOverview() {
  const res = await fetch(`${API_BASE}/care-teams/overview`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function fetchRbacMatrix() {
  const res = await fetch(`${API_BASE}/care-teams/rbac`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function updateCareUserRole(userId, role) {
  const res = await fetch(`${API_BASE}/care-teams/users/${userId}/role`, {
    method: 'PATCH',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ role }),
  });
  return handleResponse(res);
}

export async function evaluateAlertsWithThresholds(payload) {
  const res = await fetch(`${API_BASE}/care-teams/evaluate`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function assignCareTeam(payload) {
  const res = await fetch(`${API_BASE}/care-teams/assign`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateAlertStatus(alertId, payload) {
  const res = await fetch(`${API_BASE}/alerts/${alertId}/status`, {
    method: 'PATCH',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function markNotificationRead(id) {
  const res = await fetch(`${API_BASE}/notifications/${id}/read`, {
    method: 'PATCH',
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function markAllNotificationsRead() {
  const res = await fetch(`${API_BASE}/notifications/read-all`, {
    method: 'POST',
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function askRecordConversation(payload) {
  const res = await fetch(`${API_BASE}/chat/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchConversationHistory() {
  const res = await fetch(`${API_BASE}/chat/history`);
  return handleResponse(res);
}

export async function deleteConversationHistoryItem(id) {
  const res = await fetch(`${API_BASE}/chat/history/${id}`, {
    method: 'DELETE',
  });
  return handleResponse(res);
}

export async function clearConversationHistory() {
  const res = await fetch(`${API_BASE}/chat/history`, {
    method: 'DELETE',
  });
  return handleResponse(res);
}
