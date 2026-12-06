(() => {
  const TOKEN_KEY = "clms_jwt_token";
  const PARENT_KEY = "clms_parent_profile";

  const state = {
    token: localStorage.getItem(TOKEN_KEY) || "",
    parent: JSON.parse(localStorage.getItem(PARENT_KEY) || "null"),
    loginChallengeId: "",
    resetChallengeId: "",
    children: [],
    selectedChildId: null,
    geofences: [],
    notifications: [],
    latestLocation: null,
    deviceState: null,
    trailPoints: [],
    showTrail: true,
    simulateMode: false,
    drawMode: "CIRCLE",
    circleCenter: null,
    polyPoints: [],
    sse: null,
    reauthAction: null,
    simSequence: 9000,
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  // Leaflet map objects
  let map = null;
  let childMarker = null;
  let accuracyCircle = null;
  let trailPolyline = null;
  let geofencesLayer = null;
  let previewLayer = null;

  // --- API helper ---
  async function api(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }
    const res = await fetch(`/api/v1${path}`, { ...options, headers });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  function showAuthMessage(msg, isError = true) {
    const el = $("authMessage");
    el.textContent = msg;
    el.className = isError ? "alert-banner" : "info-banner";
    el.classList.remove("hidden");
  }

  function clearAuthMessage() {
    $("authMessage").classList.add("hidden");
  }

  // --- Auth Tabs ---
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      clearAuthMessage();
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      $(btn.dataset.tab).classList.add("active");
    });
  });

  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthMessage();
    try {
      const data = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: $("loginEmail").value,
          password: $("loginPassword").value,
        }),
      });
      state.loginChallengeId = data.challengeId;
      $("loginForm").classList.add("hidden");
      $("otpForm").classList.remove("hidden");
      if (data.devOtp) {
        $("devOtpBanner").textContent = `Dev OTP: ${data.devOtp}`;
        $("devOtpBanner").classList.remove("hidden");
        $("otpCode").value = data.devOtp;
      } else {
        $("devOtpBanner").classList.add("hidden");
      }
    } catch (err) {
      showAuthMessage(err.message);
    }
  });

  $("backToLoginBtn").addEventListener("click", () => {
    $("otpForm").classList.add("hidden");
    $("loginForm").classList.remove("hidden");
    clearAuthMessage();
  });

  $("otpForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthMessage();
    try {
      const data = await api("/auth/verify-otp", {
        method: "POST",
        body: JSON.stringify({
          challengeId: state.loginChallengeId,
          otp: $("otpCode").value,
        }),
      });
      state.token = data.token;
      state.parent = data.parent;
      localStorage.setItem(TOKEN_KEY, state.token);
      localStorage.setItem(PARENT_KEY, JSON.stringify(state.parent));
      enterDashboard();
    } catch (err) {
      showAuthMessage(err.message);
    }
  });

  $("registerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthMessage();
    try {
      await api("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          fullName: $("regName").value,
          email: $("regEmail").value,
          password: $("regPassword").value,
        }),
      });
      document.querySelector('[data-tab="loginTab"]').click();
      $("loginEmail").value = $("regEmail").value;
      showAuthMessage("Account created! Sign in with your email and password.", false);
    } catch (err) {
      showAuthMessage(err.message);
    }
  });

  $("resetRequestForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthMessage();
    try {
      const data = await api("/auth/reset-password/request", {
        method: "POST",
        body: JSON.stringify({ email: $("resetEmail").value }),
      });
      if (data.resetId) {
        state.resetChallengeId = data.resetId;
        $("resetRequestForm").classList.add("hidden");
        $("resetConfirmForm").classList.remove("hidden");
        if (data.devOtp) {
          $("devResetOtpBanner").textContent = `Dev Reset OTP: ${data.devOtp}`;
          $("devResetOtpBanner").classList.remove("hidden");
        }
      } else {
        showAuthMessage(data.message || "Check your email.", false);
      }
    } catch (err) {
      showAuthMessage(err.message);
    }
  });

  $("resetConfirmForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    clearAuthMessage();
    try {
      await api("/auth/reset-password/confirm", {
        method: "POST",
        body: JSON.stringify({
          resetId: state.resetChallengeId,
          otp: $("resetOtp").value,
          newPassword: $("resetNewPassword").value,
        }),
      });
      $("resetConfirmForm").classList.add("hidden");
      $("resetRequestForm").classList.remove("hidden");
      document.querySelector('[data-tab="loginTab"]').click();
      showAuthMessage("Password reset complete. You can now log in.", false);
    } catch (err) {
      showAuthMessage(err.message);
    }
  });

  $("logoutBtn").addEventListener("click", logout);

  function logout() {
    if (state.sse) {
      state.sse.close();
      state.sse = null;
    }
    state.token = "";
    state.parent = null;
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(PARENT_KEY);
    $("dashboardView").classList.add("hidden");
    $("authView").classList.remove("hidden");
    $("otpForm").classList.add("hidden");
    $("loginForm").classList.remove("hidden");
  }

  // --- Dashboard Init ---
  async function enterDashboard() {
    $("authView").classList.add("hidden");
    $("dashboardView").classList.remove("hidden");
    $("parentEmailLabel").textContent = state.parent?.email || "";
    $("androidEndpointCode").textContent = `${window.location.origin}/api/v1/locations`;

    initMap();
    connectSse();
    await Promise.all([loadChildren(), loadNotifications()]);
  }

  $("copyEndpointBtn").addEventListener("click", () => {
    navigator.clipboard?.writeText($("androidEndpointCode").textContent);
    $("copyEndpointBtn").textContent = "Copied!";
    setTimeout(() => ($("copyEndpointBtn").textContent = "Copy URL"), 1500);
  });

  // --- Map ---
  function initMap() {
    if (map) {
      setTimeout(() => map.invalidateSize(), 100);
      return;
    }
    // Default center: Ho Chi Minh City (10.7725, 106.6980)
    map = L.map("map").setView([10.7725, 106.698], 15);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    geofencesLayer = L.layerGroup().addTo(map);
    previewLayer = L.layerGroup().addTo(map);
    trailPolyline = L.polyline([], { color: "#1565c0", weight: 3, opacity: 0.7 }).addTo(map);

    map.on("click", async (e) => {
      const { lat, lng } = e.latlng;
      if (state.simulateMode) {
        await sendSimulatedPoint(lat, lng);
        return;
      }
      if (state.drawMode === "CIRCLE") {
        state.circleCenter = { lat, lng };
        $("circleHint").textContent = `Center: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        renderPreview();
      } else {
        if (state.polyPoints.length >= 4) {
          state.polyPoints = [];
        }
        state.polyPoints.push({ lat, lng });
        $("polyHint").textContent = `Picked ${state.polyPoints.length}/4 points on map.`;
        renderPreview();
      }
    });
  }

  function renderPreview() {
    if (!previewLayer) return;
    previewLayer.clearLayers();
    if (state.drawMode === "CIRCLE" && state.circleCenter) {
      const radius = Number($("gfRadiusRange").value || 250);
      L.circle([state.circleCenter.lat, state.circleCenter.lng], {
        radius,
        color: "#1565c0",
        dashArray: "6 6",
        fillOpacity: 0.12,
      }).addTo(previewLayer);
      L.circleMarker([state.circleCenter.lat, state.circleCenter.lng], {
        radius: 5,
        color: "#1565c0",
      }).addTo(previewLayer);
    } else if (state.drawMode === "POLYGON_4" && state.polyPoints.length > 0) {
      state.polyPoints.forEach((p, idx) => {
        L.circleMarker([p.lat, p.lng], { radius: 6, color: "#7c3aed" })
          .bindTooltip(`P${idx + 1}`, { permanent: true, direction: "top" })
          .addTo(previewLayer);
      });
      if (state.polyPoints.length >= 2) {
        const latlngs = state.polyPoints.map((p) => [p.lat, p.lng]);
        if (state.polyPoints.length === 4) {
          L.polygon(latlngs, {
            color: "#7c3aed",
            dashArray: "6 6",
            fillOpacity: 0.12,
          }).addTo(previewLayer);
        } else {
          L.polyline(latlngs, { color: "#7c3aed", dashArray: "6 6" }).addTo(previewLayer);
        }
      }
    }
  }

  // --- Children ---
  async function loadChildren() {
    const data = await api("/children");
    state.children = data.children || [];
    if (
      state.children.length > 0 &&
      !state.children.some((c) => c.id === state.selectedChildId)
    ) {
      state.selectedChildId = state.children[0].id;
    } else if (state.children.length === 0) {
      state.selectedChildId = null;
    }
    renderChildrenList();
    if (state.selectedChildId) {
      await loadSelectedChildData();
    } else {
      clearSelectedChildUi();
    }
  }

  function renderChildrenList() {
    const list = $("childrenList");
    list.innerHTML = "";
    if (state.children.length === 0) {
      list.innerHTML = `<div class="muted small">No children added yet. Add "child-device-01" below.</div>`;
      $("selectedChildMeta").classList.add("hidden");
      return;
    }

    state.children.forEach((child) => {
      const row = document.createElement("div");
      row.className = `item-row ${child.id === state.selectedChildId ? "active" : ""}`;
      row.innerHTML = `
        <div>
          <strong>${escapeHtml(child.name)}</strong>
          <div class="small muted">${escapeHtml(child.deviceId)}</div>
        </div>
        <span class="small muted">Select</span>
      `;
      row.addEventListener("click", async () => {
        state.selectedChildId = child.id;
        renderChildrenList();
        await loadSelectedChildData();
      });
      list.appendChild(row);
    });

    const selected = state.children.find((c) => c.id === state.selectedChildId);
    if (selected) {
      $("selectedChildMeta").classList.remove("hidden");
      $("selectedDeviceToken").textContent = selected.deviceToken;
      $("childIntervalSelect").value =
        selected.manualIntervalSec != null ? String(selected.manualIntervalSec) : "";
    }
  }

  $("addChildForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const data = await api("/children", {
        method: "POST",
        body: JSON.stringify({
          name: $("childNameInput").value,
          deviceId: $("childDeviceInput").value,
        }),
      });
      $("childNameInput").value = "";
      state.selectedChildId = data.child.id;
      await loadChildren();
    } catch (err) {
      alert(err.message);
    }
  });

  $("copyDeviceTokenBtn").addEventListener("click", () => {
    navigator.clipboard?.writeText($("selectedDeviceToken").textContent);
    $("copyDeviceTokenBtn").textContent = "Copied!";
    setTimeout(() => ($("copyDeviceTokenBtn").textContent = "Copy"), 1200);
  });

  $("saveIntervalBtn").addEventListener("click", async () => {
    if (!state.selectedChildId) return;
    const raw = $("childIntervalSelect").value;
    const intervalSec = raw === "" ? null : Number(raw);
    try {
      const data = await api(`/children/${state.selectedChildId}/interval`, {
        method: "PATCH",
        body: JSON.stringify({ intervalSec }),
      });
      const idx = state.children.findIndex((c) => c.id === state.selectedChildId);
      if (idx >= 0 && data?.child) {
        state.children[idx] = data.child;
      }
      $("saveIntervalBtn").textContent = "Saved!";
      setTimeout(() => ($("saveIntervalBtn").textContent = "Save"), 1400);
    } catch (err) {
      alert(err.message);
    }
  });

  $("deleteChildBtn").addEventListener("click", async () => {
    if (!state.selectedChildId) return;
    if (!confirm("Remove this child and all their location history & safe zones?")) return;
    await api(`/children/${state.selectedChildId}`, { method: "DELETE" });
    await loadChildren();
  });

  async function loadSelectedChildData() {
    if (!state.selectedChildId) return;
    const [gfData, latestData, histData] = await Promise.all([
      api(`/children/${state.selectedChildId}/geofences`),
      api(`/children/${state.selectedChildId}/location/latest`),
      api(`/children/${state.selectedChildId}/location/history?limit=100`),
    ]);

    state.geofences = gfData.geofences || [];
    state.latestLocation = latestData.latest || null;
    state.deviceState = latestData.deviceState || null;
    state.trailPoints = (histData.points || []).map((p) => [p.latitude, p.longitude]);

    renderGeofences();
    renderTelemetry();
    renderMapChild(true);
  }

  function clearSelectedChildUi() {
    state.geofences = [];
    state.latestLocation = null;
    state.deviceState = null;
    state.trailPoints = [];
    renderGeofences();
    renderTelemetry();
    renderMapChild(false);
  }

  // --- Telemetry ---
  function renderTelemetry() {
    const loc = state.latestLocation;
    const ds = state.deviceState;

    if (!loc) {
      $("zoneStatusBadge").textContent = "NO DATA";
      $("zoneStatusBadge").className = "pill pill-idle";
      $("locationUnknownBanner").classList.add("hidden");
      $("telCoords").textContent = "--";
      $("telAccuracy").textContent = "--";
      $("telBattery").textContent = "--";
      $("telInterval").textContent = "--";
      $("telEdgeDist").textContent = "--";
      $("telProvider").textContent = "--";
      $("telLastUpdate").textContent = "--";
      return;
    }

    const status = loc.zoneStatus || "UNKNOWN";
    $("zoneStatusBadge").textContent = status.replace("_", " ");
    $("zoneStatusBadge").className =
      status === "SAFE" || status === "NO_GEOFENCE"
        ? "pill pill-safe"
        : status === "OUTSIDE"
          ? "pill pill-danger"
          : "pill pill-warn";

    if (ds?.isLocationUnknown || status === "LOW_ACCURACY") {
      $("locationUnknownBanner").classList.remove("hidden");
    } else {
      $("locationUnknownBanner").classList.add("hidden");
    }

    $("telCoords").textContent = `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`;
    $("telAccuracy").textContent = `±${Number(loc.accuracyMeters).toFixed(1)} m`;
    $("telBattery").textContent =
      loc.batteryPercent >= 0 ? `${loc.batteryPercent}%` : "--";
    $("telInterval").textContent = `${loc.samplingIntervalSec}s`;
    $("telEdgeDist").textContent =
      loc.distanceToEdgeMeters !== null && loc.distanceToEdgeMeters !== undefined
        ? `${Number(loc.distanceToEdgeMeters).toFixed(0)} m`
        : "--";
    $("telProvider").textContent = loc.provider || "--";
    $("telLastUpdate").textContent = loc.timestampUtc || "--";
  }

  function renderMapChild(centerMap) {
    if (!map) return;

    if (trailPolyline) {
      trailPolyline.setLatLngs(state.showTrail ? state.trailPoints : []);
    }

    const loc = state.latestLocation;
    if (!loc) {
      if (childMarker) {
        map.removeLayer(childMarker);
        childMarker = null;
      }
      if (accuracyCircle) {
        map.removeLayer(accuracyCircle);
        accuracyCircle = null;
      }
      return;
    }

    const latlng = [loc.latitude, loc.longitude];
    if (!childMarker) {
      childMarker = L.marker(latlng).addTo(map);
    } else {
      childMarker.setLatLng(latlng);
    }
    childMarker.bindPopup(
      `<strong>${escapeHtml(loc.deviceId)}</strong><br/>Status: ${loc.zoneStatus}<br/>Accuracy: ±${Number(loc.accuracyMeters).toFixed(1)}m<br/>Interval: ${loc.samplingIntervalSec}s`
    );

    if (!accuracyCircle) {
      accuracyCircle = L.circle(latlng, {
        radius: Math.max(5, loc.accuracyMeters || 10),
        color: "#0284c7",
        weight: 1,
        fillOpacity: 0.15,
      }).addTo(map);
    } else {
      accuracyCircle.setLatLng(latlng);
      accuracyCircle.setRadius(Math.max(5, loc.accuracyMeters || 10));
    }

    if (centerMap) {
      map.setView(latlng, Math.max(map.getZoom(), 15));
    }
  }

  $("centerChildBtn").addEventListener("click", () => {
    if (state.latestLocation && map) {
      map.setView([state.latestLocation.latitude, state.latestLocation.longitude], 16);
    }
  });

  $("toggleTrailBtn").addEventListener("click", () => {
    state.showTrail = !state.showTrail;
    $("toggleTrailBtn").textContent = `Trail: ${state.showTrail ? "ON" : "OFF"}`;
    renderMapChild(false);
  });

  $("toggleSimBtn").addEventListener("click", () => {
    state.simulateMode = !state.simulateMode;
    $("toggleSimBtn").textContent = `Simulate GPS Click: ${state.simulateMode ? "ON" : "OFF"}`;
    $("toggleSimBtn").className = state.simulateMode
      ? "btn btn-sm btn-primary"
      : "btn btn-sm btn-outline";
    $("mapModeBanner").textContent = state.simulateMode
      ? "Click anywhere on the map to send a simulated GPS point for the selected child."
      : "";
  });

  async function sendSimulatedPoint(lat, lng) {
    const child = state.children.find((c) => c.id === state.selectedChildId);
    if (!child) {
      alert("Select or add a child first.");
      return;
    }
    state.simSequence += 1;
    try {
      await fetch("/api/v1/locations", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Token": child.deviceToken,
        },
        body: JSON.stringify({
          deviceId: child.deviceId,
          sequenceNumber: state.simSequence,
          timestampUtc: new Date().toISOString(),
          latitude: lat,
          longitude: lng,
          accuracyMeters: 8,
          altitudeMeters: 10,
          speedMps: 1.2,
          provider: "web-simulator",
          batteryPercent: 85,
          samplingIntervalSec: 10,
        }),
      });
    } catch (err) {
      alert("Simulation failed: " + err.message);
    }
  }

  // --- Geofence Editor ---
  $("modeCircleBtn").addEventListener("click", () => {
    state.drawMode = "CIRCLE";
    $("modeCircleBtn").className = "btn btn-sm btn-primary flex-1";
    $("modePolyBtn").className = "btn btn-sm btn-outline flex-1";
    $("circleControls").classList.remove("hidden");
    $("polyControls").classList.add("hidden");
    renderPreview();
  });

  $("modePolyBtn").addEventListener("click", () => {
    state.drawMode = "POLYGON_4";
    $("modePolyBtn").className = "btn btn-sm btn-primary flex-1";
    $("modeCircleBtn").className = "btn btn-sm btn-outline flex-1";
    $("polyControls").classList.remove("hidden");
    $("circleControls").classList.add("hidden");
    renderPreview();
  });

  $("gfRadiusRange").addEventListener("input", () => {
    $("radiusValueLabel").textContent = `${$("gfRadiusRange").value} m`;
    renderPreview();
  });

  $("clearPolyBtn").addEventListener("click", () => {
    state.polyPoints = [];
    $("polyHint").textContent = "Click 4 points on the map (0/4 picked).";
    renderPreview();
  });

  $("geofenceForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.selectedChildId) {
      alert("Add or select a child first.");
      return;
    }
    const body = {
      name: $("gfNameInput").value,
      type: state.drawMode,
      activeStartUtc: $("gfStartUtc").value.trim() || null,
      activeEndUtc: $("gfEndUtc").value.trim() || null,
    };

    if (state.drawMode === "CIRCLE") {
      if (!state.circleCenter) {
        alert("Click on the map to choose the circle center first.");
        return;
      }
      body.centerLat = state.circleCenter.lat;
      body.centerLng = state.circleCenter.lng;
      body.radiusMeters = Number($("gfRadiusRange").value);
    } else {
      if (state.polyPoints.length !== 4) {
        alert("Click exactly 4 points on the map for a four-point safe zone.");
        return;
      }
      body.points = state.polyPoints;
    }

    try {
      await api(`/children/${state.selectedChildId}/geofences`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      $("gfNameInput").value = "";
      state.circleCenter = null;
      state.polyPoints = [];
      $("circleHint").textContent = "Click on the map to pick circle center.";
      $("polyHint").textContent = "Click 4 points on the map (0/4 picked).";
      previewLayer?.clearLayers();
      await loadSelectedChildData();
    } catch (err) {
      alert(err.message);
    }
  });

  function renderGeofences() {
    if (geofencesLayer) geofencesLayer.clearLayers();
    const list = $("geofenceList");
    list.innerHTML = "";

    if (state.geofences.length === 0) {
      list.innerHTML = `<div class="muted small">No safe zones defined for this child yet.</div>`;
      return;
    }

    state.geofences.forEach((gf) => {
      // Draw on map
      const color = gf.isActive ? "#15803d" : "#94a3b8";
      if (geofencesLayer) {
        if (gf.type === "CIRCLE" && gf.centerLat !== null) {
          L.circle([gf.centerLat, gf.centerLng], {
            radius: gf.radiusMeters,
            color,
            fillOpacity: 0.12,
          })
            .bindTooltip(`${gf.name} (${gf.radiusMeters}m)`)
            .addTo(geofencesLayer);
        } else if (gf.type === "POLYGON_4" && Array.isArray(gf.points)) {
          L.polygon(
            gf.points.map((p) => [p.lat, p.lng]),
            { color, fillOpacity: 0.12 }
          )
            .bindTooltip(gf.name)
            .addTo(geofencesLayer);
        }
      }

      // Render card item
      const item = document.createElement("div");
      item.className = "item-row";
      const desc =
        gf.type === "CIRCLE"
          ? `Circle • ${gf.radiusMeters} m`
          : "4-Point Polygon";
      const hours =
        gf.activeStartUtc && gf.activeEndUtc
          ? ` • ${gf.activeStartUtc}–${gf.activeEndUtc} UTC`
          : "";
      item.innerHTML = `
        <div>
          <strong>${escapeHtml(gf.name)}</strong>
          <div class="small muted">${desc}${hours}</div>
        </div>
        <div class="row-gap">
          <button type="button" class="btn btn-xs btn-outline toggle-gf-btn">${
            gf.isActive ? "Pause" : "Enable"
          }</button>
          <button type="button" class="btn btn-xs btn-danger del-gf-btn">Del</button>
        </div>
      `;

      item.querySelector(".toggle-gf-btn").addEventListener("click", (ev) => {
        ev.stopPropagation();
        promptReauth(
          `Enter your password to ${gf.isActive ? "pause" : "enable"} "${gf.name}".`,
          async (password) => {
            await api(`/children/${state.selectedChildId}/geofences/${gf.id}`, {
              method: "PUT",
              body: JSON.stringify({
                isActive: !gf.isActive,
                reauthPassword: password,
              }),
            });
            await loadSelectedChildData();
          }
        );
      });

      item.querySelector(".del-gf-btn").addEventListener("click", (ev) => {
        ev.stopPropagation();
        promptReauth(
          `Enter your password to delete safe zone "${gf.name}".`,
          async (password) => {
            await api(`/children/${state.selectedChildId}/geofences/${gf.id}`, {
              method: "DELETE",
              body: JSON.stringify({ reauthPassword: password }),
            });
            await loadSelectedChildData();
          }
        );
      });

      list.appendChild(item);
    });
  }

  // --- Re-Auth & Audit Modals ---
  function promptReauth(desc, onConfirm) {
    $("reauthDesc").textContent = desc;
    $("reauthPasswordInput").value = "";
    state.reauthAction = onConfirm;
    $("reauthModal").classList.remove("hidden");
  }

  $("reauthCancelBtn").addEventListener("click", () => {
    state.reauthAction = null;
    $("reauthModal").classList.add("hidden");
  });

  $("reauthForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const pwd = $("reauthPasswordInput").value;
    const action = state.reauthAction;
    try {
      if (action) await action(pwd);
      $("reauthModal").classList.add("hidden");
      state.reauthAction = null;
    } catch (err) {
      alert(err.message);
    }
  });

  $("viewAuditBtn").addEventListener("click", async () => {
    if (!state.selectedChildId) return;
    const data = await api(`/children/${state.selectedChildId}/geofences/audit`);
    const body = $("auditLogBody");
    body.innerHTML = "";
    if (!data.auditLogs || data.auditLogs.length === 0) {
      body.innerHTML = `<div class="muted small">No safe-zone audit entries yet.</div>`;
    } else {
      data.auditLogs.forEach((log) => {
        const div = document.createElement("div");
        div.className = "audit-entry";
        div.innerHTML = `
          <div><strong>${escapeHtml(log.action)}</strong> — <span class="muted">${escapeHtml(log.createdAtUtc)}</span></div>
          <pre style="margin:4px 0 0;white-space:pre-wrap;">${escapeHtml(JSON.stringify(log.details))}</pre>
        `;
        body.appendChild(div);
      });
    }
    $("auditModal").classList.remove("hidden");
  });

  $("auditCloseBtn").addEventListener("click", () => {
    $("auditModal").classList.add("hidden");
  });

  // --- Notifications ---
  async function loadNotifications() {
    const data = await api("/notifications?limit=50");
    state.notifications = data.notifications || [];
    renderNotifications();
  }

  function renderNotifications() {
    const list = $("notificationsList");
    list.innerHTML = "";
    const unread = state.notifications.filter((n) => !n.acknowledged).length;
    $("unreadBadge").textContent = String(unread);
    $("unreadBadge").className = unread > 0 ? "pill pill-danger" : "pill pill-idle";

    if (state.notifications.length === 0) {
      list.innerHTML = `<div class="muted small">No alerts yet.</div>`;
      return;
    }

    state.notifications.forEach((n) => {
      const card = document.createElement("div");
      card.className = `alert-item ${n.severity} ${n.acknowledged ? "acked" : ""}`;
      card.innerHTML = `
        <div class="row-between">
          <span class="pill ${
            n.severity === "CRITICAL"
              ? "pill-danger"
              : n.severity === "WARNING"
                ? "pill-warn"
                : "pill-idle"
          }">${escapeHtml(n.severity)}</span>
          <span class="small muted">${escapeHtml(n.deliveredVia)}</span>
        </div>
        <div style="margin-top:6px;"><strong>${escapeHtml(n.title)}</strong></div>
        <div class="small muted" style="margin-top:3px;">${escapeHtml(n.message)}</div>
        <div class="row-between mt-6">
          <span class="small muted">${escapeHtml(n.createdAtUtc)}</span>
          ${
            n.acknowledged
              ? `<span class="small muted">Acked</span>`
              : `<button type="button" class="btn btn-xs btn-outline ack-btn">Ack</button>`
          }
        </div>
      `;
      const ackBtn = card.querySelector(".ack-btn");
      if (ackBtn) {
        ackBtn.addEventListener("click", async () => {
          await api(`/notifications/${n.id}/ack`, { method: "POST" });
          n.acknowledged = true;
          renderNotifications();
        });
      }
      list.appendChild(card);
    });
  }

  $("ackAllBtn").addEventListener("click", async () => {
    await api("/notifications/ack-all", { method: "POST" });
    state.notifications.forEach((n) => (n.acknowledged = true));
    renderNotifications();
  });

  // --- SSE Real-Time Stream ---
  function connectSse() {
    if (state.sse) state.sse.close();
    const url = `/api/v1/events/stream?token=${encodeURIComponent(state.token)}`;
    const es = new EventSource(url);
    state.sse = es;

    es.addEventListener("connected", () => {
      $("sseStatusPill").textContent = "Live SSE";
      $("sseStatusPill").className = "pill pill-safe";
    });

    es.addEventListener("location_update", (ev) => {
      const data = JSON.parse(ev.data);
      if (data.childId === state.selectedChildId) {
        state.latestLocation = data;
        state.deviceState = {
          ...(state.deviceState || {}),
          isLocationUnknown: data.isLocationUnknown,
        };
        state.trailPoints.push([data.latitude, data.longitude]);
        if (state.trailPoints.length > 200) state.trailPoints.shift();
        renderTelemetry();
        renderMapChild(false);
      }
    });

    es.addEventListener("notification", (ev) => {
      const notif = JSON.parse(ev.data);
      state.notifications.unshift(notif);
      renderNotifications();
    });

    es.addEventListener("notification_updated", (ev) => {
      const updated = JSON.parse(ev.data);
      const idx = state.notifications.findIndex((n) => n.id === updated.id);
      if (idx >= 0) {
        state.notifications[idx] = updated;
        renderNotifications();
      }
    });

    es.addEventListener("child_config_updated", (ev) => {
      const cfg = JSON.parse(ev.data);
      const child = state.children.find((c) => c.id === cfg.childId);
      if (child) {
        child.manualIntervalSec = cfg.manualIntervalSec ?? null;
        if (child.id === state.selectedChildId) {
          $("childIntervalSelect").value =
            child.manualIntervalSec != null ? String(child.manualIntervalSec) : "";
        }
      }
    });

    es.onerror = () => {
      $("sseStatusPill").textContent = "Reconnecting...";
      $("sseStatusPill").className = "pill pill-warn";
    };
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Auto-resume session if token exists
  if (state.token) {
    api("/auth/me")
      .then((data) => {
        state.parent = data.parent;
        localStorage.setItem(PARENT_KEY, JSON.stringify(state.parent));
        enterDashboard();
      })
      .catch(() => logout());
  }
})();
