import React, { useState } from 'react';
import { childrenAPI } from '../services/api';
import { Play, Square, AlertTriangle, Battery, Navigation, RotateCcw } from 'lucide-react';

export default function SimulatorControls({ selectedChild, onSimulatedUpdate }) {
  const [isRunningAuto, setIsRunningAuto] = useState(false);
  const [intervalId, setIntervalId] = useState(null);
  const [loading, setLoading] = useState(false);

  if (!selectedChild) return null;

  const childId = selectedChild._id || selectedChild.id;

  const sendSimulation = async (lat, lng, battery, accuracy = 4.0) => {
    try {
      setLoading(true);
      const res = await childrenAPI.simulate(childId, {
        lat,
        lng,
        battery,
        accuracy
      });
      if (onSimulatedUpdate) {
        onSimulatedUpdate(res.data.telemetry, res.data.evaluation);
      }
    } catch (err) {
      console.error('[Simulator] Error sending mock location:', err);
    } finally {
      setLoading(false);
    }
  };

  // 1. Move Inside Safe Zone (Home Center)
  const handleMoveInside = () => {
    sendSimulation(10.762622, 106.660172, 90, 3.8);
  };

  // 2. Breach Boundary: Move Outside Safe Zone (~600m away)
  const handleMoveOutside = () => {
    sendSimulation(10.767800, 106.666500, 85, 4.5);
  };

  // 3. Trigger Low Battery Alert
  const handleLowBattery = () => {
    sendSimulation(
      selectedChild.lastLocation?.lat || 10.762622,
      selectedChild.lastLocation?.lng || 106.660172,
      14,
      4.0
    );
  };

  // 4. Recharge Battery
  const handleRecharge = () => {
    sendSimulation(
      selectedChild.lastLocation?.lat || 10.762622,
      selectedChild.lastLocation?.lng || 106.660172,
      100,
      3.5
    );
  };

  // 5. Auto Walking simulation
  const toggleAutoWalk = () => {
    if (isRunningAuto) {
      clearInterval(intervalId);
      setIntervalId(null);
      setIsRunningAuto(false);
    } else {
      let step = 0;
      const waypoints = [
        { lat: 10.762622, lng: 106.660172 }, // Inside
        { lat: 10.763100, lng: 106.660800 }, // Inside near edge
        { lat: 10.764500, lng: 106.662500 }, // Out of bounds
        { lat: 10.766000, lng: 106.664000 }, // Far out
        { lat: 10.764000, lng: 106.662000 }, // Returning
        { lat: 10.762800, lng: 106.660400 }  // Back inside
      ];

      const id = setInterval(() => {
        step = (step + 1) % waypoints.length;
        const pt = waypoints[step];
        sendSimulation(pt.lat, pt.lng, Math.floor(Math.random() * 20) + 75, 4.0);
      }, 4000);

      setIntervalId(id);
      setIsRunningAuto(true);
    }
  };

  return (
    <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm">
      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
        <div className="flex items-center space-x-2">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></div>
          <h3 className="font-bold text-sm text-slate-800">Hardware & GPS Live Simulator</h3>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
          Device: {selectedChild.deviceId}
        </span>
      </div>

      <p className="text-xs text-slate-500 mt-2 mb-4">
        Test real-time geofence alerts and battery telemetry without needing physical hardware attached.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {/* Inside Safe Zone */}
        <button
          onClick={handleMoveInside}
          disabled={loading}
          className="flex flex-col items-center justify-center p-3 rounded-xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-100/70 text-emerald-800 font-semibold text-xs transition shadow-sm"
        >
          <Navigation className="w-4 h-4 mb-1 text-emerald-600" />
          <span>Move Inside Zone</span>
        </button>

        {/* Breach Zone */}
        <button
          onClick={handleMoveOutside}
          disabled={loading}
          className="flex flex-col items-center justify-center p-3 rounded-xl border border-rose-200 bg-rose-50/60 hover:bg-rose-100/70 text-rose-800 font-semibold text-xs transition shadow-sm"
        >
          <AlertTriangle className="w-4 h-4 mb-1 text-rose-600" />
          <span>Trigger Breach Alert</span>
        </button>

        {/* Low Battery */}
        <button
          onClick={handleLowBattery}
          disabled={loading}
          className="flex flex-col items-center justify-center p-3 rounded-xl border border-amber-200 bg-amber-50/60 hover:bg-amber-100/70 text-amber-800 font-semibold text-xs transition shadow-sm"
        >
          <Battery className="w-4 h-4 mb-1 text-amber-600" />
          <span>Low Battery (14%)</span>
        </button>

        {/* Recharge */}
        <button
          onClick={handleRecharge}
          disabled={loading}
          className="flex flex-col items-center justify-center p-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs transition shadow-sm"
        >
          <RotateCcw className="w-4 h-4 mb-1 text-indigo-600" />
          <span>Recharge (100%)</span>
        </button>
      </div>

      {/* Auto Walk Toggle */}
      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
        <span className="text-xs text-slate-600">Simulate Continuous Walking:</span>
        <button
          onClick={toggleAutoWalk}
          className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
            isRunningAuto
              ? 'bg-rose-600 text-white hover:bg-rose-700'
              : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm'
          }`}
        >
          {isRunningAuto ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{isRunningAuto ? 'Stop Auto-Walk' : 'Start Auto-Walk'}</span>
        </button>
      </div>
    </div>
  );
}
