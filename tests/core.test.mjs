import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const NutritionMath = require('../www/js/core/nutrition-math.js');
const PlanEngine = require('../www/js/core/plan-engine.js');
const StrengthLibrary = require('../www/js/core/strength-library.js');
const MealPlanner = require('../www/js/core/meal-planner.js');
const WorkoutTracker = require('../www/js/core/workout-tracker.js');
const GeminiParser = require('../www/js/core/gemini-parser.js');
const ExerciseDemos = require('../www/js/exercise-demos.js');

const baseProfile = {
  gender: 'male',
  age: 30,
  heightCm: 175,
  startWeightKg: 75.0,
  targetWeightKg: 65.0,
  neatFactor: 1.2,
  proteinPerKgTarget: 1.6,
  dailyWorkoutMinutes: 30,
  equipment: ['outdoor_run', 'stairmaster', 'treadmill_run', 'treadmill_incline', 'strength_training'],
  defaultSpreadDays: 3,
  dietPreferences: { cookingStyle: 'home_quick', dislikes: '', mealsPerDay: 3 },
  startDate: '2026-12-15'
};

test('NutritionMath: BMR, baseTDEE, calorie floor, macros, dynamic 7-day MA and theoretical fat loss', () => {
  // Male 75kg 175cm 30y: 10*75 + 6.25*175 - 5*30 + 5 = 750 + 1093.75 - 150 + 5 = 1699
  const maleBmr = NutritionMath.calculateBMR({ gender: 'male', weightKg: 75, heightCm: 175, age: 30 });
  assert.equal(maleBmr, 1699);

  // Female 55kg 162cm 28y: 550 + 1012.5 - 140 - 161 = 1262
  const femaleBmr = NutritionMath.calculateBMR({ gender: 'female', weightKg: 55, heightCm: 162, age: 28 });
  assert.equal(femaleBmr, 1262);

  // Floor = max(round(BMR*0.9), male 1500 / female 1200)
  assert.equal(NutritionMath.calculateCalorieFloor(baseProfile, 75), 1529);
  assert.equal(NutritionMath.calculateCalorieFloor({ ...baseProfile, gender: 'female', heightCm: 162, age: 28 }, 55), 1200);

  // baseTDEE = round(1699 * 1.2) = 2039
  assert.equal(NutritionMath.calculateBaseTDEE(baseProfile, 75), 2039);

  // Macros: target weight 65 * 1.6 = 104g protein (416 kcal), fat >= 22% (round(1800*0.25/9)=50g), rest carbs
  const macros = NutritionMath.calculateMacroTargets(1800, baseProfile);
  assert.ok(macros.proteinG >= 104);
  assert.ok(macros.fatG * 9 >= 1800 * 0.22 - 9);
  assert.ok(macros.carbsG > 0);

  // 7-day moving average tolerates missing weigh-in days
  const logs = {
    '2026-12-24': { weightKg: 70.0, meals: [{ totalKcal: 1700, proteinG: 110, carbsG: 180, fatG: 50 }], workouts: [{ burnKcal: 260, completed: true }] },
    '2026-12-26': { weightKg: 69.4, meals: [{ totalKcal: 1650, proteinG: 115, carbsG: 170, fatG: 48 }], workouts: [{ burnKcal: 280, completed: true }] },
    '2026-12-28': { weightKg: 68.8, meals: [{ totalKcal: 1600, proteinG: 120, carbsG: 160, fatG: 45 }], workouts: [{ burnKcal: 300, completed: true }] }
  };
  const series = NutritionMath.calculateMovingAverageSeries(
    ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'],
    logs,
    7
  );
  assert.equal(series[0].ma7, 70.0);
  assert.equal(series[2].ma7, 69.7);
  assert.equal(series[4].ma7, 69.4);

  // Dynamic effective weight uses latest/MA weight
  assert.equal(NutritionMath.getEffectiveWeightForDate('2026-12-28', logs, 75), 69.4);

  // Cumulative theoretical fat loss = netDeficit / 7700
  const summary = NutritionMath.calculateCumulativeSummary(['2026-12-24', '2026-12-26', '2026-12-28'], logs, baseProfile);
  assert.equal(summary.loggedDaysCount, 3);
  assert.ok(summary.totalNetDeficitKcal > 1500);
  assert.equal(summary.theoreticalFatLossKg, Number((summary.totalNetDeficitKcal / 7700).toFixed(2)));
});

test('PlanEngine: local long-term plan includes structured daily coaching within equipment & duration', () => {
  const plan = PlanEngine.generateLocalLongTermPlan(baseProfile, '2026-12-30');
  assert.equal(plan.weeklySchedule.length, 7);
  for (const day of plan.weeklySchedule) {
    assert.ok(day.durationMin <= 30);
    assert.ok(Array.isArray(day.warmup) && day.warmup.length > 0);
    assert.ok(Array.isArray(day.mainBlocks) && day.mainBlocks.length > 0);
    assert.ok(Array.isArray(day.cooldown) && day.cooldown.length > 0);
    assert.ok(typeof day.coachReason === 'string' && day.coachReason.length > 0);
  }
});

test('PlanEngine: unlogged days ignored, +240 kcal spread over 3 days, hybrid_today capped at +15 min', () => {
  const plan = PlanEngine.generateLocalLongTermPlan(baseProfile, '2026-12-25');
  // Day 27 unlogged (0 meals, 0 workouts), Day 28 unlogged, Day 29 overate +240 kcal
  const tuePlanned = PlanEngine.getScheduledWorkoutForDate('2026-12-29', plan);
  const dailyLogs = {
    '2026-12-27': { meals: [], workouts: [] },
    '2026-12-29': {
      meals: [{ totalKcal: plan.baseDailyCalorieTarget + 240, proteinG: 110, carbsG: 220, fatG: 70 }],
      workouts: [{ activityType: tuePlanned.activityType, burnKcal: tuePlanned.estBurnKcal, actualMin: 30, completed: true }]
    }
  };
  const result = PlanEngine.recomputeAmortizationLedger({
    todayStr: '2026-12-30',
    profile: baseProfile,
    activePlan: plan,
    dailyLogs,
    modeOverrides: {}
  });

  // Unlogged 12-27 produced zero debt; only 12-29 (+240) triggered
  assert.equal(result.ledger.length, 1);
  assert.equal(result.ledger[0].originDate, '2026-12-29');
  assert.equal(result.pendingDebtKcal, 240);

  const todayEff = PlanEngine.getEffectiveDayTargets('2026-12-30', {
    profile: baseProfile,
    activePlan: plan,
    ledger: result.ledger,
    dailyLogs
  });
  assert.ok(todayEff.calorieDelta < 0 && todayEff.calorieDelta >= -200);
  assert.ok(todayEff.extraBurnKcal >= 0);

  // Switch to hybrid_today: extraWorkoutMin must be <= 15
  const hybrid = PlanEngine.recomputeAmortizationLedger({
    todayStr: '2026-12-30',
    profile: baseProfile,
    activePlan: plan,
    dailyLogs,
    modeOverrides: { '2026-12-29': 'hybrid_today' }
  });
  const hybridEff = PlanEngine.getEffectiveDayTargets('2026-12-30', {
    profile: baseProfile,
    activePlan: plan,
    ledger: hybrid.ledger,
    dailyLogs
  });
  assert.ok(hybridEff.extraWorkoutMin >= 5 && hybridEff.extraWorkoutMin <= 15);
  assert.ok(hybridEff.workoutDurationMin <= baseProfile.dailyWorkoutMinutes + 15);
});

test('PlanEngine: stacked huge overages cap debt at 1000 kcal, respect BMR safety floor, and positive deficit pays down debt', () => {
  const plan = PlanEngine.generateLocalLongTermPlan(baseProfile, '2026-12-20');
  const floor = NutritionMath.calculateCalorieFloor(baseProfile, 75);
  const dailyLogs = {
    '2026-12-28': {
      meals: [{ totalKcal: plan.baseDailyCalorieTarget + 700 }],
      workouts: [{ burnKcal: plan.baseDailyBurnTarget, completed: true }]
    },
    '2026-12-29': {
      meals: [{ totalKcal: plan.baseDailyCalorieTarget + 700 }],
      workouts: [{ burnKcal: plan.baseDailyBurnTarget, completed: true }]
    }
  };
  const stacked = PlanEngine.recomputeAmortizationLedger({
    todayStr: '2026-12-30',
    profile: baseProfile,
    activePlan: plan,
    dailyLogs,
    modeOverrides: {}
  });
  assert.ok(stacked.pendingDebtKcal <= 1000, 'Pending debt must be capped at 1000 kcal');

  const eff = PlanEngine.getEffectiveDayTargets('2026-12-30', {
    profile: baseProfile,
    activePlan: plan,
    ledger: stacked.ledger,
    dailyLogs
  });
  assert.ok(eff.calorieTarget >= floor, `Target ${eff.calorieTarget} must stay >= safety floor ${floor}`);

  // Positive offset: if on 12-30 user does extra +250 burn and eats -150 under base, debt decreases
  const paidLogs = {
    '2026-12-28': dailyLogs['2026-12-28'],
    '2026-12-29': {
      meals: [{ totalKcal: plan.baseDailyCalorieTarget - 150 }],
      workouts: [{ burnKcal: plan.baseDailyBurnTarget + 200, completed: true }]
    }
  };
  const paid = PlanEngine.recomputeAmortizationLedger({
    todayStr: '2026-12-30',
    profile: baseProfile,
    activePlan: plan,
    dailyLogs: paidLogs,
    modeOverrides: {}
  });
  assert.ok(paid.pendingDebtKcal < 700, 'Positive deficit on 12-29 must pay down 12-28 debt');

  // Same-day live overage >= 100 kcal triggers immediate option
  const liveTodayLogs = {
    '2026-12-30': {
      meals: [{ totalKcal: plan.baseDailyCalorieTarget + 260 }],
      workouts: []
    }
  };
  const liveRes = PlanEngine.recomputeAmortizationLedger({
    todayStr: '2026-12-30',
    profile: baseProfile,
    activePlan: plan,
    dailyLogs: liveTodayLogs,
    modeOverrides: {}
  });
  assert.ok(liveRes.todayAdjustment !== null);
  assert.equal(liveRes.todayAdjustment.originDate, '2026-12-30');
});

test('StrengthLibrary: dumbbell & bodyweight filtering, volume metrics, and muscle fatigue/recovery map', () => {
  const bwOnly = StrengthLibrary.filterExercises({ equipment: 'bodyweight' });
  const dbOnly = StrengthLibrary.filterExercises({ equipment: 'dumbbell' });
  assert.ok(bwOnly.length >= 12);
  assert.ok(dbOnly.length >= 12);
  assert.ok(bwOnly.some(e => e.recordType === 'duration_sec'));

  const metrics = StrengthLibrary.calculateSessionStrengthMetrics([
    {
      exerciseId: 'db_goblet_squat',
      sets: [
        { weightKg: 10, reps: 10, isWarmup: true, completed: true },
        { weightKg: 16, reps: 12, isWarmup: false, completed: true },
        { weightKg: 16, reps: 12, isWarmup: false, completed: true }
      ]
    },
    {
      exerciseId: 'bw_plank',
      sets: [{ weightKg: 0, reps: 0, durationSec: 45, isWarmup: false, completed: true }]
    }
  ]);
  assert.equal(metrics.warmupSets, 1);
  assert.equal(metrics.workingSets, 3);
  assert.equal(metrics.totalVolumeKg, 16 * 12 * 2);

  // Muscle map: yesterday's squat fatigues quads/glutes; chest untrained > 7d is detrained
  const logs = {
    '2026-12-29': {
      workouts: [
        {
          activityType: 'strength_training',
          completed: true,
          strengthExercises: [{ exerciseId: 'db_goblet_squat', sets: [{ reps: 12, completed: true }] }]
        }
      ]
    },
    '2026-12-25': {
      workouts: [
        {
          activityType: 'strength_training',
          completed: true,
          strengthExercises: [{ exerciseId: 'bw_pushup', sets: [{ reps: 15, completed: true }] }]
        }
      ]
    }
  };
  const map = StrengthLibrary.computeMuscleRecoveryMap('2026-12-30', logs);
  assert.equal(map.quads.status, 'fatigued');
  assert.equal(map.chest.status, 'recovered');
  assert.equal(map.back.status, 'detrained');
});

test('MealPlanner: 1..7 day limit, proportional gram scaling, single-meal swap, and grocery aggregation', () => {
  // Clamp > 7 to 7
  const plans = MealPlanner.generateLocalMealPlan({
    startDateStr: '2026-12-30',
    daysCount: 10,
    targetKcalByDate: {},
    defaultTargetKcal: 1800,
    profile: baseProfile
  });
  const dates = Object.keys(plans);
  assert.equal(dates.length, 7);
  for (const d of dates) {
    const daySum = plans[d].meals.reduce((s, m) => s + m.totalKcal, 0);
    assert.ok(Math.abs(daySum - 1800) <= 150, `Scaled day ${d} kcal ${daySum} should be near 1800`);
    for (const m of plans[d].meals) {
      const itemSum = m.ingredients.reduce((s, i) => s + i.kcal, 0);
      assert.equal(m.totalKcal, itemSum);
    }
  }

  const swapped = MealPlanner.swapLocalSingleMeal({
    mealType: 'lunch',
    targetKcal: 650,
    currentRecipeName: plans['2026-12-30'].meals.find(m => m.mealType === 'lunch').recipeName,
    profile: baseProfile
  });
  assert.notEqual(swapped.recipeName, plans['2026-12-30'].meals.find(m => m.mealType === 'lunch').recipeName);

  const groceries = MealPlanner.aggregateGroceryList(plans, dates.slice(0, 3));
  assert.ok(groceries.length > 0);
  assert.ok(groceries.every(g => g.totalGrams > 0));
});

test('WorkoutTracker: MET burn across expanded sports and GPS jitter/spike filtering', () => {
  assert.ok(WorkoutTracker.SPORT_CATALOG.swimming);
  assert.ok(WorkoutTracker.SPORT_CATALOG.hiking);
  assert.ok(WorkoutTracker.SPORT_CATALOG.strength_training);
  assert.ok(WorkoutTracker.estimateWorkoutBurn({ activityType: 'swimming', durationMin: 30, weightKg: 70 }) > 200);
  assert.ok(WorkoutTracker.estimateWorkoutBurn({ activityType: 'hiking', durationMin: 60, weightKg: 70 }) > 350);

  let track = WorkoutTracker.createEmptyTrack();
  // First valid point
  track = WorkoutTracker.appendGpsPoint(track, { lat: 31.2300, lon: 121.4700, altitudeM: 10, accuracyM: 8, timestampMs: 1000 }, 'outdoor_run');
  // Low accuracy (>45m) must be ignored
  track = WorkoutTracker.appendGpsPoint(track, { lat: 31.2310, lon: 121.4700, altitudeM: 15, accuracyM: 60, timestampMs: 6000 }, 'outdoor_run');
  assert.equal(track.points.length, 1);
  // Micro-jitter (<3m) must be ignored
  track = WorkoutTracker.appendGpsPoint(track, { lat: 31.23001, lon: 121.47001, altitudeM: 10, accuracyM: 8, timestampMs: 7000 }, 'outdoor_run');
  assert.equal(track.points.length, 1);
  // Realistic running move (~55m in 15s => ~3.7 m/s) accepted
  track = WorkoutTracker.appendGpsPoint(track, { lat: 31.2305, lon: 121.4700, altitudeM: 14, accuracyM: 8, timestampMs: 16000 }, 'outdoor_run');
  assert.equal(track.points.length, 2);
  assert.ok(track.distanceMeters > 45 && track.distanceMeters < 65);
  assert.equal(track.elevationGainM, 4);
  // Impossible teleport spike (~550m in 5s => 110 m/s) ignored
  track = WorkoutTracker.appendGpsPoint(track, { lat: 31.2355, lon: 121.4700, altitudeM: 50, accuracyM: 8, timestampMs: 21000 }, 'outdoor_run');
  assert.equal(track.points.length, 2);

  assert.equal(WorkoutTracker.formatPace(5.0, 1800), "6'00\"");
});

test('GeminiParser: handles fenced JSON, clamps negatives, and recomputes totals strictly from items', () => {
  const rawFenced = '```json\n{"mealSummary":"牛肉面","confidence":"high","totalKcal":9999,"items":[{"name":"牛肉面","grams":350,"kcal":480,"proteinG":26,"carbsG":68,"fatG":11},{"name":"异常项","grams":-50,"kcal":-100,"proteinG":5,"carbsG":10,"fatG":2}]}\n```';
  const parsed = GeminiParser.sanitizeMealAnalysis(GeminiParser.extractJsonPayload(rawFenced));
  assert.equal(parsed.totalKcal, 480);
  assert.equal(parsed.items[1].grams, 0);
  assert.equal(parsed.items[1].kcal, 0);

  const garminRaw = '{"activityType":"outdoor_run","title":"晨跑","durationMin":32,"burnKcal":340,"distanceKm":5.12,"avgPace":"6\'15\\"","avgHr":146,"maxHr":162,"trainingEffect":"有氧 3.2"}';
  const garmin = GeminiParser.sanitizeGarminAnalysis(GeminiParser.extractJsonPayload(garminRaw));
  assert.equal(garmin.burnKcal, 340);
  assert.equal(garmin.avgHr, 146);
  assert.equal(garmin.distanceKm, 5.12);
});

test('PlanEngine: startDate & targetEndDate dynamically pace calorie target and trigger safety warning when too aggressive', () => {
  const gentleProfile = { ...baseProfile, startWeightKg: 74, targetWeightKg: 68, startDate: '2026-12-30', targetEndDate: '2027-05-01' };
  const tightProfile = { ...baseProfile, startWeightKg: 74, targetWeightKg: 64, startDate: '2026-12-30', targetEndDate: '2027-01-25' };

  const gentlePlan = PlanEngine.generateLocalLongTermPlan(gentleProfile, '2026-12-30');
  const tightPlan = PlanEngine.generateLocalLongTermPlan(tightProfile, '2026-12-30');
  const floor = NutritionMath.calculateCalorieFloor(tightProfile, 74);

  assert.equal(gentlePlan.targetEndDate, '2027-05-01');
  assert.equal(gentlePlan.paceWarning, '');
  assert.ok(gentlePlan.baseDailyCalorieTarget > tightPlan.baseDailyCalorieTarget);
  assert.ok(tightPlan.baseDailyCalorieTarget >= floor, 'Tight end date must never breach BMR safety floor');
  assert.ok(tightPlan.paceWarning.length > 0, 'Aggressive end date must emit health paceWarning');
});

test('NutritionMath: body fat composition (fat mass & lean mass) and body fat series', () => {
  const comp = NutritionMath.calculateBodyComposition(70, 20);
  assert.equal(comp.fatMassKg, 14);
  assert.equal(comp.leanMassKg, 56);
  assert.equal(NutritionMath.calculateBodyComposition(70, null).leanMassKg, null);

  const series = NutritionMath.calculateBodyFatSeries(['2026-12-29', '2026-12-30'], {
    '2026-12-29': { weightKg: 70, bodyFatPct: 21.5 },
    '2026-12-30': { weightKg: 69.5 }
  });
  assert.equal(series[0].bodyFatPct, 21.5);
  assert.equal(series[1].bodyFatPct, null);
});

test('PlanEngine: workout schedule starts strictly from startDate and ignores pre-start dates', () => {
  const futureProfile = { ...baseProfile, startDate: '2027-01-05', targetEndDate: '2027-03-31' };
  const plan = PlanEngine.generateLocalLongTermPlan(futureProfile, '2027-01-05');

  // Before startDate -> null workout, phaseStatus = before_start, zero amortization debt
  assert.equal(PlanEngine.getScheduledWorkoutForDate('2027-01-02', plan, futureProfile), null);
  const phaseBefore = PlanEngine.getPlanPhaseStatus('2027-01-02', futureProfile, plan);
  assert.equal(phaseBefore.status, 'before_start');
  assert.equal(phaseBefore.daysUntilStart, 3);

  // On startDate -> Day 1 of weeklySchedule
  const day1 = PlanEngine.getScheduledWorkoutForDate('2027-01-05', plan, futureProfile);
  assert.equal(day1.title, plan.weeklySchedule[0].title);
  const day2 = PlanEngine.getScheduledWorkoutForDate('2027-01-06', plan, futureProfile);
  assert.equal(day2.title, plan.weeklySchedule[1].title);

  // Pre-start overeating must not generate debt
  const amort = PlanEngine.recomputeAmortizationLedger({
    todayStr: '2027-01-04',
    profile: futureProfile,
    activePlan: plan,
    dailyLogs: {
      '2027-01-03': { meals: [{ totalKcal: 2600 }], workouts: [] }
    },
    modeOverrides: {}
  });
  assert.equal(amort.pendingDebtKcal, 0);
});

test('MealPlanner: low-purine dislike filter excludes seafood, mushrooms, and broth ingredients', () => {
  const lowPurineProfile = {
    ...baseProfile,
    dietPreferences: { cookingStyle: 'home_quick', dislikes: '肉汤，贝壳类，嘌呤高', mealsPerDay: 3 }
  };
  const plans = MealPlanner.generateLocalMealPlan({
    startDateStr: '2027-01-01',
    daysCount: 7,
    targetKcalByDate: {},
    defaultTargetKcal: 1800,
    profile: lowPurineProfile
  });
  const forbidden = ['虾', '三文鱼', '香菇', '金针菇', '肉汤', '贝'];
  for (const dayPlan of Object.values(plans)) {
    for (const meal of dayPlan.meals) {
      for (const ing of meal.ingredients) {
        for (const bad of forbidden) {
          assert.ok(!ing.name.includes(bad), `Low-purine meal must avoid ${bad}, got ${ing.name}`);
        }
      }
    }
  }
});

test('GeminiParser: sanitizePlanResponse strips technical variable names and clamps verbose copy', () => {
  const fb = PlanEngine.generateLocalLongTermPlan(baseProfile, '2027-01-02');
  const dirtyRaw = {
    phaseTitle: '阶段一：减脂启动适应期（第1-4周）——重建饮食记录习惯 + 全身基础力量',
    estimatedWeeks: 20,
    weeklyTargetLossKg: 0.6,
    baseDailyCalorieTarget: 1850,
    reviewSummary: '近 14 天每日 intakeKcal 均为 0、hasMeals 全为 false，loadScore=0 且状态为 detrained，同时考虑到 BMR 1769、baseTDEE 2123，饮食预算必须落在安全底线之上，并且后续逐步递增运动强度直到适应。',
    weeklySchedule: fb.weeklySchedule
  };
  const sanitized = GeminiParser.sanitizePlanResponse(dirtyRaw, baseProfile, fb);
  assert.ok(sanitized.phaseTitle.length <= 18, `phaseTitle should be <= 18 chars, got ${sanitized.phaseTitle.length}`);
  assert.ok(sanitized.reviewSummary.length <= 90, `reviewSummary should be <= 90 chars, got ${sanitized.reviewSummary.length}`);
  for (const term of ['intakeKcal', 'hasMeals', 'loadScore', 'detrained', 'baseTDEE', 'BMR']) {
    assert.ok(!sanitized.reviewSummary.includes(term), `reviewSummary must not leak ${term}`);
  }
});

test('ExerciseDemos: every strength exercise has bespoke anatomical demo, steps, and bundled offline photos where mapped', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  assert.ok(StrengthLibrary.EXERCISES.length >= 40, 'Expected at least 40 strength exercises');
  let photoBackedCount = 0;
  for (const ex of StrengthLibrary.EXERCISES) {
    const spec = ExerciseDemos.getSpec(ex.id);
    assert.ok(spec, `Missing animated demo spec for exercise ${ex.id} (${ex.name})`);
    assert.ok(Array.isArray(spec.frames) && spec.frames.length >= 2, `Demo ${ex.id} must have >= 2 keyframes`);
    assert.ok(typeof spec.tempo === 'string' && spec.tempo.length >= 6, `Demo ${ex.id} must include Chinese tempo cue`);
    assert.ok(Array.isArray(spec.steps) && spec.steps.length >= 3, `Demo ${ex.id} must include >= 3 action steps`);
    const sample = ExerciseDemos.samplePose(spec, 600);
    assert.ok(Number.isFinite(sample.pose.head[0]) && Number.isFinite(sample.pose.head[1]), `Demo ${ex.id} produced non-finite coordinates`);
    assert.ok(ExerciseDemos.renderLargeDemo(ex.id).includes(`data-demo-id="${ex.id}"`));
    if (ExerciseDemos.hasRealPhotos(ex.id)) {
      photoBackedCount += 1;
      for (const idx of [0, 1]) {
        const imgUrl = new URL(`../www/assets/exercises/${ex.id}_${idx}.jpg`, import.meta.url);
        assert.ok(fs.existsSync(imgUrl) && fs.statSync(imgUrl).size > 1000, `Missing offline photo ${imgUrl}`);
      }
    }
  }
  assert.ok(photoBackedCount >= 35, `Expected >= 35 photo-backed exercises, got ${photoBackedCount}`);
});
