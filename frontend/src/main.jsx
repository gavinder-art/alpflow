import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import axios from 'axios';
import './styles/app.scss';

// Configure Axios Defaults
axios.defaults.baseURL = import.meta.env.VITE_API_URL || '';
axios.defaults.withCredentials = true;

// Add Request Interceptor for Double Submit Cookie CSRF Validation
axios.interceptors.request.use(
  (config) => {
    // Retrieve __Secure-csrf token from client-side cookies
    const cookies = document.cookie.split(';').reduce((acc, cookie) => {
      const parts = cookie.trim().split('=');
      if (parts.length >= 2) {
        const key = parts[0];
        const value = parts.slice(1).join('=');
        acc[key] = decodeURIComponent(value);
      }
      return acc;
    }, {});

    const csrfToken = cookies['__Secure-csrf'];

    // Inject CSRF token to headers for state-changing requests
    if (csrfToken && ['post', 'put', 'delete', 'patch'].includes(config.method?.toLowerCase())) {
      config.headers['X-CSRF-Token'] = csrfToken;
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
