// src/pages/CustomerLeadsPage.jsx
// "Clientes interesados" — people who asked on yoarreglo.app to be told when
// the app is available (migration 028). Read-only. The count per municipio
// shows where the demand is.

import { useEffect, useState } from 'react';
import Layout from '../components/Layout.jsx';
import { fetchCustomerLeads } from '../services/api.js';
import { useAdminAuth } from '../context/AuthContext.jsx';

const formatDate = (iso) =>
  new Date(iso).toLocaleString('es-GT', {
    timeZone: 'America/Guatemala', dateStyle: 'medium', timeStyle: 'short',
  });

// [[municipio, count], …], most requested first.
const countByMunicipio = (leads) => {
  const counts = new Map();
  leads.forEach(({ municipio }) => counts.set(municipio, (counts.get(municipio) || 0) + 1));
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
};

export default function CustomerLeadsPage() {
  const { logout } = useAdminAuth();

  const [leads, setLeads]         = useState([]);
  const [total, setTotal]         = useState(0);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);
  const [municipio, setMunicipio] = useState(null); // null = all

  useEffect(() => {
    fetchCustomerLeads()
      .then((data) => {
        setLeads(data.leads || []);
        setTotal(data.total || 0);
      })
      .catch((err) => {
        if (err.status === 401) logout();
        else setError(err.message || 'No se pudo cargar la lista.');
      })
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = municipio ? leads.filter((lead) => lead.municipio === municipio) : leads;
  const filters = [[null, leads.length], ...countByMunicipio(leads)];

  return (
    <Layout>
      <div className="max-w-6xl mx-auto px-6 py-8">

        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Clientes interesados</h1>
          <p className="text-sm text-gray-500 mt-1">
            Personas que pidieron en yoarreglo.app que les avisemos cuando la app esté disponible.
          </p>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="w-7 h-7 border-3 border-primary-600 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {!loading && error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-sm text-red-700">
            <p className="font-semibold mb-1">No se pudo cargar la lista</p>
            <p>{error}</p>
          </div>
        )}

        {!loading && !error && leads.length === 0 && (
          <p className="text-center py-20 text-sm font-medium text-gray-500">
            Todavía nadie ha llenado el formulario.
          </p>
        )}

        {!loading && !error && leads.length > 0 && (
          <>
            {total > leads.length && (
              <p className="text-sm text-amber-700 mb-3">
                Se muestran los {leads.length} más recientes de {total}.
              </p>
            )}

            <div className="grid grid-cols-3 gap-6 items-start">
              <div className="bg-white border border-gray-200 rounded-xl p-2">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2">
                  Por municipio
                </p>
                {filters.map(([name, count]) => (
                  <button
                    key={name ?? 'all'}
                    onClick={() => setMunicipio(name)}
                    aria-pressed={municipio === name}
                    className={`w-full flex justify-between gap-3 px-3 py-2 rounded-lg text-sm text-left ${
                      municipio === name
                        ? 'bg-primary-50 text-primary-700 font-medium'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <span>{name ?? 'Todos'}</span>
                    <span className="font-semibold">{count}</span>
                  </button>
                ))}
              </div>

              <div className="col-span-2 bg-white border border-gray-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
                    <tr>
                      {['Correo', 'Municipio', 'Fecha'].map((title) => (
                        <th key={title} className="px-4 py-3 font-semibold">{title}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {visible.map((lead) => (
                      <tr key={lead.id}>
                        <td className="px-4 py-3 text-gray-900">{lead.email}</td>
                        <td className="px-4 py-3 text-gray-700">{lead.municipio}</td>
                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{formatDate(lead.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
