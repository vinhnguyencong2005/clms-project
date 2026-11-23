import React, { useState, useEffect } from 'react';
import Navbar from '../components/Navbar';
import Map from '../components/Map';
import NotificationToast from '../components/NotificationToast';
import { geofenceAPI, childrenAPI } from '../services/api';
import {
  Shield,
  Circle,
  Square,
  Plus,
  Trash2,
  Check,
  X,
  AlertCircle,
  HelpCircle,
  ToggleLeft,
  ToggleRight
} from 'lucide-react';

export default function GeofenceManager() {
  const [childrenList, setChildrenList] = useState([]);
  const [selectedChildId, setSelectedChildId] = useState('');
  const [geofences, setGeofences] = useState([]);
  const [loading, setLoading] = useState(false);

  // Drawing states
  const [drawMode, setDrawMode] = useState('VIEW'); // 'VIEW' | 'CIRCULAR' | 'FOUR_POINT'
  const [fenceName, setFenceName] = useState('');
  const [radiusMeters, setRadiusMeters] = useState(200);
  const [pendingCenter, setPendingCenter] = useState(null);
  const [pendingPolygonPoints, setPendingPolygonPoints] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // 1. Initial Load: Fetch children
  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const res = await childrenAPI.getAll();
        const kids = res.data.children || [];
        setChildrenList(kids);
        if (kids.length > 0) {
          setSelectedChildId(kids[0]._id || kids[0].id);
        }
      } catch (err) {
        console.error('[GeofenceManager] Failed to load children:', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  // 2. Fetch geofences for selected child
  useEffect(() => {
    if (selectedChildId) {
      fetchGeofences();
    }
  }, [selectedChildId]);

  const fetchGeofences = async () => {
    try {
      const res = await geofenceAPI.getAll(selectedChildId);
      setGeofences(res.data.geofences || []);
    } catch (err) {
      console.error('[GeofenceManager] Failed to fetch fences:', err);
    }
  };

  const selectedChild =
    childrenList.find((c) => (c._id || c.id) === selectedChildId) || childrenList[0] || null;

  // Handle map click during drawing mode
  const handleMapClick = (latlng) => {
    setErrorMsg('');
    if (drawMode === 'CIRCULAR') {
      setPendingCenter(latlng);
    } else if (drawMode === 'FOUR_POINT') {
      if (pendingPolygonPoints.length < 4) {
        setPendingPolygonPoints((prev) => [...prev, latlng]);
      } else {
        setErrorMsg('4 points already selected! Reset or save this polygon.');
      }
    }
  };

  // Reset drawing form
  const cancelDrawing = () => {
    setDrawMode('VIEW');
    setPendingCenter(null);
    setPendingPolygonPoints([]);
    setFenceName('');
    setErrorMsg('');
  };

  // Submit new geofence to API
  const handleSaveGeofence = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!fenceName.trim()) {
      setErrorMsg('Please name this safe zone (e.g., Home, Elementary School).');
      return;
    }

    try {
      const payload = {
        name: fenceName.trim(),
        childId: selectedChildId,
        type: drawMode,
        isActive: true
      };

      if (drawMode === 'CIRCULAR') {
        if (!pendingCenter) {
          setErrorMsg('Click on the map to place the center of the circular zone.');
          return;
        }
        payload.center = pendingCenter;
        payload.radiusMeters = Number(radiusMeters);
      } else if (drawMode === 'FOUR_POINT') {
        if (pendingPolygonPoints.length !== 4) {
          setErrorMsg(`Please click exactly 4 points on the map. Current: ${pendingPolygonPoints.length}/4.`);
          return;
        }
        payload.polygonPoints = pendingPolygonPoints;
      }

      const res = await geofenceAPI.create(payload);
      setSuccessMsg(`Safe zone "${fenceName}" created successfully!`);
      setGeofences((prev) => [...prev, res.data.geofence]);
      cancelDrawing();
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to save geofence.');
    }
  };

  // Toggle active / inactive state
  const handleToggleActive = async (fence) => {
    const id = fence._id || fence.id;
    try {
      const res = await geofenceAPI.update(id, { isActive: !fence.isActive });
      setGeofences((prev) =>
        prev.map((g) => (g._id === id || g.id === id ? res.data.geofence : g))
      );
    } catch (err) {
      console.error('[GeofenceManager] Toggle error:', err);
    }
  };

  // Delete geofence
  const handleDeleteGeofence = async (id) => {
    if (!window.confirm('Are you sure you want to remove this safe zone?')) return;
    try {
      await geofenceAPI.delete(id);
      setGeofences((prev) => prev.filter((g) => g._id !== id && g.id !== id));
    } catch (err) {
      console.error('[GeofenceManager] Delete error:', err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Top Header & Child Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center space-x-2">
              <Shield className="w-5 h-5 text-indigo-600" />
              <span>Geofence Safe Zone Manager</span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Configure circular radii or 4-point bounding polygons. Out-of-bounds alerts trigger if child exits all active zones.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <label className="text-xs font-semibold text-slate-600">Select Child:</label>
            <select
              value={selectedChildId}
              onChange={(e) => setSelectedChildId(e.target.value)}
              className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {childrenList.map((kid) => (
                <option key={kid._id || kid.id} value={kid._id || kid.id}>
                  {kid.childName} ({kid.deviceId})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Action Controls / Drawing Mode Switcher */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <button
              onClick={() => {
                cancelDrawing();
                setDrawMode('CIRCULAR');
                setFenceName('Home Safe Zone');
              }}
              className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
                drawMode === 'CIRCULAR'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-100'
                  : 'bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200'
              }`}
            >
              <Circle className="w-4 h-4" />
              <span>+ Create Circular Zone</span>
            </button>

            <button
              onClick={() => {
                cancelDrawing();
                setDrawMode('FOUR_POINT');
                setFenceName('School Polygon Zone');
              }}
              className={`flex items-center space-x-1.5 px-4 py-2 rounded-xl text-xs font-bold transition ${
                drawMode === 'FOUR_POINT'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-100'
                  : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
              }`}
            >
              <Square className="w-4 h-4" />
              <span>+ Create 4-Point Zone</span>
            </button>
          </div>

          {drawMode !== 'VIEW' && (
            <div className="flex items-center space-x-2 text-xs text-slate-600">
              <span className="font-semibold text-purple-700">
                {drawMode === 'CIRCULAR'
                  ? '👉 Click on the map to place center point'
                  : `👉 Click 4 map corners (${pendingPolygonPoints.length}/4 selected)`}
              </span>
              <button
                onClick={cancelDrawing}
                className="px-2.5 py-1 rounded-lg text-slate-500 hover:bg-slate-100 font-semibold"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {/* Drawing Settings Panel (Shown when in active drawing mode) */}
        {drawMode !== 'VIEW' && (
          <form
            onSubmit={handleSaveGeofence}
            className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-indigo-900 flex items-center space-x-2">
                <Shield className="w-4 h-4 text-indigo-600" />
                <span>
                  Configuring {drawMode === 'CIRCULAR' ? 'Circular Safe Zone' : '4-Point Polygon Zone'}
                </span>
              </h3>
              <button type="button" onClick={cancelDrawing} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Zone Name</label>
                <input
                  type="text"
                  value={fenceName}
                  onChange={(e) => setFenceName(e.target.value)}
                  placeholder="e.g. Home, School, Soccer Field"
                  required
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-indigo-500 bg-white"
                />
              </div>

              {drawMode === 'CIRCULAR' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Safe Radius: <span className="font-bold text-indigo-600">{radiusMeters} meters</span>
                  </label>
                  <input
                    type="range"
                    min={50}
                    max={1500}
                    step={25}
                    value={radiusMeters}
                    onChange={(e) => setRadiusMeters(Number(e.target.value))}
                    className="w-full accent-indigo-600"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>50m</span>
                    <span>500m</span>
                    <span>1500m</span>
                  </div>
                </div>
              )}

              {drawMode === 'FOUR_POINT' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Polygon Vertices: {pendingPolygonPoints.length} / 4 clicked
                  </label>
                  <div className="text-xs text-slate-500 font-mono">
                    {pendingPolygonPoints.length === 0 && 'Click map to place 1st corner'}
                    {pendingPolygonPoints.length > 0 &&
                      pendingPolygonPoints
                        .map((p, i) => `#${i + 1}: (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})`)
                        .join(' | ')}
                  </div>
                </div>
              )}

              <div className="flex items-end space-x-2">
                <button
                  type="submit"
                  className="flex-1 flex items-center justify-center space-x-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-100 transition"
                >
                  <Check className="w-4 h-4" />
                  <span>Save Geofence</span>
                </button>
                <button
                  type="button"
                  onClick={cancelDrawing}
                  className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 font-semibold text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          </form>
        )}

        {successMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center space-x-2">
            <Check className="w-4 h-4 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Map View with Click-to-Draw support */}
        <Map
          child={selectedChild}
          geofences={geofences}
          isDrawingMode={drawMode !== 'VIEW'}
          drawingType={drawMode}
          pendingCenter={pendingCenter}
          pendingRadius={radiusMeters}
          pendingPolygonPoints={pendingPolygonPoints}
          onMapClick={handleMapClick}
          autoFollow={false}
          className="h-[460px]"
        />

        {/* List of Configured Geofences */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="font-bold text-sm text-slate-800">
              Active Geofences for {selectedChild?.childName} ({geofences.length})
            </h3>
            <span className="text-xs text-slate-500">
              Child must remain inside at least one active safe zone.
            </span>
          </div>

          {geofences.length === 0 ? (
            <div className="text-center py-10 text-slate-400">
              <Shield className="w-8 h-8 mx-auto mb-2 text-slate-300" />
              <p className="font-medium text-xs">No geofences created yet for this child.</p>
              <p className="text-[11px] mt-1">Use the buttons above to draw a circular or 4-point zone on the map.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {geofences.map((fence) => {
                const id = fence._id || fence.id;
                const isCircular = fence.type === 'CIRCULAR';
                return (
                  <div
                    key={id}
                    className={`p-4 rounded-xl border transition ${
                      fence.isActive
                        ? 'bg-white border-slate-200 shadow-sm'
                        : 'bg-slate-50 border-slate-200 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center space-x-2">
                        <span
                          className={`p-1.5 rounded-lg ${
                            isCircular ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {isCircular ? <Circle className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                        </span>
                        <div>
                          <h4 className="font-bold text-xs text-slate-800">{fence.name}</h4>
                          <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                            {isCircular ? 'Circular Zone' : '4-Point Polygon'}
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={() => handleToggleActive(fence)}
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full flex items-center space-x-1 ${
                          fence.isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                        title="Toggle Active/Inactive"
                      >
                        <span>{fence.isActive ? 'Active' : 'Paused'}</span>
                      </button>
                    </div>

                    <div className="text-xs text-slate-600 space-y-1 mt-3 pt-2 border-t border-slate-100">
                      {isCircular && fence.center && (
                        <>
                          <div className="flex justify-between">
                            <span className="text-slate-400">Radius:</span>
                            <span className="font-semibold text-slate-800">{fence.radiusMeters} m</span>
                          </div>
                          <div className="flex justify-between font-mono text-[11px]">
                            <span className="text-slate-400">Center:</span>
                            <span>{fence.center.lat.toFixed(4)}, {fence.center.lng.toFixed(4)}</span>
                          </div>
                        </>
                      )}

                      {!isCircular && Array.isArray(fence.polygonPoints) && (
                        <div className="flex justify-between">
                          <span className="text-slate-400">Vertices:</span>
                          <span className="font-semibold text-blue-700">{fence.polygonPoints.length} Points (Enclosed)</span>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-end">
                      <button
                        onClick={() => handleDeleteGeofence(id)}
                        className="flex items-center space-x-1 text-xs text-rose-600 hover:text-rose-700 font-semibold px-2 py-1 rounded hover:bg-rose-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
