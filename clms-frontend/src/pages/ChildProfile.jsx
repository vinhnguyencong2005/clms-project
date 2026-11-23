import React, { useState, useEffect } from 'react';
import Navbar from '../components/Navbar';
import AddChildModal from '../components/AddChildModal';
import { childrenAPI } from '../services/api';
import {
  User,
  Plus,
  Trash2,
  Edit2,
  Cpu,
  Battery,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Check,
  X
} from 'lucide-react';

export default function ChildProfile() {
  const [children, setChildren] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isOpenAddModal, setIsOpenAddModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDeviceId, setEditDeviceId] = useState('');

  useEffect(() => {
    fetchChildren();
  }, []);

  const fetchChildren = async () => {
    try {
      setLoading(true);
      const res = await childrenAPI.getAll();
      setChildren(res.data.children || []);
    } catch (err) {
      console.error('[ChildProfile] Failed to fetch children:', err);
    } finally {
      setLoading(false);
    }
  };

  const startEdit = (child) => {
    setEditingId(child._id || child.id);
    setEditName(child.childName);
    setEditDeviceId(child.deviceId);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditName('');
    setEditDeviceId('');
  };

  const handleSaveEdit = async (id) => {
    try {
      const res = await childrenAPI.update(id, {
        childName: editName.trim(),
        deviceId: editDeviceId.trim().toUpperCase()
      });
      setChildren((prev) =>
        prev.map((c) => (c._id === id || c.id === id ? res.data.child : c))
      );
      cancelEdit();
    } catch (err) {
      console.error('[ChildProfile] Update failed:', err);
      alert(err.response?.data?.message || 'Failed to update child details.');
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Are you sure you want to unlink ${name}? All associated geofences will also be deleted.`)) return;
    try {
      await childrenAPI.delete(id);
      setChildren((prev) => prev.filter((c) => c._id !== id && c.id !== id));
    } catch (err) {
      console.error('[ChildProfile] Delete failed:', err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <AddChildModal
        isOpen={isOpenAddModal}
        onClose={() => setIsOpenAddModal(false)}
        onChildAdded={(newKid) => setChildren((prev) => [...prev, newKid])}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center space-x-2">
              <User className="w-5 h-5 text-indigo-600" />
              <span>Children & Hardware Trackers</span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Pair GPS hardware trackers (Arduino/ESP32) to your children's profiles.
            </p>
          </div>

          <button
            onClick={() => setIsOpenAddModal(true)}
            className="flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-100 transition"
          >
            <Plus className="w-4 h-4" />
            <span>+ Link New Child Device</span>
          </button>
        </div>

        {/* Children Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {children.map((child) => {
            const id = child._id || child.id;
            const isEditing = editingId === id;
            const isBreached = child.status === 'OUT_OF_BOUNDS';
            const battery = child.battery ?? 100;

            return (
              <div
                key={id}
                className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between pb-4 border-b border-slate-100">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 font-extrabold text-lg flex items-center justify-center border border-indigo-100 shadow-inner">
                        {child.childName.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="px-2 py-1 border rounded text-sm font-bold w-36"
                          />
                        ) : (
                          <h3 className="font-bold text-base text-slate-800">{child.childName}</h3>
                        )}
                        <span
                          className={`inline-flex items-center space-x-1 text-[11px] font-semibold mt-0.5 px-2 py-0.5 rounded-full ${
                            isBreached
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {isBreached ? (
                            <ShieldAlert className="w-3 h-3 mr-1" />
                          ) : (
                            <ShieldCheck className="w-3 h-3 mr-1" />
                          )}
                          <span>{isBreached ? 'Breach Detected' : 'Inside Safe Zone'}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center space-x-1">
                      {isEditing ? (
                        <>
                          <button
                            onClick={() => handleSaveEdit(id)}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg"
                            title="Save"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            onClick={cancelEdit}
                            className="p-1.5 text-slate-400 hover:bg-slate-100 rounded-lg"
                            title="Cancel"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => startEdit(child)}
                          className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
                          title="Edit"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5 text-xs text-slate-600">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center text-slate-400">
                        <Cpu className="w-3.5 h-3.5 mr-1.5 text-indigo-500" /> Hardware Device ID:
                      </span>
                      {isEditing ? (
                        <input
                          type="text"
                          value={editDeviceId}
                          onChange={(e) => setEditDeviceId(e.target.value)}
                          className="px-2 py-1 border rounded text-xs font-mono uppercase w-36"
                        />
                      ) : (
                        <span className="font-mono font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
                          {child.deviceId}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="flex items-center text-slate-400">
                        <Battery className="w-3.5 h-3.5 mr-1.5 text-emerald-500" /> Battery Level:
                      </span>
                      <span className={`font-bold ${battery < 20 ? 'text-rose-600' : 'text-slate-800'}`}>
                        {battery}%
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Last Telemetry Fix:</span>
                      <span className="font-medium text-slate-700">
                        {new Date(child.lastLocation?.timestamp * 1000 || child.lastSeen).toLocaleTimeString()}
                      </span>
                    </div>

                    <div className="pt-2 text-[11px] text-slate-400 font-mono">
                      Location: {child.lastLocation?.lat.toFixed(5)}, {child.lastLocation?.lng.toFixed(5)}
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-3 border-t border-slate-100 flex items-center justify-end">
                  <button
                    onClick={() => handleDelete(id, child.childName)}
                    className="flex items-center space-x-1 text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1 rounded hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Unlink Device</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
