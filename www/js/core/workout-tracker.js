(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FitCore = root.FitCore || {};
    root.FitCore.WorkoutTracker = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SPORT_CATALOG = {
    outdoor_run: {
      id: 'outdoor_run',
      category: 'run',
      label: '户外跑步',
      shortLabel: '跑步',
      environment: 'outdoor',
      supportsGps: true,
      supportsIndoorSwitch: true,
      indoorCounterpart: 'treadmill_run',
      met: 9.0,
      maxSpeedMs: 12.0,
      unitType: 'km',
      monthlyDefaultGoal: 30,
      color: '#34C759'
    },
    treadmill_run: {
      id: 'treadmill_run',
      category: 'run',
      label: '跑步机跑步',
      shortLabel: '跑步',
      environment: 'indoor',
      supportsGps: false,
      supportsIndoorSwitch: true,
      outdoorCounterpart: 'outdoor_run',
      met: 8.5,
      maxSpeedMs: 12.0,
      unitType: 'km',
      monthlyDefaultGoal: 30,
      color: '#34C759'
    },
    treadmill_incline: {
      id: 'treadmill_incline',
      category: 'incline',
      label: '跑步机爬坡',
      shortLabel: '爬坡',
      environment: 'indoor',
      supportsGps: false,
      supportsIndoorSwitch: false,
      met: 8.0,
      unitType: 'hours',
      monthlyDefaultGoal: 12,
      color: '#FF3B30'
    },
    stairmaster: {
      id: 'stairmaster',
      category: 'stairmaster',
      label: '爬楼机',
      shortLabel: '爬楼机',
      environment: 'indoor',
      supportsGps: false,
      supportsIndoorSwitch: false,
      met: 8.8,
      unitType: 'hours',
      monthlyDefaultGoal: 10,
      color: '#FF9500'
    },
    strength_training: {
      id: 'strength_training',
      category: 'strength',
      label: '力量训练',
      shortLabel: '力量训练',
      environment: 'indoor',
      supportsGps: false,
      supportsIndoorSwitch: false,
      met: 5.8,
      unitType: 'sessions',
      monthlyDefaultGoal: 12,
      color: '#007AFF'
    },
    swimming: {
      id: 'swimming',
      category: 'swimming',
      label: '游泳',
      shortLabel: '游泳',
      environment: 'indoor',
      supportsGps: false,
      supportsIndoorSwitch: false,
      met: 7.8,
      unitType: 'km',
      monthlyDefaultGoal: 10,
      color: '#06B6D4'
    },
    hiking: {
      id: 'hiking',
      category: 'hiking',
      label: '爬山徒步',
      shortLabel: '爬山',
      environment: 'outdoor',
      supportsGps: true,
      supportsIndoorSwitch: false,
      met: 6.8,
      maxSpeedMs: 6.0,
      unitType: 'km',
      monthlyDefaultGoal: 20,
      color: '#34C759'
    },
    walking: {
      id: 'walking',
      category: 'walking',
      label: '户外健走',
      shortLabel: '健走',
      environment: 'outdoor',
      supportsGps: true,
      supportsIndoorSwitch: true,
      indoorCounterpart: 'treadmill_incline',
      met: 4.5,
      maxSpeedMs: 5.0,
      unitType: 'km',
      monthlyDefaultGoal: 40,
      color: '#34C759'
    },
    cycling: {
      id: 'cycling',
      category: 'cycling',
      label: '骑行',
      shortLabel: '骑行',
      environment: 'outdoor',
      supportsGps: true,
      supportsIndoorSwitch: false,
      met: 7.5,
      maxSpeedMs: 22.0,
      unitType: 'km',
      monthlyDefaultGoal: 60,
      color: '#007AFF'
    }
  };

  function estimateWorkoutBurn({ activityType, durationMin, weightKg, inclinePct, speedKmh, level }) {
    const sport = SPORT_CATALOG[activityType] || SPORT_CATALOG.outdoor_run;
    const mins = Math.max(0, Number(durationMin) || 0);
    const kg = Math.max(35, Number(weightKg) || 70);
    let met = sport.met;

    if (activityType === 'treadmill_incline') {
      const inc = Number(inclinePct) || 12;
      const spd = Number(speedKmh) || 5.0;
      met = Math.max(4.5, Math.min(12.5, 3.5 + inc * 0.28 + (spd - 4.0) * 0.9));
    } else if (activityType === 'stairmaster' && level != null) {
      met = Math.max(5.5, Math.min(13.0, 5.5 + Number(level) * 0.55));
    } else if ((activityType === 'outdoor_run' || activityType === 'treadmill_run') && speedKmh != null) {
      met = Math.max(6.0, Math.min(14.5, Number(speedKmh) * 1.05));
    }

    // Standard ACSM kcal/min formula: MET * 3.5 * kg / 200
    return Math.round((met * 3.5 * kg / 200) * mins);
  }

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  function createEmptyTrack() {
    return {
      points: [], // [{ lat, lon, altitudeM, timestampMs }]
      distanceMeters: 0,
      elevationGainM: 0,
      lastPoint: null
    };
  }

  function appendGpsPoint(trackState, sample, activityType) {
    const state = trackState || createEmptyTrack();
    if (!sample || typeof sample.lat !== 'number' || typeof sample.lon !== 'number') {
      return state;
    }
    const accuracy = sample.accuracyM != null ? Number(sample.accuracyM) : 10;
    if (accuracy > 45) {
      return state;
    }

    const sport = SPORT_CATALOG[activityType] || SPORT_CATALOG.outdoor_run;
    const maxSpeedMs = sport.maxSpeedMs || 12.0;
    const ts = Number(sample.timestampMs) || Date.now();
    const alt = sample.altitudeM != null && !Number.isNaN(Number(sample.altitudeM)) ? Number(sample.altitudeM) : null;

    if (!state.lastPoint) {
      const first = { lat: sample.lat, lon: sample.lon, altitudeM: alt, timestampMs: ts };
      return {
        points: [first],
        distanceMeters: 0,
        elevationGainM: 0,
        lastPoint: first
      };
    }

    const dist = haversineMeters(state.lastPoint.lat, state.lastPoint.lon, sample.lat, sample.lon);
    if (dist < 3.0) {
      return state;
    }

    const dtSec = Math.max(0.5, (ts - state.lastPoint.timestampMs) / 1000);
    const speedMs = dist / dtSec;
    if (speedMs > maxSpeedMs) {
      return state;
    }

    let elevGain = state.elevationGainM;
    if (alt != null && state.lastPoint.altitudeM != null) {
      const dAlt = alt - state.lastPoint.altitudeM;
      if (dAlt > 1.5 && dAlt < 60) {
        elevGain = Number((elevGain + dAlt).toFixed(1));
      }
    }

    const pt = { lat: sample.lat, lon: sample.lon, altitudeM: alt, timestampMs: ts };
    return {
      points: state.points.concat([pt]),
      distanceMeters: state.distanceMeters + dist,
      elevationGainM: Math.round(elevGain),
      lastPoint: pt
    };
  }

  function formatPace(distanceKm, durationSec) {
    const km = Number(distanceKm) || 0;
    const sec = Number(durationSec) || 0;
    if (km < 0.05 || sec <= 0) return "--'--\"";
    const secPerKm = Math.round(sec / km);
    const m = Math.floor(secPerKm / 60);
    const s = secPerKm % 60;
    if (m > 59) return "--'--\"";
    return `${m}'${String(s).padStart(2, '0')}"`;
  }

  function simplifyRoutePoints(points, maxPoints) {
    const cap = maxPoints || 120;
    if (!Array.isArray(points) || points.length === 0) return [];
    const normalized = points.map((p) => (Array.isArray(p) ? [Number(p[0].toFixed(5)), Number(p[1].toFixed(5))] : [Number(p.lat.toFixed(5)), Number(p.lon.toFixed(5))]));
    if (normalized.length <= cap) return normalized;
    const out = [];
    const step = (normalized.length - 1) / (cap - 1);
    for (let i = 0; i < cap; i++) {
      out.push(normalized[Math.round(i * step)]);
    }
    return out;
  }

  return {
    SPORT_CATALOG,
    estimateWorkoutBurn,
    haversineMeters,
    createEmptyTrack,
    appendGpsPoint,
    formatPace,
    simplifyRoutePoints
  };
}));
