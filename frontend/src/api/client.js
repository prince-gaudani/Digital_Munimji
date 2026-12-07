import axios from 'axios';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function extractApiError(error, fallback = 'કંઈક ભૂલ થઈ છે. ફરી પ્રયાસ કરો.') {
  const data = error?.response?.data;
  if (!data) {
    if (error?.message === 'Network Error') {
      return 'સર્વર સાથે કનેક્ટ થઈ શક્યું નથી (http://127.0.0.1:8000/).';
    }
    return error?.message || fallback;
  }
  if (typeof data === 'string') return data;
  if (data.detail) return data.detail;

  const messages = [];
  for (const [key, val] of Object.entries(data)) {
    if (Array.isArray(val)) {
      messages.push(val.join(', '));
    } else if (typeof val === 'string') {
      messages.push(val);
    } else if (val && typeof val === 'object') {
      messages.push(`${key}: ${JSON.stringify(val)}`);
    }
  }
  return messages.length > 0 ? messages.join(' | ') : fallback;
}

export default apiClient;
