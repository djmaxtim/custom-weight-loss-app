(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FitCore = root.FitCore || {};
    root.FitCore.NutritionMath = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function parseDateStr(dateStr) {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function formatDateStr(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDays(dateStr, deltaDays) {
    const d = parseDateStr(dateStr);
    d.setDate(d.getDate() + deltaDays);
    return formatDateStr(d);
  }

  function diffDays(dateA, dateB) {
    const ms = parseDateStr(dateB).getTime() - parseDateStr(dateA).getTime();
    return Math.round(ms / 86400000);
  }

  function getDateRange(endDateStr, countDays) {
    const out = [];
    for (let i = countDays - 1; i >= 0; i--) {
      out.push(addDays(endDateStr, -i));
    }
    return out;
  }

  function calculateBMR({ gender, weightKg, heightCm, age }) {
    const w = Math.max(30, Number(weightKg) || 65);
    const h = Math.max(120, Number(heightCm) || 170);
    const a = Math.max(14, Number(age) || 30);
    const base = 10 * w + 6.25 * h - 5 * a;
    return Math.round(gender === 'female' ? base - 161 : base + 5);
  }

  function calculateBaseTDEE(profile, effectiveWeightKg) {
    const bmr = calculateBMR({
      gender: profile.gender,
      weightKg: effectiveWeightKg != null ? effectiveWeightKg : profile.startWeightKg,
      heightCm: profile.heightCm,
      age: profile.age
    });
    const neat = Number(profile.neatFactor) || 1.2;
    return Math.round(bmr * neat);
  }

  function calculateCalorieFloor(profile, effectiveWeightKg) {
    const bmr = calculateBMR({
      gender: profile.gender,
      weightKg: effectiveWeightKg != null ? effectiveWeightKg : profile.startWeightKg,
      heightCm: profile.heightCm,
      age: profile.age
    });
    const minHard = profile.gender === 'female' ? 1200 : 1500;
    return Math.max(Math.round(bmr * 0.9), minHard);
  }

  function calculateMacroTargets(dailyCalorieTarget, profile) {
    const targetKcal = Math.max(1200, Math.round(Number(dailyCalorieTarget) || 1800));
    const targetWeight = Number(profile.targetWeightKg) || Number(profile.startWeightKg) || 65;
    const proteinPerKg = Number(profile.proteinPerKgTarget) || 1.6;
    const proteinG = Math.round(Math.max(targetWeight * proteinPerKg, (targetKcal * 0.22) / 4));
    const fatG = Math.round((targetKcal * 0.25) / 9);
    const remainingKcal = Math.max(0, targetKcal - proteinG * 4 - fatG * 9);
    const carbsG = Math.round(remainingKcal / 4);
    return { proteinG, carbsG, fatG };
  }

  function calculateMovingAverageSeries(dates, dailyLogs, windowDays) {
    const win = Math.max(1, Number(windowDays) || 7);
    const logs = dailyLogs || {};
    return dates.map((dateStr) => {
      const raw = logs[dateStr] && logs[dateStr].weightKg != null ? Number(logs[dateStr].weightKg) : null;
      const samples = [];
      for (let offset = win - 1; offset >= 0; offset--) {
        const d = addDays(dateStr, -offset);
        const w = logs[d] && logs[d].weightKg != null ? Number(logs[d].weightKg) : null;
        if (w != null && !Number.isNaN(w) && w > 0) {
          samples.push(w);
        }
      }
      const ma7 = samples.length > 0
        ? Number((samples.reduce((a, b) => a + b, 0) / samples.length).toFixed(2))
        : null;
      return { date: dateStr, rawWeight: raw, ma7 };
    });
  }

  function getEffectiveWeightForDate(dateStr, dailyLogs, startWeightKg) {
    const logs = dailyLogs || {};
    const windowWeights = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = addDays(dateStr, -offset);
      const w = logs[d] && logs[d].weightKg != null ? Number(logs[d].weightKg) : null;
      if (w != null && !Number.isNaN(w) && w > 0) {
        windowWeights.push(w);
      }
    }
    if (windowWeights.length >= 3) {
      return Number((windowWeights.reduce((a, b) => a + b, 0) / windowWeights.length).toFixed(2));
    }
    if (windowWeights.length > 0) {
      return windowWeights[windowWeights.length - 1];
    }
    // Search backwards up to 90 days for latest recorded weight
    const pastDates = Object.keys(logs)
      .filter((d) => d <= dateStr && logs[d] && logs[d].weightKg != null && Number(logs[d].weightKg) > 0)
      .sort();
    if (pastDates.length > 0) {
      return Number(logs[pastDates[pastDates.length - 1]].weightKg);
    }
    return Number(startWeightKg) || 70;
  }

  function sumDayMeals(dayLog) {
    const meals = (dayLog && Array.isArray(dayLog.meals)) ? dayLog.meals : [];
    return meals.reduce((acc, m) => {
      acc.intakeKcal += Math.max(0, Math.round(Number(m.totalKcal) || 0));
      acc.proteinG += Math.max(0, Number(m.proteinG) || 0);
      acc.carbsG += Math.max(0, Number(m.carbsG) || 0);
      acc.fatG += Math.max(0, Number(m.fatG) || 0);
      return acc;
    }, { intakeKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
  }

  function sumDayWorkouts(dayLog) {
    const workouts = (dayLog && Array.isArray(dayLog.workouts)) ? dayLog.workouts : [];
    return workouts.reduce((acc, w) => {
      if (w.completed === false) return acc;
      acc.burnKcal += Math.max(0, Math.round(Number(w.burnKcal) || 0));
      acc.durationMin += Math.max(0, Math.round(Number(w.actualMin != null ? w.actualMin : w.plannedMin) || 0));
      return acc;
    }, { burnKcal: 0, durationMin: 0 });
  }

  function calculateBodyComposition(weightKg, bodyFatPct) {
    const w = Number(weightKg);
    const bf = Number(bodyFatPct);
    if (!w || w <= 0 || Number.isNaN(bf) || bf <= 0 || bf >= 75) {
      return { fatMassKg: null, leanMassKg: null };
    }
    const fatMassKg = Number(((w * bf) / 100).toFixed(2));
    const leanMassKg = Number((w - fatMassKg).toFixed(2));
    return { fatMassKg, leanMassKg };
  }

  function calculateBodyFatSeries(dates, dailyLogs) {
    const logs = dailyLogs || {};
    return dates.map((dateStr) => {
      const bf = logs[dateStr] && logs[dateStr].bodyFatPct != null ? Number(logs[dateStr].bodyFatPct) : null;
      return { date: dateStr, bodyFatPct: (bf != null && !Number.isNaN(bf) && bf > 0) ? bf : null };
    });
  }

  function calculateDailyLedger(dateStr, { profile, dailyLogs }) {
    const logs = dailyLogs || {};
    const dayLog = logs[dateStr] || { meals: [], workouts: [] };
    const weightKg = getEffectiveWeightForDate(dateStr, logs, profile.startWeightKg);
    const bodyFatPct = dayLog.bodyFatPct != null && Number(dayLog.bodyFatPct) > 0 ? Number(dayLog.bodyFatPct) : null;
    const bodyComp = calculateBodyComposition(dayLog.weightKg != null ? dayLog.weightKg : weightKg, bodyFatPct);
    const bmr = calculateBMR({
      gender: profile.gender,
      weightKg,
      heightCm: profile.heightCm,
      age: profile.age
    });
    const baseTDEE = calculateBaseTDEE(profile, weightKg);
    const mealSum = sumDayMeals(dayLog);
    const workSum = sumDayWorkouts(dayLog);
    const totalExpenditure = baseTDEE + workSum.burnKcal;
    const hasMeals = (dayLog.meals && dayLog.meals.length > 0);
    const hasWorkouts = (dayLog.workouts && dayLog.workouts.some((w) => w.completed !== false));
    const netDeficit = (hasMeals || hasWorkouts) ? (totalExpenditure - mealSum.intakeKcal) : 0;

    return {
      date: dateStr,
      weightKg,
      bodyFatPct,
      fatMassKg: bodyComp.fatMassKg,
      leanMassKg: bodyComp.leanMassKg,
      bmr,
      baseTDEE,
      intakeKcal: mealSum.intakeKcal,
      exerciseBurnKcal: workSum.burnKcal,
      exerciseMin: workSum.durationMin,
      totalExpenditure,
      netDeficit,
      proteinG: Math.round(mealSum.proteinG),
      carbsG: Math.round(mealSum.carbsG),
      fatG: Math.round(mealSum.fatG),
      hasMeals,
      hasWorkouts
    };
  }

  function calculateCumulativeSummary(dates, dailyLogs, profile) {
    let totalNetDeficitKcal = 0;
    let totalIntake = 0;
    let totalBurn = 0;
    let loggedDaysCount = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFat = 0;

    for (const d of dates) {
      const ledger = calculateDailyLedger(d, { profile, dailyLogs });
      if (ledger.hasMeals || ledger.hasWorkouts) {
        loggedDaysCount += 1;
        totalNetDeficitKcal += ledger.netDeficit;
        totalIntake += ledger.intakeKcal;
        totalBurn += ledger.exerciseBurnKcal;
        totalProtein += ledger.proteinG;
        totalCarbs += ledger.carbsG;
        totalFat += ledger.fatG;
      }
    }

    return {
      totalNetDeficitKcal: Math.round(totalNetDeficitKcal),
      theoreticalFatLossKg: Number((totalNetDeficitKcal / 7700).toFixed(2)),
      loggedDaysCount,
      avgIntakeKcal: loggedDaysCount > 0 ? Math.round(totalIntake / loggedDaysCount) : 0,
      avgBurnKcal: loggedDaysCount > 0 ? Math.round(totalBurn / loggedDaysCount) : 0,
      avgProteinG: loggedDaysCount > 0 ? Math.round(totalProtein / loggedDaysCount) : 0,
      avgCarbsG: loggedDaysCount > 0 ? Math.round(totalCarbs / loggedDaysCount) : 0,
      avgFatG: loggedDaysCount > 0 ? Math.round(totalFat / loggedDaysCount) : 0
    };
  }

  return {
    parseDateStr,
    formatDateStr,
    addDays,
    diffDays,
    getDateRange,
    calculateBMR,
    calculateBaseTDEE,
    calculateCalorieFloor,
    calculateMacroTargets,
    calculateMovingAverageSeries,
    calculateBodyComposition,
    calculateBodyFatSeries,
    getEffectiveWeightForDate,
    sumDayMeals,
    sumDayWorkouts,
    calculateDailyLedger,
    calculateCumulativeSummary
  };
}));
