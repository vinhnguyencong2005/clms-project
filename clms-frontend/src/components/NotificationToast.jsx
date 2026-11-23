import React, { useState, useEffect } from 'react';
import { ShieldAlert, BatteryWarning, Bell, X, Check, Clock } from 'lucide-react';
import { notificationAPI } from '../services/api';

export default function NotificationToast({
  latestAlert,
  isOpenDrawer,
  onCloseDrawer
}) {
  const [toasts, setToasts] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(false);

  // When a new live alert arrives, append toast
  useEffect(() => {
    if (latestAlert) {
      const toastId = 'toast_' + Date.now();
      setToasts((prev) => [
        { ...latestAlert, toastId },
        ...prev.slice(0, 3) // Keep max 4 visible toasts
      ]);

      // Auto-remove toast after 9 seconds
      const timer = setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.toastId !== toastId));
      }, 9000);

      return () => clearTimeout(timer);
    }
  }, [latestAlert]);

  // Fetch full notification list when drawer is opened
  useEffect(() => {
    if (isOpenDrawer) {
      fetchNotifications();
    }
  }, [isOpenDrawer]);

  const fetchNotifications = async () => {
    try {
      setLoading(true);
      const res = await notificationAPI.getAll();
      setNotifications(res.data.notifications || []);
    } catch (err) {
      console.error('[NotificationToast] Failed to fetch alerts:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleResolve = async (id) => {
    try {
      await notificationAPI.resolve(id);
      setNotifications((prev) =>
        prev.map((n) => (n._id === id || n.id === id ? { ...n, resolved: true } : n))
      );
    } catch (err) {
      console.error('[NotificationToast] Failed to resolve alert:', err);
    }
  };

  const dismissToast = (toastId) => {
    setToasts((prev) => prev.filter((t) => t.toastId !== toastId));
  };

  return (
    <>
      {/* 1. Floating Toast Stack (Top Right) */}
      <div className="fixed top-20 right-4 z-50 flex flex-col space-y-2 pointer-events-none max-w-sm w-full">
        {toasts.map((toast) => {
          const isOutOfBounds = toast.type === 'OUT_OF_BOUNDS';
          return (
            <div
              key={toast.toastId}
              className={`pointer-events-auto p-4 rounded-xl shadow-xl border flex items-start space-x-3 transition-all transform animate-bounce-in duration-300 ${
                isOutOfBounds
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              <div
                className={`p-2 rounded-lg flex-shrink-0 ${
                  isOutOfBounds ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'
                }`}
              >
                {isOutOfBounds ? (
                  <ShieldAlert className="w-5 h-5 animate-pulse" />
                ) : (
                  <BatteryWarning className="w-5 h-5 animate-pulse" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-xs uppercase tracking-wider">
                    {isOutOfBounds ? 'Geofence Breach Alert' : 'Low Battery Warning'}
                  </h4>
                  <button
                    onClick={() => dismissToast(toast.toastId)}
                    className="text-slate-400 hover:text-slate-600 ml-2"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs mt-1 font-medium leading-relaxed">{toast.message}</p>
                <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{new Date().toLocaleTimeString()}</span>
                  {toast.battery !== undefined && (
                    <span className="font-semibold">Battery: {toast.battery}%</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 2. Slide-over Notifications History Drawer */}
      {isOpenDrawer && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
            {/* Header */}
            <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2">
                <Bell className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-base text-slate-800">Alert Notifications</h3>
              </div>
              <button
                onClick={onCloseDrawer}
                className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loading ? (
                <div className="text-center py-12 text-slate-400">Loading alerts...</div>
              ) : notifications.length === 0 ? (
                <div className="text-center py-16 text-slate-400">
                  <Bell className="w-10 h-10 mx-auto mb-2 text-slate-300" />
                  <p className="font-medium text-sm">No security alerts logged.</p>
                  <p className="text-xs mt-1">Child is safe inside designated zones.</p>
                </div>
              ) : (
                notifications.map((item) => {
                  const id = item._id || item.id;
                  const isOutOfBounds = item.type === 'OUT_OF_BOUNDS';
                  const dateStr = item.timestamp
                    ? new Date(item.timestamp * 1000).toLocaleString()
                    : new Date(item.createdAt).toLocaleString();

                  return (
                    <div
                      key={id}
                      className={`p-3.5 rounded-xl border transition-all ${
                        item.resolved
                          ? 'bg-slate-50 border-slate-200 opacity-70'
                          : isOutOfBounds
                          ? 'bg-rose-50/70 border-rose-200'
                          : 'bg-amber-50/70 border-amber-200'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-2">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              item.resolved
                                ? 'bg-slate-400'
                                : isOutOfBounds
                                ? 'bg-rose-500 animate-ping'
                                : 'bg-amber-500'
                            }`}
                          ></span>
                          <span className="font-bold text-xs text-slate-800">
                            {isOutOfBounds ? 'OUT OF BOUNDS' : 'LOW BATTERY'}
                          </span>
                        </div>
                        <div className="flex items-center text-[11px] text-slate-400 space-x-1">
                          <Clock className="w-3 h-3" />
                          <span>{dateStr}</span>
                        </div>
                      </div>

                      <p className="text-xs text-slate-700 mt-2 font-medium">{item.message}</p>

                      <div className="mt-3 flex items-center justify-between pt-2 border-t border-slate-200/50">
                        <span className="text-[11px] text-slate-500">
                          Status: {item.resolved ? 'Acknowledged' : 'Pending Action'}
                        </span>
                        {!item.resolved && (
                          <button
                            onClick={() => handleResolve(id)}
                            className="flex items-center space-x-1 text-xs font-semibold px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 shadow-sm"
                          >
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Mark Resolved</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
