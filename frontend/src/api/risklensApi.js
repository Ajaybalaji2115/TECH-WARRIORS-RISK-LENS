const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

const RBAC_STORAGE_KEY = 'risklens_rbac_actor';

export const DEFAULT_ROLE_PERMISSIONS = {
  ADMIN: {
    VIEW_OVERVIEW: true,
    ASSESSMENT_CREATE: true,
    ASSESSMENT_DELETE: true,
    SCENARIO_SIMULATE: true,
    RECOMMENDATION_REVIEW: true,
    PATIENT_CARE_WRITE: true,
    PATIENT_RECORD_DELETE: true,
    MODEL_MONITORING_VIEW: true,
    CHAT_QUERY: true,
    CHAT_HISTORY_MANAGE: true,
    ALERT_ACKNOWLEDGE: true,
    ALERT_RESOLVE: true,
    CARE_TEAM_ASSIGN: true,
    ALERT_THRESHOLDS: true,
    NOTIFICATION_READ: true,
    ROLE_MANAGE: true,
    PATIENT_SELECTION_CREATE: true,
    SELECTION_RESPOND: true,
    MEDICAL_HISTORY_VIEW: false,
    MEDICAL_DIAGNOSIS_WRITE: false,
    MEDICAL_COORDINATION_WRITE: false,
    NURSING_OBSERVATION_WRITE: false,
    MEDICAL_AMENDMENT_REQUEST: false,
    MEDICAL_GOVERNANCE_MANAGE: true,
  },
  DOCTOR: {
    VIEW_OVERVIEW: true,
    ASSESSMENT_CREATE: true,
    ASSESSMENT_DELETE: false,
    SCENARIO_SIMULATE: true,
    RECOMMENDATION_REVIEW: true,
    PATIENT_CARE_WRITE: true,
    PATIENT_RECORD_DELETE: true,
    MODEL_MONITORING_VIEW: true,
    CHAT_QUERY: true,
    CHAT_HISTORY_MANAGE: true,
    ALERT_ACKNOWLEDGE: true,
    ALERT_RESOLVE: true,
    CARE_TEAM_ASSIGN: false,
    ALERT_THRESHOLDS: false,
    NOTIFICATION_READ: true,
    ROLE_MANAGE: false,
    PATIENT_SELECTION_CREATE: false,
    SELECTION_RESPOND: true,
    MEDICAL_HISTORY_VIEW: true,
    MEDICAL_DIAGNOSIS_WRITE: true,
    MEDICAL_COORDINATION_WRITE: true,
    NURSING_OBSERVATION_WRITE: true,
    MEDICAL_AMENDMENT_REQUEST: true,
  },
  PATIENT: {
    VIEW_OVERVIEW: true,
    ASSESSMENT_CREATE: true,
    ASSESSMENT_DELETE: false,
    SCENARIO_SIMULATE: false,
    RECOMMENDATION_REVIEW: false,
    PATIENT_CARE_WRITE: false,
    PATIENT_RECORD_DELETE: false,
    MODEL_MONITORING_VIEW: false,
    CHAT_QUERY: true,
    CHAT_HISTORY_MANAGE: false,
    ALERT_ACKNOWLEDGE: false,
    ALERT_RESOLVE: false,
    CARE_TEAM_ASSIGN: false,
    ALERT_THRESHOLDS: false,
    NOTIFICATION_READ: true,
    ROLE_MANAGE: false,
    PATIENT_SELECTION_CREATE: true,
    SELECTION_RESPOND: false,
    MEDICAL_HISTORY_VIEW: true,
    MEDICAL_DIAGNOSIS_WRITE: false,
    MEDICAL_COORDINATION_WRITE: false,
    NURSING_OBSERVATION_WRITE: false,
    MEDICAL_AMENDMENT_REQUEST: true,
  },
};

export function getPermissionsForRole(role, rbacInfo = null) {
  if (rbacInfo?.activeRole === role && rbacInfo?.activePermissions) {
    return rbacInfo.activePermissions;
  }
  return DEFAULT_ROLE_PERMISSIONS[role] || DEFAULT_ROLE_PERMISSIONS.PATIENT;
}

export const GOOGLE_CLIENT_ID =
  '596400670062-ge2o9okc7afst4r103nsss0lkvfiglgn.apps.googleusercontent.com';

export const ROLE_ALLOWED_TABS = {
  ADMIN: [
    'dashboard',
    'users',
    'messages',
    'governance',
    'monitoring',
    'history',
    'profile',
  ],
  DOCTOR: [
    'dashboard',
    'calculator',
    'visualizations',
    'recommendations',
    'whatif',
    'ailab',
    'messages',
    'profile',
    'trend',
    'conversation',
  ],
  PATIENT: [
    'dashboard',
    'calculator',
    'myhealth',
    'teamselect',
    'insurance',
    'conversation',
  ],
};

export function isTabAllowedForRole(tabId, role) {
  const allowed = ROLE_ALLOWED_TABS[role] || ROLE_ALLOWED_TABS.PATIENT;
  return allowed.includes(tabId);
}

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
  return null;
}

export function setStoredRbacActor(actor) {
  try {
    if (!actor) {
      localStorage.removeItem(RBAC_STORAGE_KEY);
    } else {
      localStorage.setItem(RBAC_STORAGE_KEY, JSON.stringify(actor));
    }
  } catch {
    // ignore storage errors
  }
}

export function clearStoredRbacActor() {
  try {
    localStorage.removeItem(RBAC_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function rbacHeaders(extra = {}) {
  const actor = getStoredRbacActor();
  const headers = {
    'X-User-Role': actor?.role || 'PATIENT',
    'X-User-Name': actor?.fullName || 'Guest',
    'X-User-Id': actor?.id ? String(actor.id) : '',
    'X-Patient-Code': actor?.patientCode || '',
    ...extra,
  };
  if (actor?.token) {
    headers.Authorization = `Bearer ${actor.token}`;
  }
  return headers;
}

async function handleResponse(res) {
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fieldMsg = data.fields ? Object.values(data.fields).join(', ') : '';
    const fallback =
      res.status >= 500 && !data.error
        ? `Backend service unreachable (HTTP ${res.status}). Ensure FastAPI (:8000) and Spring Boot + MySQL (:8080) are running.`
        : `Request failed (${res.status})`;
    throw new Error(data.error || data.message || fieldMsg || fallback);
  }
  return data;
}

export async function predictRisk(payload) {
  const res = await fetch(`${API_BASE}/assessments/predict`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function extractClinicalNote(noteText) {
  const res = await fetch(`${API_BASE}/assessments/ai-extract`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ noteText }),
  });
  return handleResponse(res);
}

export async function fetchCohortBriefing() {
  const res = await fetch(`${API_BASE}/chat/cohort-briefing`, {
    method: 'POST',
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function fetchAssessments(query = '') {
  const params = query ? `?q=${encodeURIComponent(query)}` : '';
  const res = await fetch(`${API_BASE}/assessments${params}`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function deleteAssessment(id) {
  const res = await fetch(`${API_BASE}/assessments/${id}`, {
    method: 'DELETE',
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function fetchStats() {
  const res = await fetch(`${API_BASE}/stats`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function fetchPatientTrend({ patientCode, patientName }) {
  const qs = patientCode
    ? `patientCode=${encodeURIComponent(patientCode)}`
    : `patientName=${encodeURIComponent(patientName)}`;
  const res = await fetch(`${API_BASE}/assessments/trend?${qs}`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function fetchRisingAlerts() {
  const res = await fetch(`${API_BASE}/assessments/alerts/rising`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function fetchPriorityQueue(mode = 'tie_break') {
  const res = await fetch(
    `${API_BASE}/assessments/priority-queue?mode=${encodeURIComponent(mode)}`,
    {
      headers: rbacHeaders(),
      cache: 'no-store',
    }
  );
  return handleResponse(res);
}

export async function simulateScenario(payload) {
  const res = await fetch(`${API_BASE}/assessments/simulate`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function optimizeCarePath(assessmentId, targetScore = 35) {
  const res = await fetch(
    `${API_BASE}/assessments/${assessmentId}/ai-optimize?targetScore=${encodeURIComponent(targetScore)}`,
    {
      method: 'POST',
      headers: rbacHeaders(),
    }
  );
  return handleResponse(res);
}

export async function generateClinicalHandoff(patientCode, language = 'en-US') {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/ai-handoff?language=${encodeURIComponent(language)}`,
    {
      method: 'POST',
      headers: rbacHeaders(),
    }
  );
  return handleResponse(res);
}

export async function analyzeMedSafety(assessmentId, medicationsText = '') {
  const res = await fetch(`${API_BASE}/assessments/${assessmentId}/ai-med-safety`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ medicationsText }),
  });
  return handleResponse(res);
}

export async function forecastTrajectory(patientCode) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/ai-forecast`,
    {
      method: 'POST',
      headers: rbacHeaders(),
    }
  );
  return handleResponse(res);
}

export async function fetchAuthDirectory() {
  const res = await fetch(`${API_BASE}/auth/directory`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function loginWithCredentials(email, password) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return handleResponse(res);
}

export async function registerPatientAccount({ fullName, email, password, phoneNumber = '' }) {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fullName, email, password, phoneNumber }),
  });
  return handleResponse(res);
}

export async function loginWithStaffAccount(userOrId) {
  const payload =
    typeof userOrId === 'object' && userOrId !== null
      ? { email: userOrId.email ?? '', password: userOrId.password ?? '' }
      : { email: String(userOrId ?? ''), password: '' };
  return loginWithCredentials(payload.email, payload.password);
}

export async function loginWithGoogleToken(idToken) {
  const res = await fetch(`${API_BASE}/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  return handleResponse(res);
}

export async function adminListUsers() {
  const res = await fetch(`${API_BASE}/admin/users`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function adminCreateUser(payload) {
  const res = await fetch(`${API_BASE}/admin/users`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function adminUpdateUserRole(userId, role) {
  const res = await fetch(`${API_BASE}/admin/users/${userId}/role`, {
    method: 'PATCH',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ role }),
  });
  return handleResponse(res);
}

export async function adminUpdateUserStatus(userId, status) {
  const res = await fetch(`${API_BASE}/admin/users/${userId}/status`, {
    method: 'PATCH',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status }),
  });
  return handleResponse(res);
}

export async function adminResetUserPassword(userId, password) {
  const res = await fetch(`${API_BASE}/admin/users/${userId}/reset-password`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ password }),
  });
  return handleResponse(res);
}

export async function adminUpdateUser(userId, payload) {
  const res = await fetch(`${API_BASE}/admin/users/${userId}`, {
    method: 'PUT',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchAuthorizedChatPatients() {
  const res = await fetch(`${API_BASE}/chat/authorized-patients`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function fetchNotificationRecipients() {
  const res = await fetch(`${API_BASE}/notifications/recipients`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function sendCustomNotification(payload) {
  const res = await fetch(`${API_BASE}/notifications/send`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function adminDeleteUser(userId) {
  const res = await fetch(`${API_BASE}/admin/users/${userId}`, {
    method: 'DELETE',
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function regenerateAiRecommendations(assessmentId) {
  const res = await fetch(
    `${API_BASE}/assessments/${assessmentId}/recommendations/regenerate-ai`,
    {
      method: 'POST',
      headers: rbacHeaders(),
    }
  );
  return handleResponse(res);
}

export async function reviewRecommendation(assessmentId, recId, payload) {
  const res = await fetch(
    `${API_BASE}/assessments/${assessmentId}/recommendations/${encodeURIComponent(recId)}/review`,
    {
      method: 'PATCH',
      headers: rbacHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function fetchPatientProfile(patientCode) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/profile`,
    { headers: rbacHeaders() }
  );
  return handleResponse(res);
}

export async function addCareNote(patientCode, payload) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/care-notes`,
    {
      method: 'POST',
      headers: rbacHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function toggleCareNote(patientCode, noteId) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/care-notes/${noteId}/toggle`,
    { method: 'PATCH', headers: rbacHeaders() }
  );
  return handleResponse(res);
}

export async function deleteCareNote(patientCode, noteId) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/care-notes/${noteId}`,
    { method: 'DELETE', headers: rbacHeaders() }
  );
  return handleResponse(res);
}

export async function addPatientDocument(patientCode, payload) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/documents`,
    {
      method: 'POST',
      headers: rbacHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function deletePatientDocument(patientCode, docId) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/documents/${docId}`,
    { method: 'DELETE', headers: rbacHeaders() }
  );
  return handleResponse(res);
}

export async function fetchModelMonitoring() {
  const res = await fetch(`${API_BASE}/model/monitoring`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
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
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchConversationHistory() {
  const res = await fetch(`${API_BASE}/chat/history`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function deleteConversationHistoryItem(id) {
  const res = await fetch(`${API_BASE}/chat/history/${id}`, {
    method: 'DELETE',
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function clearConversationHistory() {
  const res = await fetch(`${API_BASE}/chat/history`, {
    method: 'DELETE',
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function fetchSelectionProfessionals() {
  const res = await fetch(`${API_BASE}/selection/professionals`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function submitPatientSelection(payload) {
  const res = await fetch(`${API_BASE}/selection/requests`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchScopedSelectionRequests() {
  const res = await fetch(`${API_BASE}/selection/requests`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function respondToSelectionRequest(requestId, decision, responseNote = '') {
  const res = await fetch(`${API_BASE}/selection/requests/${requestId}/respond`, {
    method: 'PATCH',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ decision, responseNote }),
  });
  return handleResponse(res);
}

export async function askPlatformHelp(question, userRole, history = []) {
  const res = await fetch(`${API_BASE}/chat/platform-help`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ question, userRole, history }),
  });
  return handleResponse(res);
}

export async function fetchSmsGatewayStatus() {
  const res = await fetch(`${API_BASE}/selection/sms-status`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function sendTestPhoneSms(phoneNumber, message = '') {
  const res = await fetch(`${API_BASE}/selection/sms-test`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ phoneNumber, message }),
  });
  return handleResponse(res);
}

export async function rescoreAllAssessments() {
  const res = await fetch(`${API_BASE}/assessments/rescore-all`, {
    method: 'POST',
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function verifyModelConsistency(payload) {
  const res = await fetch(`${API_BASE}/model/verify-consistency`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

// ==================== LONGITUDINAL MEDICAL HISTORY API ====================

export async function fetchAccessibleMedicalPatients() {
  const res = await fetch(`${API_BASE}/medical-history/accessible-patients`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function fetchLongitudinalHistory(patientCode, params = {}) {
  const qs = new URLSearchParams();
  if (params.year) qs.set('year', String(params.year));
  if (params.condition) qs.set('condition', params.condition);
  if (params.status && params.status !== 'ALL') qs.set('status', params.status);
  if (params.q) qs.set('q', params.q);
  const queryStr = qs.toString() ? `?${qs.toString()}` : '';
  const res = await fetch(
    `${API_BASE}/medical-history/patients/${encodeURIComponent(patientCode)}${queryStr}`,
    { headers: rbacHeaders() }
  );
  return handleResponse(res);
}

export async function addMedicalCondition(patientCode, payload) {
  const res = await fetch(
    `${API_BASE}/medical-history/patients/${encodeURIComponent(patientCode)}/conditions`,
    {
      method: 'POST',
      headers: rbacHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function updateMedicalCondition(patientCode, conditionCode, payload) {
  const res = await fetch(
    `${API_BASE}/medical-history/patients/${encodeURIComponent(patientCode)}/conditions/${encodeURIComponent(conditionCode)}`,
    {
      method: 'PATCH',
      headers: rbacHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function addMedicalEvent(patientCode, payload) {
  const res = await fetch(
    `${API_BASE}/medical-history/patients/${encodeURIComponent(patientCode)}/events`,
    {
      method: 'POST',
      headers: rbacHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function submitMedicalAmendment(patientCode, payload) {
  const res = await fetch(
    `${API_BASE}/medical-history/patients/${encodeURIComponent(patientCode)}/amendments`,
    {
      method: 'POST',
      headers: rbacHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function reviewMedicalAmendment(requestId, payload) {
  const res = await fetch(`${API_BASE}/medical-history/amendments/${requestId}/review`, {
    method: 'PATCH',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchGovernanceOverview() {
  const res = await fetch(`${API_BASE}/medical-history/governance/overview`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function createAccessGrant(payload) {
  const res = await fetch(`${API_BASE}/medical-history/governance/grants`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function revokeAccessGrant(grantId) {
  const res = await fetch(`${API_BASE}/medical-history/governance/grants/${grantId}/revoke`, {
    method: 'PATCH',
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function updatePatientAssociation(payload) {
  const res = await fetch(`${API_BASE}/medical-history/governance/associations`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function askSafeMedicationAdvisor(patientCode, payload) {
  const res = await fetch(
    `${API_BASE}/medical-history/patients/${encodeURIComponent(patientCode)}/safe-medication-advisor`,
    {
      method: 'POST',
      headers: rbacHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    }
  );
  return handleResponse(res);
}

export async function fetchMyInsurancePolicies() {
  const res = await fetch(`${API_BASE}/insurance/my`, {
    headers: rbacHeaders(),
  });
  return handleResponse(res);
}

export async function fetchPatientInsurancePolicies(patientCode) {
  const res = await fetch(
    `${API_BASE}/patients/${encodeURIComponent(patientCode)}/insurance`,
    {
      headers: rbacHeaders(),
    }
  );
  return handleResponse(res);
}

export async function submitInsurancePolicy(payload) {
  const res = await fetch(`${API_BASE}/insurance`, {
    method: 'POST',
    headers: rbacHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function deleteInsurancePolicy(id) {
  const res = await fetch(`${API_BASE}/insurance/${id}`, {
    method: 'DELETE',
    headers: rbacHeaders(),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Failed to delete policy (${res.status})`);
  }
  return true;
}
