// src/components/CompletionReportModal.jsx
// Job evidence: the initial "before" report (migration 030) and the completion
// report (020), each a description + photos sent by the technician, so the
// admin can check the work before paying. Photos live in a private bucket; the backend returns signed
// URLs valid for 1 hour (reopen the modal to refresh them).

import { useEffect, useState } from 'react';
import { fetchCompletionReport } from '../services/api.js';

const formatDateTime = (iso) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IE', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
};

function ReportSection({ title, report, emptyText }) {
  return (
    <section className="mb-6">
      <div className="flex items-baseline justify-between gap-4 mb-2">
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
        {report && (
          <span className="text-xs text-gray-500">
            Sent {formatDateTime(report.createdAt)}
            {report.updatedAt && report.updatedAt !== report.createdAt
              ? ` · resent ${formatDateTime(report.updatedAt)}` : ''}
          </span>
        )}
      </div>
      {!report ? (
        <p className="text-sm text-gray-400">{emptyText}</p>
      ) : (
        <>
          <p className="text-sm text-gray-800 whitespace-pre-wrap bg-gray-50 border border-gray-100 rounded-xl p-4 mb-3">
            {report.description}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {report.photoUrls.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer" title="Open full size">
                <img
                  src={url}
                  alt={`${title} photo ${i + 1}`}
                  className="w-full aspect-square object-cover rounded-xl border border-gray-200 hover:opacity-90"
                />
              </a>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export default function CompletionReportModal({ bookingId, handymanName, onClose, onUnauthorized }) {
  const [report, setReport] = useState(null);
  const [initialReport, setInitialReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    fetchCompletionReport(bookingId)
      .then((data) => {
        if (!active) return;
        setInitialReport(data.initialReport ?? null);
        setReport(data.report);
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 401) onUnauthorized?.();
        else if (err.status === 404) setError('This booking has no completion report (completed before reports existed).');
        else setError(err.message || 'Could not load the report.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [bookingId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />

      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Job evidence</h2>
            <p className="text-sm text-gray-500 mt-0.5">
              {handymanName ? `${handymanName} · ` : ''}Booking #{bookingId.slice(0, 8).toUpperCase()}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="text-gray-400 hover:text-gray-600 text-2xl leading-none px-1"
          >
            ×
          </button>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-12">
            <div className="w-7 h-7 border-3 border-primary-600 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {!loading && error && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-700">
            {error}
          </div>
        )}

        {!loading && report && (
          <>
            <ReportSection title="Before" report={initialReport} emptyText="No initial report (diagnostic visit, or a job from before initial reports existed)." />
            <ReportSection title="After" report={report} />
            <p className="text-xs text-gray-400">
              Times are when each report was sent. Click a photo to open it full size. Links expire after 1 hour.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
