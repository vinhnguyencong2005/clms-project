/**
 * Ray-Casting Algorithm Utility (Point-in-Polygon)
 * Determines whether a coordinate point (lat, lng) lies inside a polygon (e.g. 4-point bounding box).
 */

/**
 * Checks if a point lies within a polygon using the Ray-Casting algorithm.
 * Treats lng as X-axis and lat as Y-axis.
 * 
 * @param {{ lat: number, lng: number }} point 
 * @param {Array<{ lat: number, lng: number }>} polygonPoints Array of 3 or more vertices
 * @returns {boolean} true if point is inside polygon, false otherwise
 */
function isPointInPolygon(point, polygonPoints) {
  if (!point || !Array.isArray(polygonPoints) || polygonPoints.length < 3) {
    return false;
  }

  const px = point.lng;
  const py = point.lat;
  let inside = false;

  for (let i = 0, j = polygonPoints.length - 1; i < polygonPoints.length; j = i++) {
    const xi = polygonPoints[i].lng;
    const yi = polygonPoints[i].lat;
    const xj = polygonPoints[j].lng;
    const yj = polygonPoints[j].lat;

    // Check if the horizontal ray intersects with edge between (xi, yi) and (xj, yj)
    const intersect = ((yi > py) !== (yj > py)) &&
      (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi);

    if (intersect) {
      inside = !inside;
    }
  }

  return inside;
}

/**
 * Validates whether a list of points forms a valid polygon.
 * @param {Array<{ lat: number, lng: number }>} points 
 * @param {number} [expectedPoints] Optional required vertex count (e.g., 4)
 * @returns {{ valid: boolean, error?: string }}
 */
function validatePolygon(points, expectedPoints = null) {
  if (!Array.isArray(points)) {
    return { valid: false, error: 'Points must be an array' };
  }

  if (expectedPoints !== null && points.length !== expectedPoints) {
    return { valid: false, error: `Polygon must have exactly ${expectedPoints} vertices, got ${points.length}` };
  }

  if (points.length < 3) {
    return { valid: false, error: 'A polygon requires at least 3 points' };
  }

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (typeof pt.lat !== 'number' || isNaN(pt.lat) || pt.lat < -90 || pt.lat > 90) {
      return { valid: false, error: `Point ${i} has invalid latitude: ${pt.lat}` };
    }
    if (typeof pt.lng !== 'number' || isNaN(pt.lng) || pt.lng < -180 || pt.lng > 180) {
      return { valid: false, error: `Point ${i} has invalid longitude: ${pt.lng}` };
    }
  }

  return { valid: true };
}

module.exports = {
  isPointInPolygon,
  validatePolygon
};
