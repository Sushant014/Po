import React, { useState } from 'react';
import { Building2, ShieldCheck, CheckCircle2, FileSpreadsheet, PackageCheck, ReceiptText } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

interface LoginViewProps {
  externalError?: string;
  signedInEmail?: string;
  onSignOut?: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  externalError,
  signedInEmail,
  onSignOut,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete sign-in.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const displayError = error || externalError;

  return (
    <div className="min-h-screen bg-[#F4F6F9] flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-[46%] bg-[#0F172A] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-semibold tracking-wide text-white">BharatiRetail</p>
              <p className="text-xs text-slate-400">Enterprise Procurement ERP</p>
            </div>
          </div>

          <div className="mt-14 max-w-md">
            <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight text-white leading-tight">
              Retail Purchase Order & Supply Chain Control
            </h1>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed">
              Unified procurement workspace for Indian multi-store retail chains and distribution centres. Manage GST-compliant purchase orders, multi-level approvals, delivery tracking, GRN verification, automated reorder monitoring, supplier portal collaboration, and 3-way invoice matching.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg">
            {[
              { icon: ShieldCheck, title: 'Multi-Level PO Approvals', desc: 'L1 Manager to Final Approval with immutable audit history' },
              { icon: FileSpreadsheet, title: 'PO Tracking Register', desc: 'Real-time plant & vendor delivery schedule monitoring' },
              { icon: PackageCheck, title: 'GRN & Auto-Reorder Monitor', desc: 'QC-verified stock credits with reorder alerts & PO drafts' },
              { icon: ReceiptText, title: 'Vendor Portal & 3-Way Match', desc: 'Role-scoped supplier PO access, delivery updates & billing' },
            ].map((item) => (
              <div key={item.title} className="bg-slate-800/60 border border-slate-700/80 rounded-lg p-3.5">
                <item.icon className="w-4 h-4 text-blue-400 mb-2" />
                <p className="text-xs font-semibold text-white">{item.title}</p>
                <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="mt-10 text-xs text-slate-500">
          Independent retail procurement management platform · INR (₹) & Indian GST ready
        </p>
      </div>

      {/* Right Sign-In Panel */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-14">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-sm p-8">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">Sign in to Procurement ERP</h2>
            <p className="text-sm text-slate-500 mt-1.5">
              Sign in with Google for internal ERP access or registered Vendor Portal supplier login.
            </p>
          </div>

          {displayError && (
            <div className="mt-5 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 space-y-2">
              <p className="break-words">{displayError}</p>
              {signedInEmail && onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="text-xs font-medium text-red-800 underline hover:text-red-900"
                >
                  Sign out ({signedInEmail}) and try another account
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={loading}
            className="mt-6 w-full inline-flex items-center justify-center gap-3 px-4 py-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.48-1.72 4.35-5.27 4.35-3.17 0-5.76-2.62-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.1 14.69 3.1 12.17 3.1 7.1 3.1 3 7.2 3 12.5s4.1 9.4 9.17 9.4c5.29 0 8.8-3.72 8.8-8.95 0-.6-.06-1.06-.15-1.85z"
              />
            </svg>
            {loading ? 'Signing in...' : 'Continue with Google'}
          </button>

          <div className="mt-7 pt-6 border-t border-slate-200">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              Supported Enterprise & Supplier Roles
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
              {[
                'Super Admin',
                'Purchase Manager',
                'Purchase Executive',
                'Store Manager',
                'Warehouse Manager',
                'Accounts Department',
                'Vendor Portal (Suppliers)',
              ].map((role) => (
                <div key={role} className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{role}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
