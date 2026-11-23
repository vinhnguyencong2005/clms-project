import React, { useEffect } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Circle,
  Polygon,
  Tooltip,
  useMap,
  useMapEvents
} from 'react-leaflet';
import L from 'leaflet';
import { Battery, BatteryCharging, BatteryWarning, ShieldCheck, ShieldAlert, Clock, Navigation } from 'lucide-react';

// Custom Leaflet DivIcon for Child Tracker
function createChildMarkerIcon(childName, status, battery) {
  const isBreached = status === 'OUT_OF_BOUNDS';
  const isLowBattery = typeof battery === 'number' && battery < 20;

  const ringColor = isBreached ? '#ef4444' : (isLowBattery ? '#f59e0b' : '#10b981');
  const bgColor = isBreached ? '#dc2626' : '#4f46e5';

  const html = `
    <div style="position: relative; width: 44px; height: 44px; display: flex; align-items: center; justify-content: center;">
      <div style="
        position: absolute;
        width: 100%;
        height: 100%;
        border-radius: 50%;
        background-color: ${ringColor};
        opacity: 0.35;
        animation: pulse-ring 2s infinite;
      "></div>
      <div style="
        position: relative;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        background-color: ${bgColor};
        color: white;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.2), 0 2px 4px -1px rgba(0, 0, 0, 0.1);
        border: 2px solid white;
        font-weight: 700;
        font-size: 13px;
      ">
        ${childName ? childName.charAt(0).toUpperCase() : 'C'}
      </div>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'custom-child-marker',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    popupAnchor: [0, -22]
  });
}

// Marker icon for drawing geofence vertices
function createPointMarkerIcon(index) {
  return L.divIcon({
    html: `
      <div style="
        width: 22px;
        height: 22px;
        background-color: #6366f1;
        color: white;
        border: 2px solid white;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 11px;
        font-weight: bold;
        box-shadow: 0 2px 4px rgba(0,0,0,0.25);
      ">${index}</div>
    `,
    className: 'geofence-vertex-icon',
    iconSize: [22, 22],
    iconAnchor: [11, 11]
  });
}

// Component to dynamically adjust map center when child coordinates update
function MapCenterController({ center, autoFollow }) {
  const map = useMap();
  useEffect(() => {
    if (center && autoFollow) {
      map.panTo([center.lat, center.lng], { animate: true, duration: 1.0 });
    }
  }, [center?.lat, center?.lng, autoFollow, map]);
  return null;
}

// Click event handler for drawing geofences on the map
function MapClickHandler({ onMapClick, isDrawingMode }) {
  useMapEvents({
    click(e) {
      if (isDrawingMode && onMapClick) {
        onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    }
  });
  return null;
}

export default function Map({
  child,
  geofences = [],
  isDrawingMode = false,
  drawingType = null,
  pendingCenter = null,
  pendingRadius = 150,
  pendingPolygonPoints = [],
  onMapClick = null,
  autoFollow = true,
  className = "h-[560px]"
}) {
  const defaultCenter = { lat: 10.762622, lng: 106.660172 };
  const position = child?.lastLocation
    ? { lat: child.lastLocation.lat, lng: child.lastLocation.lng }
    : defaultCenter;

  const accuracy = child?.lastLocation?.accuracy || 5;
  const isBreached = child?.status === 'OUT_OF_BOUNDS';
  const battery = child?.battery ?? 100;

  // Format last seen timestamp
  const formatTime = (ts) => {
    if (!ts) return 'Unknown';
    const date = typeof ts === 'number' ? new Date(ts * 1000) : new Date(ts);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <div className={`relative w-full rounded-2xl overflow-hidden shadow-sm border border-slate-200 ${className}`}>
      <MapContainer
        center={[position.lat, position.lng]}
        zoom={16}
        scrollWheelZoom={true}
        className="w-full h-full"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapCenterController center={position} autoFollow={autoFollow} />
        <MapClickHandler onMapClick={onMapClick} isDrawingMode={isDrawingMode} />

        {/* 1. Accuracy Circle around Child */}
        {child?.lastLocation && (
          <Circle
            center={[position.lat, position.lng]}
            radius={accuracy}
            pathOptions={{
              color: isBreached ? '#ef4444' : '#6366f1',
              fillColor: isBreached ? '#fee2e2' : '#e0e7ff',
              fillOpacity: 0.35,
              weight: 1.5,
              dashArray: '3, 6'
            }}
          />
        )}

        {/* 2. Live Child Location Marker */}
        {child && (
          <Marker
            position={[position.lat, position.lng]}
            icon={createChildMarkerIcon(child.childName, child.status, child.battery)}
          >
            <Popup className="custom-popup">
              <div className="p-1 min-w-[200px]">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                  <h4 className="font-bold text-sm text-slate-900">{child.childName}</h4>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center space-x-1 ${
                      isBreached
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {isBreached ? <ShieldAlert className="w-3 h-3 mr-1" /> : <ShieldCheck className="w-3 h-3 mr-1" />}
                    {isBreached ? 'Out of Safe Zone' : 'Inside Safe Zone'}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center text-slate-500">
                      <Clock className="w-3.5 h-3.5 mr-1" /> Last update:
                    </span>
                    <span className="font-medium text-slate-800">{formatTime(child.lastLocation?.timestamp || child.lastSeen)}</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="flex items-center text-slate-500">
                      <Navigation className="w-3.5 h-3.5 mr-1" /> GPS Accuracy:
                    </span>
                    <span className="font-medium text-slate-800">&plusmn;{accuracy} m</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="flex items-center text-slate-500">
                      <Battery className="w-3.5 h-3.5 mr-1" /> Battery:
                    </span>
                    <span className={`font-bold ${battery < 20 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {battery}%
                    </span>
                  </div>

                  <div className="pt-1 text-[11px] text-slate-400 font-mono">
                    {position.lat.toFixed(5)}, {position.lng.toFixed(5)}
                  </div>
                </div>
              </div>
            </Popup>
          </Marker>
        )}

        {/* 3. Existing Configured Geofences */}
        {geofences.map((fence) => {
          const fenceId = fence._id || fence.id;
          if (!fence.isActive) return null;

          if (fence.type === 'CIRCULAR' && fence.center) {
            return (
              <Circle
                key={fenceId}
                center={[fence.center.lat, fence.center.lng]}
                radius={fence.radiusMeters || 100}
                pathOptions={{
                  color: '#10b981',
                  fillColor: '#d1fae5',
                  fillOpacity: 0.22,
                  weight: 2
                }}
              >
                <Tooltip sticky direction="top" className="font-semibold text-xs text-emerald-800">
                  🟢 {fence.name} ({fence.radiusMeters}m safe zone)
                </Tooltip>
              </Circle>
            );
          }

          if (fence.type === 'FOUR_POINT' && Array.isArray(fence.polygonPoints) && fence.polygonPoints.length >= 3) {
            const positions = fence.polygonPoints.map((p) => [p.lat, p.lng]);
            return (
              <Polygon
                key={fenceId}
                positions={positions}
                pathOptions={{
                  color: '#3b82f6',
                  fillColor: '#dbeafe',
                  fillOpacity: 0.22,
                  weight: 2
                }}
              >
                <Tooltip sticky direction="top" className="font-semibold text-xs text-blue-800">
                  🔷 {fence.name} (Polygon Safe Area)
                </Tooltip>
              </Polygon>
            );
          }

          return null;
        })}

        {/* 4. Interactive Drawing Overlays (Pending Geofence Creation) */}
        {isDrawingMode && drawingType === 'CIRCULAR' && pendingCenter && (
          <Circle
            center={[pendingCenter.lat, pendingCenter.lng]}
            radius={pendingRadius}
            pathOptions={{
              color: '#8b5cf6',
              fillColor: '#ede9fe',
              fillOpacity: 0.35,
              weight: 2,
              dashArray: '4, 4'
            }}
          >
            <Tooltip permanent direction="top" className="font-bold text-xs text-purple-700">
              New Circular Zone ({pendingRadius}m)
            </Tooltip>
          </Circle>
        )}

        {isDrawingMode && drawingType === 'FOUR_POINT' && (
          <>
            {pendingPolygonPoints.map((point, index) => (
              <Marker
                key={index}
                position={[point.lat, point.lng]}
                icon={createPointMarkerIcon(index + 1)}
              />
            ))}
            {pendingPolygonPoints.length >= 2 && (
              <Polygon
                positions={pendingPolygonPoints.map((p) => [p.lat, p.lng])}
                pathOptions={{
                  color: '#8b5cf6',
                  fillColor: '#ede9fe',
                  fillOpacity: 0.35,
                  weight: 2,
                  dashArray: '4, 4'
                }}
              />
            )}
          </>
        )}
      </MapContainer>

      {/* Map Legend Overlay */}
      <div className="absolute bottom-4 left-4 z-20 bg-white/95 backdrop-blur px-3 py-2 rounded-xl shadow-md border border-slate-200 text-[11px] text-slate-600 flex items-center space-x-3">
        <div className="flex items-center space-x-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-emerald-200"></span>
          <span>Circular Safe Zone</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-blue-500 ring-2 ring-blue-200"></span>
          <span>4-Point Polygon</span>
        </div>
        <div className="flex items-center space-x-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-indigo-600"></span>
          <span>Child Tracker</span>
        </div>
      </div>
    </div>
  );
}
