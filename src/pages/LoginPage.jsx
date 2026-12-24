// src/pages/LoginPage.jsx
// Checks the admin secret with the backend, then calls AuthContext.login()
// to store it. A wrong secret is never stored, so the dashboard never renders.

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAdminAuth } from '../context/AuthContext.jsx';
import { verifyAdminSecret } from '../services/api.js';

export default function LoginPage() {
  const { login } = useAdminAuth();
  const navigate = useNavigate();
  const [secret, setSecret] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = secret.trim();
    if (!trimmed) {
      setError('Please enter the admin secret.');
      return;
    }

    setChecking(true);
    try {
      if (!(await verifyAdminSecret(trimmed))) {
        setError('Incorrect admin secret.');
        return;
      }
      login(trimmed);
      navigate('/handymen/pending', { replace: true });
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">

        {/* Logo / brand */}
        <div className="text-center mb-8">
          <img src="/logo-horizontal.svg" alt="YoArreglo" className="h-14 w-auto mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-900">Admin</h1>
          <p className="text-sm text-gray-500 mt-1">HR & Applicant Review</p>
        </div>

        {/* Login card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Admin secret
              </label>
              <input
                type="password"
                value={secret}
                onChange={(e) => { setSecret(e.target.value); setError(''); }}
                placeholder="Enter your admin secret"
                autoFocus
                className="w-full px-3.5 py-2.5 border border-gray-300 rounded-lg text-sm
                           focus:outline-none focus:ring-2 focus:ring-primary-600 focus:border-transparent
                           placeholder:text-gray-400"
              />
            </div>

            {error && (
              <p className="text-sm text-red-600">{error}</p>
            )}

            <button
              type="submit"
              disabled={checking}
              className="w-full py-2.5 px-4 bg-primary-600 hover:bg-primary-700
                         text-white text-sm font-semibold rounded-lg
                         transition-colors duration-150 focus:outline-none
                         focus:ring-2 focus:ring-primary-600 focus:ring-offset-2
                         disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {checking ? 'Checking…' : 'Sign in'}
            </button>
          </form>
        </div>

        <p className="text-center text-xs text-gray-400 mt-6">
          This is an internal tool. Keep this URL confidential.
        </p>
      </div>
    </div>
  );
}