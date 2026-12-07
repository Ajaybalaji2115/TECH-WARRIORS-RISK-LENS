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

export async function fetchCareTeamOverview() {
  const res = await fetch(`${API_BASE}/care-teams/overview`);
  return handleResponse(res);
}

export async function evaluateAlertsWithThresholds(payload) {
  const res = await fetch(`${API_BASE}/care-teams/evaluate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function assignCareTeam(payload) {
  const res = await fetch(`${API_BASE}/care-teams/assign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateAlertStatus(alertId, payload) {
  const res = await fetch(`${API_BASE}/alerts/${alertId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function markNotificationRead(id) {
  const res = await fetch(`${API_BASE}/notifications/${id}/read`, {
    method: 'PATCH',
  });
  return handleResponse(res);
}

export async function markAllNotificationsRead() {
  const res = await fetch(`${API_BASE}/notifications/read-all`, {
    method: 'POST',
  });
  return handleResponse(res);
}
