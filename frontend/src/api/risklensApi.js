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

