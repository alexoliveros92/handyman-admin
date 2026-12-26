// src/components/MunicipioFilter.jsx
// "Por municipio" list with the number of leads in each one, most first.
// Used by Técnicos interesados and Clientes interesados. value null = all.

const countByMunicipio = (leads) => {
  const counts = new Map();
  leads.forEach(({ municipio }) => counts.set(municipio, (counts.get(municipio) || 0) + 1));
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'));
};

export default function MunicipioFilter({ leads, value, onChange }) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-2">
      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider px-3 py-2">
        Por municipio
      </p>
      {[[null, leads.length], ...countByMunicipio(leads)].map(([name, count]) => (
        <button
          key={name ?? 'all'}
          onClick={() => onChange(name)}
          aria-pressed={value === name}
          className={`w-full flex justify-between gap-3 px-3 py-2 rounded-lg text-sm text-left ${
            value === name
              ? 'bg-primary-50 text-primary-700 font-medium'
              : 'text-gray-700 hover:bg-gray-50'
          }`}
        >
          <span>{name ?? 'Todos'}</span>
          <span className="font-semibold">{count}</span>
        </button>
      ))}
    </div>
  );
}
