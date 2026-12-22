// src/pages/PayoutsPage.jsx
// Manual payout tracking (Option B).
//
// No money moves automatically here. The founder reviews what each handyman
// is owed for completed bookings, sends the transfer manually outside the
// app (Recurrente's own transfer tools, direct bank transfer, etc.), then
// marks the relevant bookings as paid so they drop off this list.
//
// Two tabs: "Pending" (what's currently owed, grouped by handyman, with
// bank details alongside so the transfer can be sent without a second
// lookup) and "History" (already-paid bookings, for record-keeping).
// Each booking links to the technician's completion report (migration 020:
// description + photos) so the work can be checked before paying.
// A charged late-cancellation fee (migration 023) is listed too, for the
// technician's share (Q42.50); it has no report.

import { useEffect, useState } from 'react';
import Layout from '../components/Layout.jsx';
import CompletionReportModal from '../components/CompletionReportModal.jsx';
import {
  fetchPendingPayouts, markPayoutsPaid, fetchPayoutHistory, fetchFailedCancellationFees,
} from '../services/api.js';
import { formatPrice } from '../utils/formatters.js';
import { useAdminAuth } from '../context/AuthContext.jsx';

const ACCOUNT_TYPE_LABELS = {
  monetaria: 'Monetaria (checking)',
  ahorro:    'Ahorro (savings)',
};

// Same rule as the backend and mark_payouts_paid() (migration 018).
const isValidReference = (value) => {
  const length = (value || '').trim().length;
  return length >= 4 && length <= 40;
};

const formatDate = (iso) => {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IE', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
};

export default function PayoutsPage() {
  const { logout } = useAdminAuth();

  const [tab, setTab] = useState('pending'); // 'pending' | 'history' | 'fees'

  const [payouts, setPayouts] = useState([]);
  const [history, setHistory] = useState([]);
  const [fees, setFees] = useState([]); // 023: late-cancellation fees not charged
  const [selected, setSelected] = useState({}); // { [handymanId]: Set<bookingId> }
  const [references, setReferences] = useState({}); // { [handymanId]: transfer reference typed }

  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [marking, setMarking] = useState(null); // handymanId currently being submitted
  const [message, setMessage] = useState(null);
  // Mark-paid errors are shown inside the technician's card (the top banner
  // is off-screen when the card is further down the page).
  const [cardError, setCardError] = useState(null); // { handymanId, text }
  const [reportFor, setReportFor] = useState(null); // { bookingId, handymanName } whose report is open

  useEffect(() => {
    setLoading(true);
    setError(null);
    setMessage(null);

    const request = tab === 'pending'
      ? fetchPendingPayouts().then(({ payouts: data }) => setPayouts(data || []))
      : tab === 'history'
        ? fetchPayoutHistory().then(({ history: data }) => setHistory(data || []))
        : fetchFailedCancellationFees().then(({ fees: data }) => setFees(data || []));

    request
      .catch((err) => {
        if (err.status === 401) logout();
        else setError(err.message || 'Failed to load payouts.');
      })
      .finally(() => setLoading(false));

  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Selection helpers ────────────────────────────────────────────────────
  const toggleBooking = (handymanId, bookingId) => {
    setSelected((prev) => {
      const next = new Set(prev[handymanId] || []);
      if (next.has(bookingId)) next.delete(bookingId);
      else next.add(bookingId);
      return { ...prev, [handymanId]: next };
    });
  };

  const toggleSelectAll = (handymanId, bookingIds) => {
    setSelected((prev) => {
      const current = prev[handymanId] || new Set();
      const allSelected = bookingIds.length > 0 && bookingIds.every((id) => current.has(id));
      return { ...prev, [handymanId]: allSelected ? new Set() : new Set(bookingIds) };
    });
  };

  // ── Mark as paid ──────────────────────────────────────────────────────────
  const handleMarkPaid = async (handymanId) => {
    const bookingIds = Array.from(selected[handymanId] || []);
    const reference = (references[handymanId] || '').trim();
    if (bookingIds.length === 0 || !isValidReference(reference) || marking) return;

    const payout = payouts.find((p) => p.handymanId === handymanId);
    const amount = (payout?.bookings || [])
      .filter((b) => bookingIds.includes(b.id))
      .reduce((sum, b) => sum + parseFloat(b.subtotal), 0);

    // Complaints policy: warn (never block) before paying a job whose 7-day
    // complaint window is still open or that has an unresolved complaint.
    const selectedRows = (payout?.bookings || []).filter((b) => bookingIds.includes(b.id));
    const openWindow = selectedRows.filter((b) => b.complaint?.state === 'window_open').length;
    const activeComplaints = selectedRows.filter((b) => b.complaint?.state === 'active').length;
    if (openWindow > 0 || activeComplaints > 0) {
      const lines = [];
      if (activeComplaints > 0) {
        lines.push(`• ${activeComplaints} with an ACTIVE complaint (Queja activa, not resolved yet)`);
      }
      if (openWindow > 0) {
        lines.push(`• ${openWindow} still inside the 7-day complaint window (En plazo de queja)`);
      }
      if (!window.confirm(
        `Warning: of the selected bookings,\n${lines.join('\n')}\n\n` +
        'The complaints policy lets YoArreglo hold the payout until the 7 days pass and any complaint is resolved. ' +
        'Pay anyway?'
      )) return;
    }

    if (!window.confirm(
      `Mark ${bookingIds.length} booking${bookingIds.length === 1 ? '' : 's'} as paid to ${payout?.handymanName || 'this handyman'}?\n\n` +
      `Amount: ${formatPrice(amount)}\nTransfer reference: ${reference}\n\n` +
      'Only confirm once the bank transfer has been sent. The technician gets a push notification.'
    )) return;

    setMarking(handymanId);
    setMessage(null);
    setCardError(null);
    try {
      await markPayoutsPaid(handymanId, bookingIds, reference);

      // Remove the now-paid bookings locally; drop the handyman group
      // entirely once nothing pending remains for them.
      setPayouts((prev) => prev
        .map((p) => {
          if (p.handymanId !== handymanId) return p;
          const remaining = p.bookings.filter((b) => !bookingIds.includes(b.id));
          const paidAmount = p.bookings
            .filter((b) => bookingIds.includes(b.id))
            .reduce((sum, b) => sum + parseFloat(b.subtotal), 0);
          return {
            ...p,
            bookings: remaining,
            bookingCount: remaining.length,
            totalOwed: p.totalOwed - paidAmount,
          };
        })
        .filter((p) => p.bookings.length > 0));

      setSelected((prev) => {
        const next = { ...prev };
        delete next[handymanId];
        return next;
      });
      setReferences((prev) => {
        const next = { ...prev };
        delete next[handymanId];
        return next;
      });

      setMessage(`Marked ${bookingIds.length} booking${bookingIds.length === 1 ? '' : 's'} as paid (reference ${reference}).`);
      // The card may have disappeared (nothing left to pay), so bring the
      // success banner into view.
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      if (err.status === 401) logout();
      else setCardError({ handymanId, text: err.message || 'Could not mark as paid.' });
    } finally {
      setMarking(null);
    }
  };

  return (
    <Layout>
      <div className="max-w-4xl mx-auto px-6 py-8">

        {/* Page header */}
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">Payouts</h1>
          <p className="text-sm text-gray-500 mt-1">
            Track what every handyman is owed and mark bookings as paid once you've sent the transfer.
          </p>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 border-b border-gray-200">
          {[
            { key: 'pending', label: 'Pending' },
            { key: 'history', label: 'History' },
            { key: 'fees',    label: 'Failed fees' },
          ].map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
                tab === key
                  ? 'border-primary-600 text-primary-700'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Result message */}
        {message && (
          <div className={`rounded-xl p-4 mb-6 text-sm font-medium border ${
            message.startsWith('Error')
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-green-50 border-green-200 text-green-700'
          }`}>
            {message}
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-20">
            <div className="w-7 h-7 border-3 border-primary-600 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-sm text-red-700">
            <p className="font-semibold mb-1">Could not load payouts</p>
            <p>{error}</p>
          </div>
        )}

        {/* Pending tab */}
        {!loading && !error && tab === 'pending' && (
          payouts.length === 0 ? (
            <EmptyState message="No pending payouts. Every completed booking has been paid out." />
          ) : (
            <div className="space-y-4">
              {payouts.map((payout) => (
                <PayoutGroupCard
                  key={payout.handymanId}
                  payout={payout}
                  selectedIds={selected[payout.handymanId] || new Set()}
                  reference={references[payout.handymanId] || ''}
                  onReferenceChange={(value) => {
                    setReferences((prev) => ({ ...prev, [payout.handymanId]: value }));
                    if (cardError?.handymanId === payout.handymanId) setCardError(null);
                  }}
                  error={cardError?.handymanId === payout.handymanId ? cardError.text : null}
                  onToggleBooking={toggleBooking}
                  onToggleSelectAll={toggleSelectAll}
                  onMarkPaid={handleMarkPaid}
                  onViewReport={(bookingId) => setReportFor({ bookingId, handymanName: payout.handymanName })}
                  marking={marking === payout.handymanId}
                />
              ))}
            </div>
          )
        )}

        {/* History tab */}
        {!loading && !error && tab === 'history' && (
          history.length === 0 ? (
            <EmptyState message="No payouts have been marked as paid yet." />
          ) : (
            <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    <th className="px-5 py-3">Handyman</th>
                    <th className="px-5 py-3">Amount</th>
                    <th className="px-5 py-3">Paid on</th>
                    <th className="px-5 py-3">Reference</th>
                    <th className="px-5 py-3">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {history.map((booking) => (
                    <tr key={booking.id}>
                      <td className="px-5 py-3.5 text-gray-900 font-medium">
                        {booking.handyman?.profile?.full_name || 'Unknown'}
                      </td>
                      <td className="px-5 py-3.5 text-gray-700">{formatPrice(booking.subtotal)}</td>
                      <td className="px-5 py-3.5 text-gray-500">{formatDate(booking.payout_sent_at)}</td>
                      <td className="px-5 py-3.5 text-gray-700 font-mono text-xs">
                        {normalizeTransfer(booking.transfer)?.reference || '—'}
                      </td>
                      <td className="px-5 py-3.5">
                        {booking.kind === 'cancellation_fee' ? (
                          <span className="text-xs text-gray-500">Late cancellation fee</span>
                        ) : normalizeTransfer(booking.report) ? (
                          <button
                            onClick={() => setReportFor({
                              bookingId: booking.id,
                              handymanName: booking.handyman?.profile?.full_name,
                            })}
                            className="text-xs font-semibold text-primary-700 hover:text-primary-800 hover:underline"
                          >
                            View evidence
                          </button>
                        ) : (
                          <span className="text-xs text-gray-400">No report</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {/* Failed late-cancellation fees (023) */}
        {!loading && !error && tab === 'fees' && (
          fees.length === 0 ? (
            <EmptyState message="No failed cancellation fees. Every late-cancellation fee was charged." />
          ) : (
            <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
              <p className="px-5 py-3 text-xs text-gray-500 bg-gray-50 border-b border-gray-200">
                The Q50 fee could not be charged to the customer's card. The booking is cancelled and the
                technician is not paid for these. Follow up with the customer by hand. Before charging again,
                check Recurrente for a payment named "Cargo por cancelación #&lt;booking&gt;".
              </p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-200 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    <th className="px-5 py-3">Customer</th>
                    <th className="px-5 py-3">Technician</th>
                    <th className="px-5 py-3">Cancelled</th>
                    <th className="px-5 py-3">Booking</th>
                    <th className="px-5 py-3">Status / reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {fees.map((fee) => {
                    const customer = normalizeTransfer(fee.customer);
                    const technician = normalizeTransfer(fee.handyman);
                    const failed = fee.cancellation_fee_status === 'failed';
                    return (
                      <tr key={fee.id}>
                        <td className="px-5 py-3.5 text-gray-900">
                          <p className="font-medium">{customer?.full_name || 'Unknown'}</p>
                          <p className="text-xs text-gray-500">{customer?.phone || 'No phone'}</p>
                        </td>
                        <td className="px-5 py-3.5 text-gray-700">{technician?.profile?.full_name || 'Unknown'}</td>
                        <td className="px-5 py-3.5 text-gray-500">{formatDate(fee.cancelled_at)}</td>
                        <td className="px-5 py-3.5 text-gray-700 font-mono text-xs">
                          #{fee.id.substring(0, 8).toUpperCase()}
                        </td>
                        <td className="px-5 py-3.5 text-xs">
                          <p className={`font-semibold ${failed ? 'text-red-700' : 'text-amber-700'}`}>
                            {failed ? 'Failed' : 'Still processing'} · {formatPrice(fee.cancellation_fee)}
                          </p>
                          <p className="text-gray-500">{fee.cancellation_fee_failure_reason || '—'}</p>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

      </div>

      {reportFor && (
        <CompletionReportModal
          bookingId={reportFor.bookingId}
          handymanName={reportFor.handymanName}
          onClose={() => setReportFor(null)}
          onUnauthorized={logout}
        />
      )}
    </Layout>
  );
}

// PostgREST may return an embed (transfer, report) as an object or a one-element array.
function normalizeTransfer(transfer) {
  if (Array.isArray(transfer)) return transfer[0] || null;
  return transfer || null;
}

// ── EmptyState sub-component ────────────────────────────────────────────────

function EmptyState({ message }) {
  return (
    <div className="text-center py-20">
      <div className="w-14 h-14 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
        <svg className="w-7 h-7 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
            d="M17 9V7a4 4 0 00-8 0v2M5 9h14l-1 11H6L5 9z" />
        </svg>
      </div>
      <p className="text-sm font-medium text-gray-500">{message}</p>
    </div>
  );
}

// ── ComplaintBadge sub-component ────────────────────────────────────────────
// Complaints policy state of a completed job (backend: complaint.state):
//   window_open → the customer can still report (7 days after completion)
//   active      → a complaint was filed and has no resolution yet
//   resolved    → complaint_resolution was filled in (shown on hover + inline)

const COMPLAINT_BADGES = {
  window_open: { label: 'En plazo de queja', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  active:      { label: 'Queja activa',      className: 'bg-red-50 text-red-700 border-red-200' },
  resolved:    { label: 'Queja resuelta',    className: 'bg-gray-50 text-gray-600 border-gray-200' },
};

function ComplaintBadge({ complaint }) {
  const badge = complaint?.state && COMPLAINT_BADGES[complaint.state];
  if (!badge) return null;

  const title = complaint.state === 'window_open' && complaint.windowEndsAt
    ? `The customer can report until ${new Date(complaint.windowEndsAt).toLocaleString()}`
    : complaint.state === 'resolved' ? complaint.resolution || '' : 'Not resolved yet';

  return (
    <span
      title={title}
      className={`ml-2 inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium ${badge.className}`}
    >
      {badge.label}
      {complaint.state === 'resolved' && complaint.resolution && (
        <span className="ml-1 font-normal truncate max-w-[220px]">: {complaint.resolution}</span>
      )}
    </span>
  );
}

// ── PayoutGroupCard sub-component ───────────────────────────────────────────
// One handyman's pending payout: totals, bank details for the transfer,
// and a checklist of bookings to select before marking paid.

function PayoutGroupCard({
  payout, selectedIds, reference, onReferenceChange, error,
  onToggleBooking, onToggleSelectAll, onMarkPaid, onViewReport, marking,
}) {
  const { handymanId, handymanName, bankDetails, totalOwed, bookingCount, bookings } = payout;
  const bookingIds = bookings.map((b) => b.id);
  const allSelected = bookingIds.length > 0 && bookingIds.every((id) => selectedIds.has(id));
  const hasSelection = selectedIds.size > 0;
  const referenceOk = isValidReference(reference);
  const inputId = `transfer-ref-${handymanId}`;

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-6">

      {/* Header: name + totals */}
      <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
        <div>
          <h2 className="text-base font-bold text-gray-900">{handymanName}</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            {bookingCount} {bookingCount === 1 ? 'booking' : 'bookings'} pending payout
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-gray-400">Total owed</p>
          <p className="text-lg font-bold text-gray-900">{formatPrice(totalOwed)}</p>
        </div>
      </div>

      {/* Bank details */}
      {bankDetails ? (
        <div className="bg-gray-50 border border-gray-100 rounded-xl p-4 mb-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <p className="text-xs text-gray-400">Bank</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">{bankDetails.bank_name}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400">Account type</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">
              {ACCOUNT_TYPE_LABELS[bankDetails.account_type] || bankDetails.account_type}
            </p>
          </div>
          <div>
            <p className="text-xs text-gray-400">Account number</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">{bankDetails.account_number}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400">Account holder</p>
            <p className="text-sm font-medium text-gray-900 mt-0.5">{bankDetails.account_holder_name}</p>
          </div>
        </div>
      ) : (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4 text-sm text-amber-700">
          No bank details on file yet — the handyman hasn't added them from the mobile app.
        </div>
      )}

      {/* Booking checklist */}
      <div className="border border-gray-100 rounded-xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-2.5 bg-gray-50 border-b border-gray-100">
          <input
            type="checkbox"
            checked={allSelected}
            onChange={() => onToggleSelectAll(handymanId, bookingIds)}
            className="w-4 h-4 rounded accent-primary-600"
          />
          <span className="text-xs font-medium text-gray-500">Select all</span>
        </div>
        <div className="divide-y divide-gray-100">
          {bookings.map((booking) => (
            <label
              key={booking.id}
              className="flex items-center gap-3 px-4 py-2.5 text-sm cursor-pointer hover:bg-gray-50"
            >
              <input
                type="checkbox"
                checked={selectedIds.has(booking.id)}
                onChange={() => onToggleBooking(handymanId, booking.id)}
                className="w-4 h-4 rounded accent-primary-600"
              />
              {booking.kind === 'cancellation_fee' ? (
                // 023: the technician's share (85%) of a Q50 late-cancellation fee.
                <span className="flex-1 text-gray-500">
                  Late cancellation {formatDate(booking.completedAt)}
                  <span className="ml-2 text-xs text-gray-400">(fee share, no job done)</span>
                </span>
              ) : (
                <span className="flex-1 text-gray-500">
                  Completed {formatDate(booking.completedAt)}
                  <ComplaintBadge complaint={booking.complaint} />
                </span>
              )}
              {booking.kind === 'cancellation_fee' ? null : booking.hasReport ? (
                <button
                  type="button"
                  onClick={(e) => {
                    // Inside the row's <label>: don't toggle the checkbox.
                    e.preventDefault();
                    e.stopPropagation();
                    onViewReport(booking.id);
                  }}
                  className="text-xs font-semibold text-primary-700 hover:text-primary-800 hover:underline"
                >
                  View evidence
                </button>
              ) : (
                <span className="text-xs text-gray-400">No report</span>
              )}
              <span className="font-medium text-gray-900 w-24 text-right">{formatPrice(booking.subtotal)}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Mark-paid error for this technician */}
      {error && (
        <div role="alert" className="mt-4 rounded-lg p-3 text-sm font-medium bg-red-50 border border-red-200 text-red-700">
          {error}
        </div>
      )}

      {/* Transfer reference (required) + Mark as paid */}
      <div className="flex items-end justify-between gap-3 flex-wrap mt-4">
        <div className="flex-1 min-w-[220px]">
          <label htmlFor={inputId} className="block text-xs font-medium text-gray-500 mb-1">
            Transfer reference / receipt no. <span className="text-red-500">*</span>
          </label>
          <input
            id={inputId}
            type="text"
            value={reference}
            maxLength={40}
            autoComplete="off"
            disabled={marking}
            onChange={(e) => onReferenceChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && hasSelection && referenceOk && !marking) onMarkPaid(handymanId);
            }}
            placeholder="From the bank transfer receipt"
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg
                       focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
          />
          <p className="text-xs text-gray-400 mt-1">
            Required, 4–40 characters. Admin-only — never shown to the technician.
          </p>
        </div>
        <button
          onClick={() => onMarkPaid(handymanId)}
          disabled={!hasSelection || !referenceOk || marking}
          title={!referenceOk ? 'Enter the transfer reference first' : undefined}
          className="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white text-sm font-semibold
                     rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
        >
          {marking && (
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
          )}
          Mark as paid{hasSelection ? ` (${selectedIds.size})` : ''}
        </button>
      </div>
    </div>
  );
}
