import React, { useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { AppNotification } from '../../types/erp';
import { markAllNotificationsRead, markNotificationRead } from '../../lib/erpService';
import { formatTimestampIN } from '../../lib/format';
import { StatusTag } from '../StatusIndicator';

interface NotificationsModuleProps {
  notifications: AppNotification[];
  onNavigateFromNotification: (notif: AppNotification) => void;
  onRefresh: () => Promise<void>;
}

export const NotificationsModule: React.FC<NotificationsModuleProps> = ({
  notifications,
  onNavigateFromNotification,
  onRefresh,
}) => {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busy, setBusy] = useState(false);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const visible = unreadOnly ? notifications.filter((n) => !n.isRead) : notifications;

  const handleMarkRead = async (n: AppNotification) => {
    if (!n.isRead) {
      await markNotificationRead(n.id);
      await onRefresh();
    }
    onNavigateFromNotification(n);
  };

  const handleMarkAll = async () => {
    setBusy(true);
    try {
      await markAllNotificationsRead(notifications);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Notifications Centre</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {unreadCount} unread alert(s) covering PO approvals, overdue deliveries, 3-way match exceptions, and automated low-stock reorder alerts
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setUnreadOnly((v) => !v)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border ${
              unreadOnly ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            {unreadOnly ? 'Showing Unread Only' : 'Filter Unread'}
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleMarkAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" /> Mark All Read
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
        {visible.map((n) => (
          <div
            key={n.id}
            onClick={() => handleMarkRead(n)}
            className={`p-4 flex items-start justify-between gap-4 cursor-pointer transition-colors hover:bg-slate-50 ${
              !n.isRead ? 'bg-blue-50/40' : ''
            }`}
          >
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 mt-0.5 ${
                  !n.isRead ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={`text-sm ${!n.isRead ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'}`}>
                    {n.title}
                  </p>
                  <StatusTag status={n.eventType.includes('CRITICAL') || n.eventType.includes('OVERDUE') || n.eventType.includes('MISMATCH') ? 'CRITICAL' : n.eventType.includes('LOW') ? 'LOW' : 'PENDING'} labelOverride={n.eventType.replaceAll('_', ' ')} />
                </div>
                <p className="text-xs text-slate-600 mt-1">{n.message}</p>
              </div>
            </div>
            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
              {formatTimestampIN(n.createdAt)}
            </span>
          </div>
        ))}
        {visible.length === 0 && (
          <div className="p-10 text-center text-sm text-slate-400">No notifications to display.</div>
        )}
      </div>
    </div>
  );
};
