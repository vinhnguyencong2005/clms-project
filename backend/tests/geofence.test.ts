import assert from "node:assert/strict";
import test from "node:test";
import {
  validateManualIntervalSec,
} from "../src/modules/children/children.domain";
import {
  evaluateChildGeofences,
  evaluatePointAgainstGeofence,
  GeofenceModel,
  isTimeWithinActiveWindowUtc,
  validateGeofenceInput,
} from "../src/modules/geofences/geofences.domain";
import {
  computeRecommendedIntervalSec,
  isStaleUpdate,
} from "../src/modules/location/location.domain";
import { decryptCoord, encryptCoord } from "../src/shared/crypto";

const circleZone: GeofenceModel = {
  id: "gf-circle-1",
  childId: "child-1",
  name: "Home",
  type: "CIRCLE",
  centerLat: 10.7725,
  centerLng: 106.698,
  radiusMeters: 300,
  points: null,
  activeStartUtc: null,
  activeEndUtc: null,
  isActive: true,
};

const squareZone: GeofenceModel = {
  id: "gf-poly-1",
  childId: "child-1",
  name: "School",
  type: "POLYGON_4",
  centerLat: null,
  centerLng: null,
  radiusMeters: null,
  points: [
    { lat: 10.77, lng: 106.695 },
    { lat: 10.77, lng: 106.7 },
    { lat: 10.775, lng: 106.7 },
    { lat: 10.775, lng: 106.695 },
  ],
  activeStartUtc: null,
  activeEndUtc: null,
  isActive: true,
};

test("Circle geofence: inside, boundary tolerance, and outside", () => {
  const inside = evaluatePointAgainstGeofence(10.7725, 106.698, circleZone);
  assert.equal(inside.isInside, true);
  assert.ok(Math.abs(inside.distanceToEdgeMeters - 300) < 1);

  // ~500m north of center -> outside 300m circle
  const outside = evaluatePointAgainstGeofence(10.777, 106.698, circleZone);
  assert.equal(outside.isInside, false);
  assert.ok(outside.distanceToEdgeMeters > 150);
});

test("4-Point polygon geofence: inside and outside", () => {
  const inside = evaluatePointAgainstGeofence(10.7725, 106.6975, squareZone);
  assert.equal(inside.isInside, true);

  const outside = evaluatePointAgainstGeofence(10.78, 106.6975, squareZone);
  assert.equal(outside.isInside, false);
});

test("Geofence radius validation enforces 50m..2000m (O1)", () => {
  assert.ok(
    validateGeofenceInput({
      name: "Too small",
      type: "CIRCLE",
      centerLat: 10.77,
      centerLng: 106.69,
      radiusMeters: 25,
    })
  );
  assert.ok(
    validateGeofenceInput({
      name: "Too huge",
      type: "CIRCLE",
      centerLat: 10.77,
      centerLng: 106.69,
      radiusMeters: 5000,
    })
  );
  assert.equal(
    validateGeofenceInput({
      name: "Valid",
      type: "CIRCLE",
      centerLat: 10.77,
      centerLng: 106.69,
      radiusMeters: 250,
    }),
    null
  );
});

test("UTC active hours handle overnight midnight wraparound (S1)", () => {
  const at2330 = new Date("2026-12-06T23:30:00Z");
  const at0200 = new Date("2026-12-07T02:00:00Z");
  const at1200 = new Date("2026-12-07T12:00:00Z");

  assert.equal(isTimeWithinActiveWindowUtc(at2330, "23:00", "06:00"), true);
  assert.equal(isTimeWithinActiveWindowUtc(at0200, "23:00", "06:00"), true);
  assert.equal(isTimeWithinActiveWindowUtc(at1200, "23:00", "06:00"), false);

  const nightZone: GeofenceModel = {
    ...circleZone,
    activeStartUtc: "23:00",
    activeEndUtc: "06:00",
  };
  const daytimeEval = evaluateChildGeofences(10.8, 106.8, [nightZone], at1200);
  assert.equal(daytimeEval.hasActiveGeofences, false);
});

test("S4 stale & out-of-order rejection allows newer app-restart sequences", () => {
  const t1 = Date.parse("2026-12-06T03:00:00Z");
  const t2 = Date.parse("2026-12-06T03:00:10Z");
  const t0 = Date.parse("2026-12-06T02:59:50Z");

  assert.equal(isStaleUpdate(t0, 99, t1, 5), true); // older timestamp rejected
  assert.equal(isStaleUpdate(t1, 5, t1, 5), true); // same ts & seq rejected
  assert.equal(isStaleUpdate(t2, 1, t1, 50), false); // newer ts after app restart accepted
});

test("Automatic interval priority: 2s near-edge > 30s low-battery > parent manual > 10s default", () => {
  assert.equal(computeRecommendedIntervalSec(false, 80, null), 10);
  assert.equal(computeRecommendedIntervalSec(false, 80, 5), 5);
  assert.equal(computeRecommendedIntervalSec(false, 80, 20), 20);
  assert.equal(computeRecommendedIntervalSec(false, 5, 5), 30); // low battery overrides parent 5s
  assert.equal(computeRecommendedIntervalSec(true, 5, 30), 2); // non-negotiable 2s overrides all

  assert.equal(validateManualIntervalSec(null).value, null);
  assert.equal(validateManualIntervalSec(15).value, 15);
  assert.equal(validateManualIntervalSec(1).valid, false);
  assert.equal(validateManualIntervalSec(120).valid, false);
  assert.equal(validateManualIntervalSec(5.5).valid, false);
});

test("SEC1 AES-256-GCM coordinate encryption round-trip", () => {
  const lat = 10.772541;
  const enc = encryptCoord(lat);
  assert.notEqual(enc, String(lat));
  assert.equal(decryptCoord(enc), lat);
});
