(function (root) {
  'use strict';

  function createSessionController({ activityType, weightKg, inclinePct, speedKmh, level, onTick, onGpsError }) {
    const WorkoutTracker = root.FitCore.WorkoutTracker;
    const sport = WorkoutTracker.SPORT_CATALOG[activityType] || WorkoutTracker.SPORT_CATALOG.outdoor_run;

    let running = false;
    let paused = false;
    let elapsedSec = 0;
    let timerHandle = null;
    let simHandle = null;
    let watchId = null;
    let wakeLock = null;
    let track = WorkoutTracker.createEmptyTrack();
    let gpsStatus = sport.supportsGps ? 'waiting' : 'indoor';
    let params = {
      inclinePct: inclinePct || 12,
      speedKmh: speedKmh || (activityType === 'treadmill_incline' ? 5.2 : 8.0),
      level: level || 7
    };

    async function acquireWakeLock() {
      try {
        if (navigator.wakeLock && navigator.wakeLock.request) {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch (_e) {
        wakeLock = null;
      }
    }

    function releaseWakeLock() {
      try {
        if (wakeLock && wakeLock.release) wakeLock.release();
      } catch (_e) {
        // ignore
      }
      wakeLock = null;
    }

    function getSnapshot() {
      const distanceKm = Number((track.distanceMeters / 1000).toFixed(2));
      const durationMin = Math.max(1, Math.round(elapsedSec / 60));
      const burnKcal = elapsedSec < 15
        ? 0
        : WorkoutTracker.estimateWorkoutBurn({
          activityType,
          durationMin: elapsedSec / 60,
          weightKg,
          inclinePct: params.inclinePct,
          speedKmh: params.speedKmh,
          level: params.level
        });
      return {
        running,
        paused,
        activityType,
        elapsedSec,
        durationMin,
        distanceKm,
        elevationGainM: track.elevationGainM,
        avgPace: WorkoutTracker.formatPace(distanceKm, elapsedSec),
        burnKcal,
        gpsStatus,
        points: track.points,
        params: { ...params }
      };
    }

    function emit() {
      if (typeof onTick === 'function') onTick(getSnapshot());
    }

    function startGpsWatch() {
      if (!sport.supportsGps) return;
      if (!navigator.geolocation) {
        gpsStatus = 'unavailable';
        if (typeof onGpsError === 'function') onGpsError('当前浏览器不支持 GPS 定位，已切换纯计时模式（可点「模拟定位」测试路线）');
        return;
      }
      gpsStatus = 'locating';
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (paused) return;
          gpsStatus = 'locked';
          track = WorkoutTracker.appendGpsPoint(track, {
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            altitudeM: pos.coords.altitude,
            accuracyM: pos.coords.accuracy,
            timestampMs: pos.timestamp || Date.now()
          }, activityType);
          emit();
        },
        (err) => {
          gpsStatus = 'error';
          if (typeof onGpsError === 'function') {
            onGpsError(err && err.message ? `定位提示：${err.message}` : '暂未获取到 GPS 信号，室内或桌面测试可点击「模拟轨迹」');
          }
          emit();
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
      );
    }

    function stopGpsWatch() {
      if (watchId != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
      watchId = null;
      if (simHandle) {
        clearInterval(simHandle);
        simHandle = null;
      }
    }

    function start() {
      if (running) return;
      running = true;
      paused = false;
      acquireWakeLock();
      startGpsWatch();
      timerHandle = setInterval(() => {
        if (!paused) {
          elapsedSec += 1;
          emit();
        }
      }, 1000);
      emit();
    }

    function pause() {
      paused = true;
      emit();
    }

    function resume() {
      paused = false;
      acquireWakeLock();
      emit();
    }

    function updateParams(next) {
      params = { ...params, ...next };
      emit();
    }

    // Helpful for desktop browser trial preview when user wants to watch outdoor GPS drawing live
    function startSimulatedRoute() {
      if (!sport.supportsGps) return;
      stopGpsWatch();
      gpsStatus = 'simulated';
      let step = 0;
      let lat = 31.2304;
      let lon = 121.4737;
      let alt = 12;
      const baseTs = Date.now();
      track = WorkoutTracker.appendGpsPoint(track, { lat, lon, altitudeM: alt, accuracyM: 5, timestampMs: baseTs }, activityType);
      emit();
      simHandle = setInterval(() => {
        if (paused || !running) return;
        step += 1;
        const angle = step * 0.22;
        lat += Math.cos(angle) * 0.00011;
        lon += Math.sin(angle) * 0.00013;
        if (activityType === 'hiking') alt += (step % 3 === 0 ? 2.5 : 0.4);
        track = WorkoutTracker.appendGpsPoint(track, {
          lat,
          lon,
          altitudeM: alt,
          accuracyM: 6,
          timestampMs: baseTs + step * 3500
        }, activityType);
        emit();
      }, 1500);
    }

    function stop() {
      running = false;
      paused = false;
      if (timerHandle) clearInterval(timerHandle);
      timerHandle = null;
      stopGpsWatch();
      releaseWakeLock();
      const snap = getSnapshot();
      snap.simplifiedRoute = WorkoutTracker.simplifyRoutePoints(track.points, 120);
      return snap;
    }

    return {
      start,
      pause,
      resume,
      stop,
      updateParams,
      startSimulatedRoute,
      getSnapshot
    };
  }

  root.FitApp = root.FitApp || {};
  root.FitApp.GpsSession = {
    createSessionController
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
