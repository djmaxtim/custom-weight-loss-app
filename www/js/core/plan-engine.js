(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./nutrition-math.js'),
      require('./workout-tracker.js')
    );
  } else {
    root.FitCore = root.FitCore || {};
    root.FitCore.PlanEngine = factory(
      root.FitCore.NutritionMath,
      root.FitCore.WorkoutTracker
    );
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (NutritionMath, WorkoutTracker) {
  'use strict';

  const MAX_PENDING_DEBT_KCAL = 1000;
  const MAX_DAILY_CALORIE_DELTA = 200;
  const MAX_SPREAD_DAYS = 5;
  const TRIGGER_THRESHOLD_KCAL = 100;
  const MAX_EXTRA_WORKOUT_MIN = 15;

  function buildWorkoutTemplate(activityType, durationMin, weightKg, dayIdx) {
    const mins = Math.max(15, Math.min(60, Number(durationMin) || 30));
    const estBurn = WorkoutTracker.estimateWorkoutBurn({ activityType, durationMin: mins, weightKg });
    const templates = {
      treadmill_incline: {
        title: '跑步机爬坡 12%',
        intensityDetail: `坡度 12% · 速度 5.0~5.2 km/h · 高效护膝燃脂`,
        targetHrZone: 'Zone 2 (125-142 bpm)',
        coachReason: '爬坡快走能稳定停留在最佳燃脂心率区，且对膝关节冲击极小，适合高频坚持',
        warmup: ['坡度 4% 速度 4.2 km/h 缓走 4 分钟', '踝关节绕环与动态弓步拉伸 1 分钟'],
        mainBlocks: [
          { name: '主爬坡稳定燃脂段', detail: `坡度 12% · 速度 5.2 km/h · 持续 ${Math.max(10, mins - 8)} 分钟`, cue: '挺胸收腹，尽量不紧抓扶手，用臀腿后侧发力蹬地' }
        ],
        cooldown: ['降坡至 2% 速度 4.0 km/h 慢走 3 分钟', '小腿与大腿后侧静态拉伸各 30 秒'],
        nutritionTip: '练前可适量补充 15~20g 慢碳水，练后正常吃正餐并保证饮水 500ml'
      },
      stairmaster: {
        title: '爬楼机间歇燃脂',
        intensityDetail: '挡位 6~8 交替 · 强效心肺与臀腿塑形',
        targetHrZone: 'Zone 2-3 (132-150 bpm)',
        coachReason: '爬楼机单位时间热量消耗最高，30 分钟即可轻松达成高缺口目标',
        warmup: ['低挡位（4~5挡）慢踩 4 分钟激活髋关节与股四头肌'],
        mainBlocks: [
          { name: '节奏爬楼段', detail: `挡位 7 匀速 3 分钟 + 挡位 5 恢复 1 分钟，循环 ${Math.max(3, Math.floor((mins - 7) / 4))} 轮`, cue: '全脚掌踩稳踏板，核心微前倾不耸肩压扶手' }
        ],
        cooldown: ['低挡位缓踩 2 分钟待心率回落', '股四头肌与臀大肌静态拉伸各 45 秒'],
        nutritionTip: '爬楼机出汗量较大，练后及时补水并优先补充 25~30g 优质蛋白质'
      },
      outdoor_run: {
        title: '户外有氧慢跑',
        intensityDetail: `配速 6'15"~6'45"/km · 轻松对话跑`,
        targetHrZone: 'Zone 2 (130-146 bpm)',
        coachReason: '周末或天气好时安排户外慢跑，提升有氧耐力并缓解室内训练枯燥感',
        warmup: ['快走 3 分钟 + 高抬腿/后踢腿各 30 秒'],
        mainBlocks: [
          { name: '匀速有氧慢跑', detail: `保持能说完整短句的轻松配速跑 ${Math.max(12, mins - 8)} 分钟`, cue: '步频维持 170+、脚掌轻落地、呼吸保持两步一吸两步一呼' }
        ],
        cooldown: ['慢走 3 分钟平稳心率', '小腿腓肠肌、髂腰肌及臀部拉伸 2 分钟'],
        nutritionTip: '跑后补充足量水分与碳水+蛋白组合，加速糖原恢复'
      },
      treadmill_run: {
        title: '跑步机变速慢跑',
        intensityDetail: '坡度 1% · 速度 7.5~8.5 km/h · 稳定燃脂',
        targetHrZone: 'Zone 2-3 (132-148 bpm)',
        coachReason: '不受天气影响，通过 1% 微坡模拟户外风阻并控制恒定配速',
        warmup: ['速度 5.0 km/h 快走 4 分钟'],
        mainBlocks: [
          { name: '恒速慢跑段', detail: `坡度 1% · 速度 7.8~8.2 km/h · 持续 ${Math.max(12, mins - 8)} 分钟`, cue: '目光平视前方，双臂自然前后摆动不过身体中线' }
        ],
        cooldown: ['降速至 4.5 km/h 缓走 3 分钟', '下肢肌群拉伸 2 分钟'],
        nutritionTip: '晚餐可适当增加绿叶蔬菜与优质蛋白，控制精制碳水比例'
      },
      strength_training: dayIdx % 2 === 0 ? {
        title: '力量训练 · 哑铃全身保肌',
        intensityDetail: '下肢+推拉复合动作 4 组循环 · 保肌提代谢',
        targetHrZone: 'Zone 1-2 (110-132 bpm)',
        coachReason: '减脂期每周安排 2~3 次力量训练，能有效防止肌肉流失并维持较高基础代谢',
        warmup: ['开合跳 60 秒', '肩绕环与扩胸 60 秒', '徒手深蹲 15 次'],
        mainBlocks: [
          { name: '哑铃高脚杯深蹲', detail: '4组 × 12次 · 组间休45秒', cue: '膝盖与脚尖同向，核心收紧' },
          { name: '哑铃地板/平板卧推', detail: '4组 × 12次 · 组间休45秒', cue: '沉肩收胛，感受胸肌推起发力' },
          { name: '哑铃俯身单臂划船', detail: '4组 × 12次 · 组间休45秒', cue: '肩胛后缩发力，不耸肩' },
          { name: '标准平板支撑', detail: '3组 × 45秒 · 组间休30秒', cue: '腹臀收紧，切忌塌腰' }
        ],
        cooldown: ['胸背拉伸 90 秒', '臀腿静态拉伸 90 秒'],
        nutritionTip: '力量训练日请确保蛋白质达标（优先练后 1 小时内摄入 25~30g 蛋白）'
      } : {
        title: '力量训练 · 上肢推拉与核心（徒手/哑铃）',
        intensityDetail: '解放下肢疲劳 · 强化背胸肩与核心',
        targetHrZone: 'Zone 1-2 (108-128 bpm)',
        coachReason: '前一天有氧下肢负荷较高，今天主练上肢与核心，既给腿部恢复窗口又保持燃脂节奏',
        warmup: ['手臂大绕环 60 秒', '猫牛式脊柱活动 60 秒', '俯卧 W-Y-T 激活 12 次'],
        mainBlocks: [
          { name: '标准俯卧撑 / 跪姿俯卧撑', detail: '4组 × 12次 · 组间休45秒', cue: '躯干成一条直线，离心慢放 2 秒' },
          { name: '哑铃俯身双臂划船', detail: '4组 × 12次 · 组间休45秒', cue: '上身前倾 45°，双肘贴身向后拉' },
          { name: '哑铃坐姿推举 + 侧平举', detail: '3组 × 12次 · 组间休45秒', cue: '核心绷紧不反弓腰' },
          { name: '死虫式核心稳定', detail: '3组 × 14次 · 组间休30秒', cue: '下背紧贴地面，动作慢而稳' }
        ],
        cooldown: ['胸大肌、三角肌与背阔肌拉伸各 45 秒'],
        nutritionTip: '保持全天蛋白质均匀分布到三餐，减少夜宵高脂零食'
      },
      swimming: {
        title: '游泳有氧燃脂',
        intensityDetail: '蛙泳/自由泳匀速交替 · 零膝盖冲击',
        targetHrZone: 'Zone 2 (122-140 bpm)',
        coachReason: '水中浮力完全卸除关节压力，同时调动全身大肌群高效耗能',
        warmup: ['岸上肩髋绕环 3 分钟 + 慢游 100 米适应水温'],
        mainBlocks: [
          { name: '匀速连续游进', detail: `自由泳或蛙泳持续游 ${Math.max(15, mins - 6)} 分钟（可每 200 米浅歇 20 秒）`, cue: '保持流畅换气节奏，划水充分伸展' }
        ],
        cooldown: ['放松仰漂/慢游 50 米 + 岸上肩背小腿拉伸 3 分钟'],
        nutritionTip: '游泳后容易产生饥饿错觉，提前备好鸡胸肉/牛奶避免暴食'
      },
      hiking: {
        title: '户外爬山徒步',
        intensityDetail: '中低强度耐力爬升 · 燃脂解压',
        targetHrZone: 'Zone 2 (120-138 bpm)',
        coachReason: '户外长时间低强度爬升对顽固脂肪供能比例极高，兼顾心理放松',
        warmup: ['平路快走 5 分钟 + 动态髋踝活动'],
        mainBlocks: [
          { name: '稳步爬升段', detail: `保持均匀小步幅爬坡 ${Math.max(15, mins - 5)} 分钟`, cue: '上坡微前倾用臀腿发力，下坡收紧核心保护膝盖' }
        ],
        cooldown: ['平路缓走 3 分钟 + 小腿臀腿充分拉伸'],
        nutritionTip: '随身带足饮用水，如爬山超过 1 小时可补少量电解质水'
      },
      walking: {
        title: '主动恢复 · 轻快走与拉伸',
        intensityDetail: '低强度促循环排酸 · 让身体满血进入下周',
        targetHrZone: 'Zone 1 (100-118 bpm)',
        coachReason: '安排主动恢复日可降低皮质醇水平、消除水分潴留，往往是次日体重掉秤的催化剂',
        warmup: ['轻松散步 3 分钟'],
        mainBlocks: [
          { name: '轻快走', detail: `配速舒缓步行 ${Math.max(12, mins - 10)} 分钟`, cue: '全身放松，自然摆臂深呼吸' },
          { name: '全身舒缓拉伸', detail: '颈肩、髋屈肌、腘绳肌与小腿静态拉伸 7 分钟', cue: '拉伸至微酸紧即可，切忌猛力弹震' }
        ],
        cooldown: ['深呼吸放松 1 分钟'],
        nutritionTip: '恢复日饮食保持正常预算与高蛋白，保证 7.5 小时以上睡眠'
      }
    };

    const tpl = templates[activityType] || templates.treadmill_incline;
    return {
      dayOfWeek: dayIdx, // 1..7 (Mon..Sun)
      activityType,
      title: tpl.title,
      durationMin: mins,
      intensityDetail: tpl.intensityDetail,
      estBurnKcal: estBurn,
      targetHrZone: tpl.targetHrZone,
      coachReason: tpl.coachReason,
      warmup: tpl.warmup.slice(),
      mainBlocks: tpl.mainBlocks.map((b) => ({ ...b })),
      cooldown: tpl.cooldown.slice(),
      nutritionTip: tpl.nutritionTip
    };
  }

  function evaluateTimelineBudget(profile, currentWeightKg, refDateStr) {
    const startW = Number(currentWeightKg != null ? currentWeightKg : profile.startWeightKg) || 75;
    const targetW = Number(profile.targetWeightKg) || Math.max(45, startW - 5);
    const lossNeededKg = Math.max(0, Number((startW - targetW).toFixed(2)));
    const startDate = profile.startDate || refDateStr || NutritionMath.formatDateStr(new Date());
    const defaultEnd = NutritionMath.addDays(startDate, Math.max(28, Math.ceil(Math.max(0.5, lossNeededKg) / 0.5) * 7));
    const targetEndDate = (profile.targetEndDate && profile.targetEndDate > startDate) ? profile.targetEndDate : defaultEnd;

    const totalDays = Math.max(7, NutritionMath.diffDays(startDate, targetEndDate));
    const effectiveStart = (refDateStr && refDateStr > startDate && refDateStr < targetEndDate) ? refDateStr : startDate;
    const remainingDays = Math.max(7, NutritionMath.diffDays(effectiveStart, targetEndDate));
    const rawRequiredDailyDeficit = lossNeededKg > 0 ? Math.round((lossNeededKg * 7700) / remainingDays) : 0;
    const isAggressive = rawRequiredDailyDeficit > 750;
    const desiredDailyDeficit = lossNeededKg > 0
      ? Math.min(750, Math.max(200, rawRequiredDailyDeficit))
      : 0;

    return {
      startDate,
      targetEndDate,
      totalDays,
      remainingDays,
      lossNeededKg,
      rawRequiredDailyDeficit,
      desiredDailyDeficit,
      isAggressive
    };
  }

  function generateLocalLongTermPlan(profile, startDateStr) {
    const startWeight = Number(profile.startWeightKg) || 75;
    const targetWeight = Number(profile.targetWeightKg) || Math.max(45, startWeight - 5);
    const baseTDEE = NutritionMath.calculateBaseTDEE(profile, startWeight);
    const floorKcal = NutritionMath.calculateCalorieFloor(profile, startWeight);
    const dailyMins = Math.max(15, Math.min(90, Number(profile.dailyWorkoutMinutes) || 30));

    const timeline = evaluateTimelineBudget(profile, startWeight, startDateStr);
    const equipment = Array.isArray(profile.equipment) && profile.equipment.length > 0
      ? profile.equipment.slice()
      : ['outdoor_run', 'stairmaster', 'treadmill_run', 'treadmill_incline', 'strength_training'];

    const cardioPool = equipment.filter((e) => e !== 'strength_training');
    const hasStrength = equipment.includes('strength_training');
    const pickCardio = (idx) => (cardioPool.length > 0 ? cardioPool[idx % cardioPool.length] : 'walking');

    // Mon..Sun balanced weekly rotation (2-3 strength + 3-4 cardio + 1 active recovery)
    const dayActivities = [
      hasStrength ? 'strength_training' : pickCardio(0), // Mon
      pickCardio(0),                                     // Tue
      pickCardio(1),                                     // Wed
      hasStrength ? 'strength_training' : pickCardio(2), // Thu
      pickCardio(2),                                     // Fri
      equipment.includes('outdoor_run') ? 'outdoor_run' : (equipment.includes('hiking') ? 'hiking' : pickCardio(3)), // Sat
      'walking'                                          // Sun active recovery
    ];

    const weeklySchedule = dayActivities.map((act, i) => {
      const mins = act === 'walking' ? Math.min(25, dailyMins) : dailyMins;
      return buildWorkoutTemplate(act, mins, startWeight, i + 1);
    });

    const avgDailyBurn = Math.round(weeklySchedule.reduce((s, d) => s + d.estBurnKcal, 0) / 7);
    const rawCalorieTarget = baseTDEE + avgDailyBurn - timeline.desiredDailyDeficit;
    const baseDailyCalorieTarget = Math.max(floorKcal, Math.round(rawCalorieTarget / 10) * 10);
    const actualDailyDeficit = Math.max(150, baseTDEE + avgDailyBurn - baseDailyCalorieTarget);
    const weeklyTargetLossKg = Number(((actualDailyDeficit * 7) / 7700).toFixed(2));
    const estimatedWeeks = Math.max(1, Math.ceil(Math.max(0.5, timeline.lossNeededKg) / Math.max(0.25, weeklyTargetLossKg)));
    const paceWarning = (timeline.isAggressive || rawCalorieTarget < floorKcal)
      ? `按结束日期 ${timeline.targetEndDate} 原需日均缺口 ${timeline.rawRequiredDailyDeficit} kcal，为保护基础代谢已自动锁定安全饮食底线（${floorKcal} kcal），按当前安全节奏约需 ${estimatedWeeks} 周达成目标。`
      : '';

    return {
      id: 'plan_local_' + String(startDateStr || timeline.startDate).replace(/-/g, ''),
      createdAt: new Date().toISOString(),
      source: 'local',
      startDate: timeline.startDate,
      targetEndDate: timeline.targetEndDate,
      remainingDays: timeline.remainingDays,
      requiredDailyDeficit: timeline.rawRequiredDailyDeficit,
      paceWarning,
      phaseTitle: '阶段一 · 稳步燃脂期',
      estimatedWeeks,
      weeklyTargetLossKg,
      baseDailyCalorieTarget,
      baseDailyBurnTarget: avgDailyBurn,
      weeklySchedule,
      reviewSummary: `每天吃约 ${baseDailyCalorieTarget} 大卡、运动 ${dailyMins} 分钟，力量与有氧交替进行，预计每周稳步减重 ${weeklyTargetLossKg} kg。`,
      adjustmentReason: '按目标体重与起止日期生成'
    };
  }

  function getScheduledWorkoutForDate(dateStr, activePlan, profile) {
    if (!activePlan || !Array.isArray(activePlan.weeklySchedule) || activePlan.weeklySchedule.length === 0) {
      return null;
    }
    const startDate = (profile && profile.startDate) || activePlan.startDate || null;
    const endDate = (profile && profile.targetEndDate) || activePlan.targetEndDate || null;

    if (startDate && dateStr < startDate) {
      return null;
    }
    if (endDate && dateStr > endDate) {
      return null;
    }

    if (startDate) {
      const offset = Math.max(0, NutritionMath.diffDays(startDate, dateStr));
      const cycleIdx = offset % activePlan.weeklySchedule.length;
      return activePlan.weeklySchedule[cycleIdx] || activePlan.weeklySchedule[0];
    }

    const dt = NutritionMath.parseDateStr(dateStr);
    const jsDay = dt.getDay(); // 0 Sun .. 6 Sat
    const isoDay = jsDay === 0 ? 7 : jsDay; // 1 Mon .. 7 Sun
    return activePlan.weeklySchedule.find((d) => d.dayOfWeek === isoDay) || activePlan.weeklySchedule[isoDay - 1] || activePlan.weeklySchedule[0];
  }

  function getPlanPhaseStatus(dateStr, profile, activePlan) {
    const startDate = (profile && profile.startDate) || (activePlan && activePlan.startDate) || null;
    const endDate = (profile && profile.targetEndDate) || (activePlan && activePlan.targetEndDate) || null;
    if (startDate && dateStr < startDate) {
      return {
        status: 'before_start',
        startDate,
        endDate,
        daysUntilStart: NutritionMath.diffDays(dateStr, startDate),
        planDayNumber: 0
      };
    }
    if (endDate && dateStr > endDate) {
      return {
        status: 'after_end',
        startDate,
        endDate,
        daysUntilStart: 0,
        planDayNumber: startDate ? NutritionMath.diffDays(startDate, endDate) + 1 : 1
      };
    }
    return {
      status: 'active',
      startDate,
      endDate,
      daysUntilStart: 0,
      planDayNumber: startDate ? (NutritionMath.diffDays(startDate, dateStr) + 1) : 1
    };
  }

  function computeSingleOriginAllocations({ originDate, deltaKcal, mode, todayStr, profile, activePlan, effectiveWeightKg }) {
    const defaultSpread = Math.max(3, Math.min(MAX_SPREAD_DAYS, Number(profile.defaultSpreadDays) || 3));
    const spreadDays = deltaKcal >= 450 ? MAX_SPREAD_DAYS : defaultSpread;
    const allocations = {};
    const firstTargetDate = originDate === todayStr ? todayStr : NutritionMath.addDays(originDate, 1);

    if (mode === 'hybrid_today') {
      // Gentle compensation on todayStr (capped at +15 min), rest spread over next 2-3 days
      const todayPlan = getScheduledWorkoutForDate(todayStr, activePlan, profile);
      const actType = (todayPlan && todayPlan.activityType) || 'treadmill_incline';
      const burn30 = Math.max(150, WorkoutTracker.estimateWorkoutBurn({ activityType: actType, durationMin: 30, weightKg: effectiveWeightKg }));
      const kcalPerMin = burn30 / 30;
      const targetTodayBurn = Math.round(deltaKcal * 0.5);
      const extraWorkoutMin = Math.max(5, Math.min(MAX_EXTRA_WORKOUT_MIN, Math.ceil(targetTodayBurn / kcalPerMin)));
      const todayExtraBurn = Math.round(extraWorkoutMin * kcalPerMin);

      allocations[todayStr] = {
        calorieDelta: 0,
        extraBurnKcal: todayExtraBurn,
        extraWorkoutMin
      };

      const remaining = Math.max(0, deltaKcal - todayExtraBurn);
      if (remaining >= 40) {
        const restDays = remaining >= 350 ? 3 : 2;
        const perDay = Math.min(MAX_DAILY_CALORIE_DELTA, Math.round(remaining / restDays));
        const dietPart = Math.round(perDay * 0.75);
        const burnPart = perDay - dietPart;
        for (let i = 1; i <= restDays; i++) {
          const d = NutritionMath.addDays(todayStr, i);
          allocations[d] = {
            calorieDelta: -dietPart,
            extraBurnKcal: burnPart,
            extraWorkoutMin: 0
          };
        }
      }
      return allocations;
    }

    // Default: 'spread' mode — 70% diet tweak + 30% gentle intensity bump over N days
    const startDate = originDate === todayStr ? NutritionMath.addDays(todayStr, 1) : firstTargetDate;
    const perDayRaw = Math.round(deltaKcal / spreadDays);
    const perDay = Math.min(MAX_DAILY_CALORIE_DELTA, perDayRaw);
    const dietPart = Math.round(perDay * 0.7);
    const burnPart = Math.max(0, perDay - dietPart);
    for (let i = 0; i < spreadDays; i++) {
      const d = NutritionMath.addDays(startDate, i);
      allocations[d] = {
        calorieDelta: -dietPart,
        extraBurnKcal: burnPart,
        extraWorkoutMin: 0
      };
    }
    return allocations;
  }

  function recomputeAmortizationLedger({ todayStr, profile, activePlan, dailyLogs, modeOverrides }) {
    const logs = dailyLogs || {};
    const overrides = modeOverrides || {};
    if (!activePlan) {
      return { ledger: [], todayAdjustment: null, pendingDebtKcal: 0 };
    }

    // Evaluate rolling 7-day window ending at todayStr
    const windowStart = NutritionMath.addDays(todayStr, -6);
    const rawEvents = [];
    let runningDebt = 0;
    const scheduledByDate = {}; // dateStr -> { calorieDelta, extraBurnKcal }

    for (let offset = -6; offset <= 0; offset++) {
      const d = NutritionMath.addDays(todayStr, offset);
      // Do not evaluate or penalize dates prior to the user's chosen startDate
      if (profile && profile.startDate && d < profile.startDate) continue;
      const dayLog = logs[d];
      const hasMeals = !!(dayLog && Array.isArray(dayLog.meals) && dayLog.meals.length > 0);
      const hasWorkouts = !!(dayLog && Array.isArray(dayLog.workouts) && dayLog.workouts.some((w) => w.completed !== false));

      // Rule: Unlogged day (0 meals AND 0 workouts) -> ignored, zero penalty
      if (!hasMeals && !hasWorkouts) continue;

      const ledgerDay = NutritionMath.calculateDailyLedger(d, { profile, dailyLogs: logs });
      const sched = scheduledByDate[d] || { calorieDelta: 0, extraBurnKcal: 0 };
      const plannedWorkout = getScheduledWorkoutForDate(d, activePlan, profile);
      const baseBurn = plannedWorkout ? plannedWorkout.estBurnKcal : (activePlan.baseDailyBurnTarget || 250);
      const floor = NutritionMath.calculateCalorieFloor(profile, ledgerDay.weightKg);

      const effectiveCalorieTarget = Math.max(floor, activePlan.baseDailyCalorieTarget + sched.calorieDelta);
      const effectiveBurnTarget = baseBurn + sched.extraBurnKcal;

      const isToday = (d === todayStr);
      let dayDelta = 0;
      let reason = '';

      if (isToday) {
        // Same-day real-time trigger only for eating overage >= 100 kcal
        const intakeOver = ledgerDay.intakeKcal - effectiveCalorieTarget;
        if (intakeOver >= TRIGGER_THRESHOLD_KCAL) {
          dayDelta = Math.round(intakeOver);
          reason = `今日饮食已超预算 +${dayDelta} kcal`;
        }
      } else {
        // Closed past day: evaluate eating variance + workout variance
        const intakeDiff = hasMeals ? (ledgerDay.intakeKcal - effectiveCalorieTarget) : 0;
        const burnShortfall = effectiveBurnTarget - ledgerDay.exerciseBurnKcal;
        const netVariance = Math.round(intakeDiff + burnShortfall);

        if (netVariance >= TRIGGER_THRESHOLD_KCAL) {
          dayDelta = netVariance;
          if (intakeDiff >= 100 && burnShortfall >= 100) {
            reason = `饮食超标且运动未达标 +${dayDelta} kcal`;
          } else if (intakeDiff >= 100) {
            reason = `饮食超标 +${Math.round(intakeDiff)} kcal`;
          } else {
            reason = `运动少消耗 +${Math.round(burnShortfall)} kcal`;
          }
        } else if (netVariance <= -50 && runningDebt > 0) {
          // Positive offset pays down open debt first!
          const paydown = Math.min(runningDebt, Math.abs(netVariance));
          runningDebt -= paydown;
          // Reduce earliest open events proportionally
          let leftToPay = paydown;
          for (const ev of rawEvents) {
            if (leftToPay <= 0) break;
            const cut = Math.min(ev.remainingKcal, leftToPay);
            ev.remainingKcal -= cut;
            leftToPay -= cut;
          }
        }
      }

      if (dayDelta >= TRIGGER_THRESHOLD_KCAL) {
        // Enforce anti-anxiety pending debt ceiling (1000 kcal max)
        const allowedAdd = Math.max(0, MAX_PENDING_DEBT_KCAL - runningDebt);
        const acceptedDelta = Math.min(dayDelta, allowedAdd);
        if (acceptedDelta >= TRIGGER_THRESHOLD_KCAL) {
          runningDebt += acceptedDelta;
          const mode = overrides[d] === 'hybrid_today' ? 'hybrid_today' : 'spread';
          const allocs = computeSingleOriginAllocations({
            originDate: d,
            deltaKcal: acceptedDelta,
            mode,
            todayStr,
            profile,
            activePlan,
            effectiveWeightKg: ledgerDay.weightKg
          });
          // Register scheduled offsets so subsequent days measure against effective target
          for (const [targetD, a] of Object.entries(allocs)) {
            if (!scheduledByDate[targetD]) scheduledByDate[targetD] = { calorieDelta: 0, extraBurnKcal: 0 };
            scheduledByDate[targetD].calorieDelta += a.calorieDelta;
            scheduledByDate[targetD].extraBurnKcal += a.extraBurnKcal;
          }
          rawEvents.push({
            id: 'adj_' + d.replace(/-/g, ''),
            originDate: d,
            reason,
            totalDeltaKcal: acceptedDelta,
            remainingKcal: acceptedDelta,
            mode,
            allocations: allocs
          });
        }
      }
    }

    // Rebuild final allocations only for active events with remainingKcal >= 40 and relevant to today/future
    const activeLedger = [];
    let finalPending = 0;
    for (const ev of rawEvents) {
      if (ev.remainingKcal < 40) continue;
      // Keep only events whose allocations touch todayStr or future dates
      const weightKg = NutritionMath.getEffectiveWeightForDate(todayStr, logs, profile.startWeightKg);
      const allocs = computeSingleOriginAllocations({
        originDate: ev.originDate,
        deltaKcal: ev.remainingKcal,
        mode: ev.mode,
        todayStr,
        profile,
        activePlan,
        effectiveWeightKg: weightKg
      });
      const touchesFuture = Object.keys(allocs).some((k) => k >= todayStr);
      if (!touchesFuture) continue;

      finalPending += ev.remainingKcal;
      activeLedger.push({
        id: ev.id,
        originDate: ev.originDate,
        reason: ev.reason,
        totalDeltaKcal: ev.remainingKcal,
        mode: ev.mode,
        allocations: allocs
      });
    }

    const pendingDebtKcal = Math.min(MAX_PENDING_DEBT_KCAL, Math.round(finalPending));
    const todayAdjustment = activeLedger.length > 0 ? activeLedger[activeLedger.length - 1] : null;

    return {
      ledger: activeLedger,
      todayAdjustment,
      pendingDebtKcal,
      windowStart
    };
  }

  function getEffectiveDayTargets(dateStr, { profile, activePlan, ledger, dailyLogs }) {
    const weightKg = NutritionMath.getEffectiveWeightForDate(dateStr, dailyLogs || {}, profile.startWeightKg);
    const floor = NutritionMath.calculateCalorieFloor(profile, weightKg);
    const baseCalorie = activePlan ? activePlan.baseDailyCalorieTarget : Math.max(floor, NutritionMath.calculateBaseTDEE(profile, weightKg) - 350);
    const phaseStatus = getPlanPhaseStatus(dateStr, profile, activePlan);
    const scheduled = getScheduledWorkoutForDate(dateStr, activePlan, profile);
    const baseBurn = scheduled ? scheduled.estBurnKcal : (phaseStatus.status === 'before_start' ? 0 : (activePlan ? activePlan.baseDailyBurnTarget : 250));
    const baseDuration = scheduled ? scheduled.durationMin : (phaseStatus.status === 'before_start' ? 0 : (Number(profile.dailyWorkoutMinutes) || 30));

    let sumCalorieDelta = 0;
    let sumExtraBurn = 0;
    let sumExtraMin = 0;

    for (const item of (ledger || [])) {
      const alloc = item.allocations && item.allocations[dateStr];
      if (!alloc) continue;
      sumCalorieDelta += Number(alloc.calorieDelta) || 0;
      sumExtraBurn += Number(alloc.extraBurnKcal) || 0;
      sumExtraMin += Number(alloc.extraWorkoutMin) || 0;
    }

    // Enforce per-day delta caps & safety floor
    const cappedCalorieDelta = Math.max(-MAX_DAILY_CALORIE_DELTA, Math.min(MAX_DAILY_CALORIE_DELTA, sumCalorieDelta));
    const rawTarget = baseCalorie + cappedCalorieDelta;
    const calorieTarget = Math.max(floor, rawTarget);
    const safetyClamped = rawTarget < floor;
    const extraWorkoutMin = Math.min(MAX_EXTRA_WORKOUT_MIN, Math.max(0, sumExtraMin));
    const maxAllowedMin = (Number(profile.dailyWorkoutMinutes) || 30) + MAX_EXTRA_WORKOUT_MIN;
    const workoutDurationMin = Math.min(maxAllowedMin, baseDuration + extraWorkoutMin);

    return {
      date: dateStr,
      weightKg,
      calorieFloor: floor,
      baseCalorieTarget: baseCalorie,
      calorieTarget,
      calorieDelta: calorieTarget - baseCalorie,
      safetyClamped,
      baseBurnTarget: baseBurn,
      burnTarget: baseBurn + sumExtraBurn,
      extraBurnKcal: sumExtraBurn,
      baseWorkoutDurationMin: baseDuration,
      extraWorkoutMin,
      workoutDurationMin,
      scheduledWorkout: scheduled,
      phaseStatus
    };
  }

  function detectReviewTrigger(todayStr, dailyLogs, activePlan) {
    const dates14 = NutritionMath.getDateRange(todayStr, 14);
    const series = NutritionMath.calculateMovingAverageSeries(dates14, dailyLogs || {}, 7);
    const validMa = series.filter((s) => s.ma7 != null);
    if (validMa.length >= 10) {
      const firstMa = validMa[0].ma7;
      const lastMa = validMa[validMa.length - 1].ma7;
      const dropKg = Number((firstMa - lastMa).toFixed(2));
      if (dropKg < 0.25) {
        return {
          shouldSuggestReview: true,
          reason: `近两周 7 日移动平均体重仅变化 ${dropKg >= 0 ? '-' : '+'}${Math.abs(dropKg)} kg，建议让 AI 复盘并微调计划`
        };
      }
    }
    if (activePlan && activePlan.createdAt) {
      const createdDate = String(activePlan.createdAt).slice(0, 10);
      if (NutritionMath.diffDays(createdDate, todayStr) >= 7) {
        return {
          shouldSuggestReview: true,
          reason: '距离上次生成计划已满 7 天，可以点击让 AI 结合本周真实数据复盘优化'
        };
      }
    }
    return { shouldSuggestReview: false, reason: '' };
  }

  return {
    MAX_PENDING_DEBT_KCAL,
    MAX_DAILY_CALORIE_DELTA,
    MAX_SPREAD_DAYS,
    MAX_EXTRA_WORKOUT_MIN,
    buildWorkoutTemplate,
    evaluateTimelineBudget,
    generateLocalLongTermPlan,
    getScheduledWorkoutForDate,
    getPlanPhaseStatus,
    recomputeAmortizationLedger,
    getEffectiveDayTargets,
    detectReviewTrigger
  };
}));
