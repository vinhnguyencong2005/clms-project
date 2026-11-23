import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json'
  }
});

// Attach Bearer token to outgoing requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('clms_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => Promise.reject(error));

// Handle 401 Unauthorized responses
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem('clms_token');
      localStorage.removeItem('clms_user');
      if (window.location.pathname !== '/login' && window.location.pathname !== '/register') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  login: (data) => api.post('/auth/login', data),
  register: (data) => api.post('/auth/register', data),
  getMe: () => api.get('/auth/me')
};

export const childrenAPI = {
  getAll: () => api.get('/children'),
  create: (data) => api.post('/children', data),
  update: (id, data) => api.put(`/children/${id}`, data),
  delete: (id) => api.delete(`/children/${id}`),
  simulate: (id, data) => api.post(`/children/${id}/simulate-location`, data)
};

export const geofenceAPI = {
  getAll: (childId) => api.get(`/geofences${childId ? `?childId=${childId}` : ''}`),
  create: (data) => api.post('/geofences', data),
  update: (id, data) => api.put(`/geofences/${id}`, data),
  delete: (id) => api.delete(`/geofences/${id}`)
};

export const notificationAPI = {
  getAll: (childId) => api.get(`/notifications${childId ? `?childId=${childId}` : ''}`),
  resolve: (id) => api.put(`/notifications/${id}/resolve`)
};

export default api;
