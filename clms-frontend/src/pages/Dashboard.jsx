import React, { useState, useEffect } from 'react';
import Navbar from '../components/Navbar';
import Map from '../components/Map';
import NotificationToast from '../components/NotificationToast';
import SimulatorControls from '../components/SimulatorControls';
import AddChildModal from '../components/AddChildModal';
import { childrenAPI, geofenceAPI, notificationAPI } from '../services/api';
import { getSocket } from '../services/socket';
import { playOutOfBoundsAlertSound, playLowBatterySound } from '../utils/sound';
import {
  Shield,
  ShieldAlert,
  ShieldCheck,
  Battery,
  BatteryWarning,
  Plus,
  Compass,
  Radio,
  Clock,
  Navigation
} from 'lucide-react';

export default function Dashboard() {
  const [childrenList, setChildrenList] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState(null);
  const [geofences, setGeofences] = useState([]);
  const [latestAlert, setLatestAlert] = useState(null);
  const [alertCount, setAlertCount] = useState(0);
  const [isOpenNotifications, setIsOpenNotifications] = useState(false);
  const [isOpenAddModal, setIsOpenAddModal] = useState(false);
  const [autoFollow, setAutoFollow] = useState(true);
  const [loading, setLoading] = useState(true);

  // 1. Initial Data Fetch
  useEffect(() => {
    async function initDashboard() {
      try {
        setLoading(true);
        const [childrenRes, notifRes] = await Promise.all([
          childrenAPI.getAll(),
          notificationAPI.getAll()
        ]);

        const kids = childrenRes.data.children || [];
        setChildrenList(kids);

        const unreadAlerts = (notifRes.data.notifications || []).filter((n) => !n.resolved);
        setAlertCount(unreadAlerts.length);

        if (kids.length > 0) {
          setSelectedChildId(kids[0]._id || kids[0].id);
        }
      } catch (err) {
        console.error('[Dashboard] Init failed:', err);
      } finally {
        setLoading(false);
      }
    }
    initDashboard();
  }, []);

  // 2. Fetch Geofences when selected child changes
  useEffect(() => {
    if (selectedChildId) {
      async function fetchChildGeofences() {
        try {
          const res = await geofenceAPI.getAll(selectedChildId);
          setGeofences(res.data.geofences || []);
        } catch (err) {
          console.error('[Dashboard] Failed to fetch geofences:', err);
        }
      }
      fetchChildGeofences();
    }
  }, [selectedChildId]);

  // 3. WebSocket Real-Time Event Subscriptions
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    // Handle incoming GPS telemetry
    const handleTelemetry = (data) => {
      // console.log('[Socket] Live Telemetry received:', data);
      setChildrenList((prev) =>
        prev.map((c) => {
          const cId = c._id || c.id;
          if (cId === data.childId || c.deviceId === data.deviceId) {
            return {
              ...c,
              lastLocation: data.location,
              battery: data.battery !== undefined ? data.battery : c.battery,
              status: data.status || c.status,
              lastSeen: new Date()
            };
          }
          return c;
        })
      );
    };

    // Handle high-priority Alert Events
    const handleAlert = (alertData) => {
      console.warn('[Socket] ALERT_EVENT received:', alertData);
      setLatestAlert(alertData);
      setAlertCount((count) => count + 1);

      // Play alert chime
      if (alertData.type === 'OUT_OF_BOUNDS') {
        playOutOfBoundsAlertSound();
      } else if (alertData.type === 'LOW_BATTERY') {
        playLowBatterySound();
      }

      // Update child status in list
      setChildrenList((prev) =>
        prev.map((c) => {
          const cId = c._id || c.id;
          if (cId === alertData.childId) {
            return {
              ...c,
              status: alertData.type === 'OUT_OF_BOUNDS' ? 'OUT_OF_BOUNDS' : c.status
            };
          }
          return c;
        })
      );
    };

    socket.on('DEVICE_TELEMETRY', handleTelemetry);
    socket.on('TELEMETRY_UPDATE', handleTelemetry);
    socket.on('ALERT_EVENT', handleAlert);

    return () => {
      socket.off('DEVICE_TELEMETRY', handleTelemetry);
      socket.off('TELEMETRY_UPDATE', handleTelemetry);
      socket.off('ALERT_EVENT', handleAlert);
    };
  }, []);

  const selectedChild =
    childrenList.find((c) => (c._id || c.id) === selectedChildId) || childrenList[0] || null;

  const isBreached = selectedChild?.status === 'OUT_OF_BOUNDS';
  const battery = selectedChild?.battery ?? 100;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar
        alertCount={alertCount}
        onOpenNotifications={() => setIsOpenNotifications(true)}
      />

      <NotificationToast
        latestAlert={latestAlert}
        isOpenDrawer={isOpenNotifications}
        onCloseDrawer={() => setIsOpenNotifications(false)}
      />

      <AddChildModal
        isOpen={isOpenAddModal}
        onClose={() => setIsOpenAddModal(false)}
        onChildAdded={(newKid) => {
          setChildrenList((prev) => [...prev, newKid]);
          setSelectedChildId(newKid._id || newKid.id);
        }}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Child Selector Tabs Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center space-x-2 overflow-x-auto pb-1 sm:pb-0">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mr-1">
              Children:
            </span>
            {childrenList.map((kid) => {
              const kidId = kid._id || kid.id;
              const isSelected = kidId === selectedChildId;
              const kidBreached = kid.status === 'OUT_OF_BOUNDS';
              return (
                <button
                  key={kidId}
                  onClick={() => setSelectedChildId(kidId)}
                  className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                    isSelected
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      kidBreached
                        ? 'bg-rose-400 animate-ping'
                        : isSelected
                        ? 'bg-white'
                        : 'bg-emerald-500'
                    }`}
                  ></span>
                  <span>{kid.childName}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => setIsOpenAddModal(true)}
              className="flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4 text-indigo-600" />
              <span>Link New Device</span>
            </button>
          </div>
        </div>

        {/* Selected Child Status Banner */}
        {selectedChild && (
          <div
            className={`p-4 rounded-2xl border transition-all ${
              isBreached
                ? 'bg-rose-50 border-rose-200'
                : 'bg-white border-slate-200 shadow-sm'
            }`}
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center space-x-3.5">
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-lg text-white shadow-md ${
                    isBreached ? 'bg-rose-600 shadow-rose-200' : 'bg-indigo-600 shadow-indigo-100'
                  }`}
                >
                  {selectedChild.childName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h2 className="text-lg font-bold text-slate-900">{selectedChild.childName}</h2>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                      ID: {selectedChild.deviceId}
                    </span>
                  </div>
                  <div className="flex items-center space-x-4 mt-1 text-xs text-slate-500">
                    <span className="flex items-center">
                      <Radio className="w-3.5 h-3.5 mr-1 text-indigo-500 animate-pulse" />
                      Live GPS Tracking
                    </span>
                    <span className="flex items-center">
                      <Clock className="w-3.5 h-3.5 mr-1" />
                      {new Date(selectedChild.lastLocation?.timestamp * 1000 || selectedChild.lastSeen).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Status Badges & Battery Bar */}
              <div className="flex items-center space-x-4 flex-wrap">
                {/* Geofence Status Badge */}
                <div
                  className={`flex items-center space-x-2 px-3 py-1.5 rounded-xl text-xs font-bold ${
                    isBreached
                      ? 'bg-rose-600 text-white animate-pulse shadow-md shadow-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {isBreached ? <ShieldAlert className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
                  <span>{isBreached ? 'BREACH: OUT OF BOUNDS' : 'SAFE INSIDE ZONE'}</span>
                </div>

                {/* Battery Status */}
                <div className="flex items-center space-x-2 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold">
                  {battery < 20 ? (
                    <BatteryWarning className="w-4 h-4 text-rose-500 animate-bounce" />
                  ) : (
                    <Battery className="w-4 h-4 text-emerald-600" />
                  )}
                  <span className={battery < 20 ? 'text-rose-600 font-bold' : 'text-slate-700'}>
                    {battery}% Battery
                  </span>
                </div>

                {/* Auto Follow Map Toggle */}
                <button
                  onClick={() => setAutoFollow(!autoFollow)}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                    autoFollow
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                      : 'bg-white border-slate-200 text-slate-500'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>{autoFollow ? 'Center Locked' : 'Free Pan'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Live Interactive Map */}
        <Map
          child={selectedChild}
          geofences={geofences}
          autoFollow={autoFollow}
          className="h-[520px]"
        />

        {/* Embedded Interactive Hardware & GPS Simulator */}
        <SimulatorControls
          selectedChild={selectedChild}
          onSimulatedUpdate={(telemetry, evaluation) => {
            // Optimistically update local view
            setChildrenList((prev) =>
              prev.map((c) =>
                (c._id || c.id) === (selectedChild._id || selectedChild.id)
                  ? {
                      ...c,
                      lastLocation: telemetry,
                      battery: telemetry.battery,
                      status: !evaluation.isInsideSafeZone ? 'OUT_OF_BOUNDS' : 'SAFE'
                    }
                  : c
              )
            );
          }}
        />
      </main>
    </div>
  );
}
