import React, { useState } from 'react';
import { childrenAPI } from '../services/api';
import { X, Plus, Shield, Cpu } from 'lucide-react';

export default function AddChildModal({ isOpen, onClose, onChildAdded }) {
  const [childName, setChildName] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!childName.trim() || !deviceId.trim()) {
      setError('Please provide both Child Name and Hardware Device ID.');
      return;
    }

    try {
      setLoading(true);
      const res = await childrenAPI.create({
        childName: childName.trim(),
        deviceId: deviceId.trim().toUpperCase(),
        initialLat: 10.762622,
        initialLng: 106.660172
      });

      if (onChildAdded) {
        onChildAdded(res.data.child);
      }
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to add child tracker.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-scale-up">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
              <Shield className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-lg text-slate-800">Add Child & Tracker</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Child's Full Name
            </label>
            <input
              type="text"
              value={childName}
              onChange={(e) => setChildName(e.target.value)}
              placeholder="e.g. Lucas, Sophia"
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Hardware Device ID (MQTT Client)
            </label>
            <div className="relative">
              <input
                type="text"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                placeholder="e.g. ARDUINO_CHILD_002"
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm font-mono uppercase"
              />
              <Cpu className="w-4 h-4 text-slate-400 absolute right-3.5 top-3" />
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Matches the <code className="text-indigo-600 font-mono">DEVICE_ID</code> configured in your Arduino firmware or simulator.
            </p>
          </div>

          <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center space-x-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-md shadow-indigo-100"
            >
              <Plus className="w-4 h-4" />
              <span>{loading ? 'Pairing...' : 'Add Child'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
