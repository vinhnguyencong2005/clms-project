/**
 * Haversine Formula Utility
 * Calculates great-circle distance between two coordinates on Earth in meters.
 */

const EARTH_RADIUS_METERS = 6371008.8; // Mean Earth radius in meters (WGS84)

/**
 * Converts degrees to radians.
 * @param {number} deg 
 * @returns {number} radians
 */
function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Calculates distance in meters between two lat/lng coordinates.
 * @param {{ lat: number, lng: number }} point1 
 * @param {{ lat: number, lng: number }} point2 
 * @returns {number} distance in meters
 */
function calculateHaversineDistance(point1, point2) {
  if (!point1 || !point2 || typeof point1.lat !== 'number' || typeof point1.lng !== 'number' ||
      typeof point2.lat !== 'number' || typeof point2.lng !== 'number') {
    throw new Error('Invalid coordinate points passed to calculateHaversineDistance');
  }

  const dLat = toRadians(point2.lat - point1.lat);
  const dLng = toRadians(point2.lng - point1.lng);
  const lat1 = toRadians(point1.lat);
  const lat2 = toRadians(point2.lat);

  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.sin(dLng / 2) * Math.sin(dLng / 2) * Math.cos(lat1) * Math.cos(lat2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Checks if a point lies within a circular geofence.
 * @param {{ lat: number, lng: number }} point 
 * @param {{ lat: number, lng: number }} center 
 * @param {number} radiusMeters 
 * @returns {boolean}
 */
function isPointInCircle(point, center, radiusMeters) {
  const distance = calculateHaversineDistance(point, center);
  return distance <= radiusMeters;
}

module.exports = {
  calculateHaversineDistance,
  isPointInCircle,
  EARTH_RADIUS_METERS
};
