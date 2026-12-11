'use client';

import React, { useState } from 'react';
import { CheckCircle2, Send } from 'lucide-react';
import { PublicHeader, PublicFooter } from '@/components/public/PublicShell';
import { getApiBaseUrl, fetchWithTimeout } from '@/lib/api-config';

export default function RequestDemoPage() {
  const [fullName, setFullName] = useState('');
  const [workEmail, setWorkEmail] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [facilityType, setFacilityType] = useState('HOSPITAL');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [website, setWebsite] = useState(''); // Honeypot
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [referenceId, setReferenceId] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!consentAccepted) {
      setError('Please accept the contact consent checkbox to proceed.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetchWithTimeout(
        `${getApiBaseUrl()}/public/demo-enquiry`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fullName,
            workEmail,
            organizationName,
            facilityType,
            phone,
            message,
            consentAccepted,
            website,
          }),
        },
        8000,
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || 'Unable to submit demo request.');
      }
      setReferenceId(data.referenceId || 'SUBMITTED');
    } catch (err: any) {
      setError(err?.message || 'Unable to submit demo request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <PublicHeader />
      <main className="flex-1 max-w-2xl mx-auto w-full px-4 sm:px-6 py-14">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">Book a MediNexa Demo</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Tell us about your clinic or hospital so we can schedule a tailored walkthrough.
            </p>
          </div>

          {referenceId ? (
            <div className="p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" /> Demo Request Received
              </div>
              <p className="text-xs text-emerald-700 dark:text-emerald-300">
                Reference ID: <span className="font-mono font-bold">{referenceId}</span>
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              {/* Honeypot field hidden from human users */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="website">Website</label>
                <input id="website" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="fullName" className="block text-xs font-semibold mb-1">Full Name *</label>
                  <input id="fullName" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </div>
                <div>
                  <label htmlFor="workEmail" className="block text-xs font-semibold mb-1">Work Email *</label>
                  <input id="workEmail" type="email" required value={workEmail} onChange={(e) => setWorkEmail(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="organizationName" className="block text-xs font-semibold mb-1">Hospital or Clinic Name *</label>
                  <input id="organizationName" required value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </div>
                <div>
                  <label htmlFor="facilityType" className="block text-xs font-semibold mb-1">Facility Type</label>
                  <select id="facilityType" value={facilityType} onChange={(e) => setFacilityType(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                    <option value="HOSPITAL">Small / Medium Hospital</option>
                    <option value="CLINIC">Outpatient Clinic</option>
                    <option value="DIAGNOSTIC">Diagnostic Center</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="phone" className="block text-xs font-semibold mb-1">Phone (Optional)</label>
                <input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </div>

              <div>
                <label htmlFor="message" className="block text-xs font-semibold mb-1">Workflow Priorities (Optional)</label>
                <textarea id="message" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input type="checkbox" checked={consentAccepted} onChange={(e) => setConsentAccepted(e.target.checked)} className="mt-0.5" />
                <span>I consent to MediNexa storing my contact details solely to respond to this product demonstration enquiry.</span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold transition"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Submitting...' : 'Submit Demo Enquiry'}
              </button>
            </form>
          )}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
