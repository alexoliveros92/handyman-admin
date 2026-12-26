// src/pages/TechnicianLeadsPage.jsx
// "Técnicos interesados" — people who left their details on
// yoarreglo.app/tecnicos (migration 027). Read-only: they have no account
// until they register in the app and show up under Pending.

import { useEffect, useState } from 'react';
import Layout from '../components/Layout.jsx';
import MunicipioFilter from '../components/MunicipioFilter.jsx';
import { fetchTechnicianLeads } from '../services/api.js';
import { useAdminAuth } from '../context/AuthContext.jsx';
import { CATEGORY_LABELS } from '../utils/formatters.js';

// Values saved by the website form (LEAD_EXPERIENCE in handyman-backend).
const EXPERIENCE_LABELS = {
  under_1:   'Menos de 1 año',
  '1_to_3':  '1 a 3 años',
  '4_to_10': '4 a 10 años',
  over_10:   'Más de 10 años',
};

// Lower case and without accents, so "coban" finds "Cobán".
const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const formatDate = (iso) =>
  new Date(iso).toLocaleString('es-GT', {
    timeZone: 'America/Guatemala', dateStyle: 'medium', timeStyle: 'short',
  });

export default function TechnicianLeadsPage() {
  const { logout } = useAdminAuth();

  const [leads, setLeads]     = useState([]);
  const [total, setTotal]     = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [trade, setTrade]     = useState('all');
  const [search, setSearch]   = useState('');
  const [municipio, setMunicipio] = useState(null); // null = all

  useEffect(() => {
    fetchTechnicianLeads()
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

  const query = plain(search.trim());
  // The municipio counts follow the trade: "how many plumbers in Mixco".
  const inTrade = trade === 'all' ? leads : leads.filter((lead) => lead.trades.includes(trade));
  const visible = inTrade.filter((lead) =>
    (municipio === null || lead.municipio === municipio) &&
    plain(`${lead.full_name} ${lead.municipio} ${lead.email} ${lead.phone}`).includes(query)
  );

  const filters = [
    { id: 'all', label: 'Todos', count: leads.length },
    ...Object.entries(CATEGORY_LABELS).map(([id, label]) => ({
      id, label, count: leads.filter((lead) => lead.trades.includes(id)).length,
    })),
  ];

  return (
    <Layout>
      <div className="max-w-7xl mx-auto px-6 py-8">

        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Técnicos interesados</h1>
          <p className="text-sm text-gray-500 mt-1">
            Personas que dejaron sus datos en yoarreglo.app/tecnicos. Todavía no tienen cuenta en la app.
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
            <div className="flex flex-wrap items-center gap-2 mb-4">
              {filters.map(({ id, label, count }) => (
                <button
                  key={id}
                  onClick={() => { setTrade(id); setMunicipio(null); }}
                  aria-pressed={trade === id}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                    trade === id
                      ? 'bg-primary-50 text-primary-700 border-primary-200'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {label} <span className="text-xs opacity-70">{count}</span>
                </button>
              ))}
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar nombre, municipio, correo…"
                aria-label="Buscar"
                className="ml-auto w-72 px-3 py-1.5 rounded-lg text-sm border border-gray-200 bg-white"
              />
            </div>

            {total > leads.length && (
              <p className="text-sm text-amber-700 mb-3">
                Se muestran los {leads.length} más recientes de {total}.
              </p>
            )}

            <div className="flex gap-6 items-start">
              <div className="w-56 flex-shrink-0">
                <MunicipioFilter leads={inTrade} value={municipio} onChange={setMunicipio} />
              </div>

              <div className="flex-1 min-w-0 bg-white border border-gray-200 rounded-xl overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
                    <tr>
                      {['Nombre', 'Contacto', 'Oficios', 'Municipio', 'Experiencia', 'Fecha'].map((title) => (
                        <th key={title} className="px-4 py-3 font-semibold">{title}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {visible.map((lead) => (
                      <tr key={lead.id} className="align-top">
                        <td className="px-4 py-3 font-medium text-gray-900">{lead.full_name}</td>
                        <td className="px-4 py-3">
                          <a
                            href={`https://wa.me/502${lead.phone}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary-700 hover:underline whitespace-nowrap"
                          >
                            WhatsApp {lead.phone.slice(0, 4)} {lead.phone.slice(4)}
                          </a>
                          <a href={`mailto:${lead.email}`} className="block text-gray-500 hover:underline">
                            {lead.email}
                          </a>
                          {!lead.confirmation_sent_at && (
                            <span className="text-xs text-amber-700">Sin correo de confirmación</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-gray-700">
                          {lead.trades.map((id) => CATEGORY_LABELS[id] || id).join(', ')}
                        </td>
                        <td className="px-4 py-3 text-gray-700">{lead.municipio}</td>
                        <td className="px-4 py-3 text-gray-700 whitespace-nowrap">
                          {EXPERIENCE_LABELS[lead.experience] || lead.experience}
                        </td>
                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{formatDate(lead.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {visible.length === 0 && (
                  <p className="text-center py-10 text-sm text-gray-500">Ningún técnico coincide con el filtro.</p>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}
