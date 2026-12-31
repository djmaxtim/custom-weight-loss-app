(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./nutrition-math.js'));
  } else {
    root.FitCore = root.FitCore || {};
    root.FitCore.StrengthLibrary = factory(root.FitCore.NutritionMath);
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (NutritionMath) {
  'use strict';

  const MUSCLE_GROUPS = {
    chest: { id: 'chest', label: '胸部' },
    back: { id: 'back', label: '背部' },
    shoulders: { id: 'shoulders', label: '肩部' },
    biceps: { id: 'biceps', label: '肱二头' },
    triceps: { id: 'triceps', label: '肱三头' },
    core: { id: 'core', label: '核心腹肌' },
    quads: { id: 'quads', label: '股四头(大腿前)' },
    hamstrings: { id: 'hamstrings', label: '腘绳肌(大腿后)' },
    glutes: { id: 'glutes', label: '臀部' },
    calves: { id: 'calves', label: '小腿' }
  };

  const GROUP_FILTERS = [
    { id: 'all', label: '全部肌群' },
    { id: 'legs_glutes', label: '臀腿下肢' },
    { id: 'back', label: '背部拉类' },
    { id: 'chest', label: '胸部推类' },
    { id: 'shoulders', label: '肩部' },
    { id: 'arms', label: '手臂' },
    { id: 'core', label: '核心全身' }
  ];

  const EXERCISES = [
    // Dumbbell — Legs & Glutes
    { id: 'db_goblet_squat', name: '哑铃高脚杯深蹲', equipment: 'dumbbell', group: 'legs_glutes', recordType: 'weight_reps', primaryMuscles: ['quads', 'glutes'], secondaryMuscles: ['core'], defaultSets: 4, defaultReps: 12, defaultWeightKg: 12, cue: '胸口捧哑铃，膝盖与脚尖同向，下蹲至大腿平行地面' },
    { id: 'db_rdl', name: '哑铃罗马尼亚硬拉', equipment: 'dumbbell', group: 'legs_glutes', recordType: 'weight_reps', primaryMuscles: ['hamstrings', 'glutes'], secondaryMuscles: ['back'], defaultSets: 4, defaultReps: 12, defaultWeightKg: 10, cue: '微屈膝、髋部向后推，感受大腿后侧拉伸，背部全程平直' },
    { id: 'db_lunge', name: '哑铃箭步蹲', equipment: 'dumbbell', group: 'legs_glutes', recordType: 'weight_reps', primaryMuscles: ['quads', 'glutes'], secondaryMuscles: ['hamstrings'], defaultSets: 3, defaultReps: 10, defaultWeightKg: 8, cue: '前后脚迈开保持平衡，前膝不过度内扣，垂直下蹲' },
    { id: 'db_bulgarian_squat', name: '哑铃保加利亚分腿蹲', equipment: 'dumbbell', group: 'legs_glutes', recordType: 'weight_reps', primaryMuscles: ['quads', 'glutes'], secondaryMuscles: ['core'], defaultSets: 3, defaultReps: 10, defaultWeightKg: 8, cue: '后脚轻搭凳面，重心落在前腿足中，臀部发力蹬起' },
    { id: 'db_glute_bridge', name: '哑铃臀桥', equipment: 'dumbbell', group: 'legs_glutes', recordType: 'weight_reps', primaryMuscles: ['glutes'], secondaryMuscles: ['hamstrings', 'core'], defaultSets: 4, defaultReps: 15, defaultWeightKg: 12, cue: '哑铃置髋部，顶峰夹臀停顿 1 秒，不靠腰部反弓' },

    // Dumbbell — Back
    { id: 'db_single_row', name: '哑铃俯身单臂划船', equipment: 'dumbbell', group: 'back', recordType: 'weight_reps', primaryMuscles: ['back'], secondaryMuscles: ['biceps'], defaultSets: 4, defaultReps: 12, defaultWeightKg: 10, cue: '肘部贴近身体向髋部拉起，肩胛骨后缩发力不耸肩' },
    { id: 'db_bent_row', name: '哑铃俯身双臂划船', equipment: 'dumbbell', group: 'back', recordType: 'weight_reps', primaryMuscles: ['back'], secondaryMuscles: ['biceps', 'core'], defaultSets: 4, defaultReps: 12, defaultWeightKg: 10, cue: '上身前倾约 45°，核心收紧，双肘向后上方拉起' },
    { id: 'db_rear_delt_fly', name: '哑铃俯身飞鸟', equipment: 'dumbbell', group: 'back', recordType: 'weight_reps', primaryMuscles: ['shoulders', 'back'], secondaryMuscles: [], defaultSets: 3, defaultReps: 15, defaultWeightKg: 5, cue: '小重量控制离心，手臂微屈向两侧平展挤压上背' },

    // Dumbbell — Chest
    { id: 'db_floor_press', name: '哑铃地板/平板卧推', equipment: 'dumbbell', group: 'chest', recordType: 'weight_reps', primaryMuscles: ['chest'], secondaryMuscles: ['triceps', 'shoulders'], defaultSets: 4, defaultReps: 12, defaultWeightKg: 10, cue: '大臂与躯干呈 45°，沉肩收胛，推起时感受胸肌挤压' },
    { id: 'db_incline_press', name: '哑铃上斜卧推', equipment: 'dumbbell', group: 'chest', recordType: 'weight_reps', primaryMuscles: ['chest', 'shoulders'], secondaryMuscles: ['triceps'], defaultSets: 3, defaultReps: 12, defaultWeightKg: 10, cue: '上斜 30° 针对上胸，下放慢控 2 秒' },
    { id: 'db_chest_fly', name: '哑铃仰卧飞鸟', equipment: 'dumbbell', group: 'chest', recordType: 'weight_reps', primaryMuscles: ['chest'], secondaryMuscles: ['shoulders'], defaultSets: 3, defaultReps: 12, defaultWeightKg: 7.5, cue: '像环抱大树一样打开与合拢，肘角保持固定' },

    // Dumbbell — Shoulders & Arms
    { id: 'db_shoulder_press', name: '哑铃坐姿/站姿推举', equipment: 'dumbbell', group: 'shoulders', recordType: 'weight_reps', primaryMuscles: ['shoulders'], secondaryMuscles: ['triceps', 'core'], defaultSets: 4, defaultReps: 10, defaultWeightKg: 8, cue: '核心绷紧不反弓腰，垂直向上推举至头顶' },
    { id: 'db_lateral_raise', name: '哑铃侧平举', equipment: 'dumbbell', group: 'shoulders', recordType: 'weight_reps', primaryMuscles: ['shoulders'], secondaryMuscles: [], defaultSets: 4, defaultReps: 15, defaultWeightKg: 5, cue: '手肘微屈略高于手腕，抬至与肩齐平即止，避免借力' },
    { id: 'db_bicep_curl', name: '哑铃二头弯举', equipment: 'dumbbell', group: 'arms', recordType: 'weight_reps', primaryMuscles: ['biceps'], secondaryMuscles: [], defaultSets: 3, defaultReps: 12, defaultWeightKg: 8, cue: '大臂贴紧身侧不前后摆动，顶峰收紧 1 秒' },
    { id: 'db_hammer_curl', name: '哑铃锤式弯举', equipment: 'dumbbell', group: 'arms', recordType: 'weight_reps', primaryMuscles: ['biceps'], secondaryMuscles: [], defaultSets: 3, defaultReps: 12, defaultWeightKg: 8, cue: '掌心相对对握举起，强化肱肌与前臂' },
    { id: 'db_tricep_ext', name: '哑铃颈后臂屈伸', equipment: 'dumbbell', group: 'arms', recordType: 'weight_reps', primaryMuscles: ['triceps'], secondaryMuscles: [], defaultSets: 3, defaultReps: 12, defaultWeightKg: 10, cue: '大臂夹紧耳侧不动，前臂伸直发力刺激肱三头' },

    // Dumbbell — Core & Full Body
    { id: 'db_thruster', name: '哑铃深蹲推举 (Thruster)', equipment: 'dumbbell', group: 'core', recordType: 'weight_reps', primaryMuscles: ['quads', 'shoulders'], secondaryMuscles: ['glutes', 'core'], defaultSets: 4, defaultReps: 10, defaultWeightKg: 7.5, cue: '深蹲起身顺势发力推举过头，高效全身复合燃脂' },
    { id: 'db_russian_twist', name: '哑铃俄罗斯转体', equipment: 'dumbbell', group: 'core', recordType: 'weight_reps', primaryMuscles: ['core'], secondaryMuscles: [], defaultSets: 3, defaultReps: 20, defaultWeightKg: 5, cue: '微后仰保持脊柱中立，胸椎带动左右匀速转体' },
    { id: 'db_farmer_walk', name: '哑铃农夫行走', equipment: 'dumbbell', group: 'core', recordType: 'duration_sec', primaryMuscles: ['core', 'back'], secondaryMuscles: ['glutes', 'calves'], defaultSets: 3, defaultDurationSec: 45, defaultWeightKg: 12, cue: '挺胸沉肩收腹，大步稳健行走不左右晃动' },

    // Bodyweight — Chest & Push (No Equipment, openGym style)
    { id: 'bw_pushup', name: '标准俯卧撑', equipment: 'bodyweight', group: 'chest', recordType: 'reps_only', primaryMuscles: ['chest'], secondaryMuscles: ['triceps', 'shoulders', 'core'], defaultSets: 4, defaultReps: 12, cue: '身体呈一条直线不塌腰，胸口贴近地面后发力推起' },
    { id: 'bw_knee_pushup', name: '跪姿/上斜俯卧撑', equipment: 'bodyweight', group: 'chest', recordType: 'reps_only', primaryMuscles: ['chest'], secondaryMuscles: ['triceps', 'shoulders'], defaultSets: 4, defaultReps: 15, cue: '降低自重负荷，专注胸肌全程离心控制' },
    { id: 'bw_wide_pushup', name: '宽距俯卧撑', equipment: 'bodyweight', group: 'chest', recordType: 'reps_only', primaryMuscles: ['chest'], secondaryMuscles: ['shoulders'], defaultSets: 3, defaultReps: 12, cue: '双手略宽于肩，加深胸肌外沿拉伸感' },
    { id: 'bw_diamond_pushup', name: '钻石俯卧撑', equipment: 'bodyweight', group: 'arms', recordType: 'reps_only', primaryMuscles: ['triceps', 'chest'], secondaryMuscles: ['shoulders'], defaultSets: 3, defaultReps: 10, cue: '双手拇指与食指呈菱形，强效刺激肱三头与内胸' },
    { id: 'bw_chair_dip', name: '椅子三头臂屈伸', equipment: 'bodyweight', group: 'arms', recordType: 'reps_only', primaryMuscles: ['triceps'], secondaryMuscles: ['shoulders'], defaultSets: 3, defaultReps: 12, cue: '背部紧贴椅沿垂直下放，避免肩部过度前伸' },

    // Bodyweight — Legs & Glutes
    { id: 'bw_squat', name: '徒手深蹲', equipment: 'bodyweight', group: 'legs_glutes', recordType: 'reps_only', primaryMuscles: ['quads', 'glutes'], secondaryMuscles: ['core'], defaultSets: 4, defaultReps: 20, cue: '脚跟踩实，下蹲吸气、起身呼气夹臀' },
    { id: 'bw_alt_lunge', name: '徒手交替弓箭步', equipment: 'bodyweight', group: 'legs_glutes', recordType: 'reps_only', primaryMuscles: ['quads', 'glutes'], secondaryMuscles: ['hamstrings'], defaultSets: 3, defaultReps: 16, cue: '步幅适中，核心收紧保持上身直立' },
    { id: 'bw_split_squat', name: '徒手保加利亚分腿蹲', equipment: 'bodyweight', group: 'legs_glutes', recordType: 'reps_only', primaryMuscles: ['quads', 'glutes'], secondaryMuscles: ['core'], defaultSets: 3, defaultReps: 12, cue: '利用床沿或椅子，单腿下蹲燃脂塑臀效率极高' },
    { id: 'bw_single_glute_bridge', name: '单腿臀桥', equipment: 'bodyweight', group: 'legs_glutes', recordType: 'reps_only', primaryMuscles: ['glutes'], secondaryMuscles: ['hamstrings'], defaultSets: 3, defaultReps: 12, cue: '一侧腿抬起伸直，支撑腿臀部发力顶起骨盆' },
    { id: 'bw_wall_sit', name: '靠墙静蹲', equipment: 'bodyweight', group: 'legs_glutes', recordType: 'duration_sec', primaryMuscles: ['quads'], secondaryMuscles: ['glutes'], defaultSets: 3, defaultDurationSec: 45, cue: '背部紧贴墙面，大腿平行地面，极佳护膝静力耐力训练' },
    { id: 'bw_calf_raise', name: '站姿提踵', equipment: 'bodyweight', group: 'legs_glutes', recordType: 'reps_only', primaryMuscles: ['calves'], secondaryMuscles: [], defaultSets: 3, defaultReps: 20, cue: '踮脚至最高点停顿 1 秒，缓慢下放强化小腿' },

    // Bodyweight — Back & Posture
    { id: 'bw_superman', name: '俯卧超人起背', equipment: 'bodyweight', group: 'back', recordType: 'reps_only', primaryMuscles: ['back', 'glutes'], secondaryMuscles: ['hamstrings'], defaultSets: 3, defaultReps: 15, cue: '俯卧垫上同时轻抬胸口与双腿，收紧竖脊肌与臀部' },
    { id: 'bw_wyt_raise', name: '俯卧 W-Y-T 肩背激活', equipment: 'bodyweight', group: 'back', recordType: 'reps_only', primaryMuscles: ['back', 'shoulders'], secondaryMuscles: [], defaultSets: 3, defaultReps: 12, cue: '俯卧缓慢摆出 W/Y/T 字母，改善圆肩驼背激活中下斜方肌' },
    { id: 'bw_towel_pulldown', name: '俯卧毛巾下拉', equipment: 'bodyweight', group: 'back', recordType: 'reps_only', primaryMuscles: ['back'], secondaryMuscles: ['shoulders'], defaultSets: 4, defaultReps: 12, cue: '双手拉紧毛巾向外扯紧并拉向锁骨，模拟高位下拉练背阔肌' },

    // Bodyweight — Core & HIIT Conditioning
    { id: 'bw_plank', name: '标准平板支撑', equipment: 'bodyweight', group: 'core', recordType: 'duration_sec', primaryMuscles: ['core'], secondaryMuscles: ['shoulders'], defaultSets: 3, defaultDurationSec: 45, cue: '肘在肩正下方，收紧腹肌与臀部，切忌塌腰或翘臀' },
    { id: 'bw_side_plank', name: '侧桥平板支撑', equipment: 'bodyweight', group: 'core', recordType: 'duration_sec', primaryMuscles: ['core'], secondaryMuscles: ['shoulders'], defaultSets: 3, defaultDurationSec: 30, cue: '左右各一组，强化腹斜肌与侧向核心稳定' },
    { id: 'bw_dead_bug', name: '死虫式核心稳定', equipment: 'bodyweight', group: 'core', recordType: 'reps_only', primaryMuscles: ['core'], secondaryMuscles: [], defaultSets: 3, defaultReps: 14, cue: '下背死死贴紧垫面，对侧手脚交替缓慢伸展' },
    { id: 'bw_crunch', name: '标准卷腹', equipment: 'bodyweight', group: 'core', recordType: 'reps_only', primaryMuscles: ['core'], secondaryMuscles: [], defaultSets: 3, defaultReps: 18, cue: '下背贴地，靠腹直肌收缩将肩胛骨卷离地面，不拉扯颈部' },
    { id: 'bw_leg_raise', name: '仰卧举腿', equipment: 'bodyweight', group: 'core', recordType: 'reps_only', primaryMuscles: ['core'], secondaryMuscles: [], defaultSets: 3, defaultReps: 12, cue: '双腿微屈缓慢下放至离地 10cm 控住，强化下腹' },
    { id: 'bw_mountain_climber', name: '登山跑', equipment: 'bodyweight', group: 'core', recordType: 'duration_sec', primaryMuscles: ['core', 'quads'], secondaryMuscles: ['shoulders'], defaultSets: 4, defaultDurationSec: 30, cue: '平板支撑位快速交替提膝，兼顾核心与心率燃脂' },
    { id: 'bw_burpee_low', name: '低冲击波比跳', equipment: 'bodyweight', group: 'core', recordType: 'reps_only', primaryMuscles: ['quads', 'chest', 'core'], secondaryMuscles: ['shoulders', 'glutes'], defaultSets: 3, defaultReps: 10, cue: '下蹲后交替后撤步进平板再起身举手，高效燃脂且护膝' }
  ];

  const EXERCISE_BY_ID = EXERCISES.reduce((acc, ex) => {
    acc[ex.id] = ex;
    return acc;
  }, {});

  const DEFAULT_ROUTINES = [
    {
      id: 'rt_db_full_30',
      name: '30分钟 · 哑铃全身保肌循环',
      equipmentTag: '哑铃',
      exercises: [
        { exerciseId: 'db_goblet_squat', sets: 4, reps: 12, weightKg: 12, durationSec: 0 },
        { exerciseId: 'db_floor_press', sets: 4, reps: 12, weightKg: 10, durationSec: 0 },
        { exerciseId: 'db_single_row', sets: 4, reps: 12, weightKg: 10, durationSec: 0 },
        { exerciseId: 'db_shoulder_press', sets: 3, reps: 10, weightKg: 8, durationSec: 0 },
        { exerciseId: 'bw_plank', sets: 3, reps: 0, weightKg: 0, durationSec: 45 }
      ]
    },
    {
      id: 'rt_bw_full_30',
      name: '30分钟 · 无器械徒手全身燃脂',
      equipmentTag: '无器械徒手',
      exercises: [
        { exerciseId: 'bw_squat', sets: 4, reps: 20, weightKg: 0, durationSec: 0 },
        { exerciseId: 'bw_pushup', sets: 4, reps: 12, weightKg: 0, durationSec: 0 },
        { exerciseId: 'bw_towel_pulldown', sets: 4, reps: 12, weightKg: 0, durationSec: 0 },
        { exerciseId: 'bw_alt_lunge', sets: 3, reps: 16, weightKg: 0, durationSec: 0 },
        { exerciseId: 'bw_mountain_climber', sets: 3, reps: 0, weightKg: 0, durationSec: 30 },
        { exerciseId: 'bw_plank', sets: 3, reps: 0, weightKg: 0, durationSec: 45 }
      ]
    },
    {
      id: 'rt_upper_core_30',
      name: '30分钟 · 上肢推拉 + 核心（下肢恢复日）',
      equipmentTag: '哑铃 + 徒手',
      exercises: [
        { exerciseId: 'db_floor_press', sets: 4, reps: 12, weightKg: 10, durationSec: 0 },
        { exerciseId: 'db_bent_row', sets: 4, reps: 12, weightKg: 10, durationSec: 0 },
        { exerciseId: 'db_lateral_raise', sets: 3, reps: 15, weightKg: 5, durationSec: 0 },
        { exerciseId: 'db_bicep_curl', sets: 3, reps: 12, weightKg: 8, durationSec: 0 },
        { exerciseId: 'bw_dead_bug', sets: 3, reps: 14, weightKg: 0, durationSec: 0 }
      ]
    }
  ];

  function filterExercises({ equipment, muscleGroup, query } = {}) {
    const q = (query || '').trim().toLowerCase();
    return EXERCISES.filter((ex) => {
      if (equipment && equipment !== 'all' && ex.equipment !== equipment) return false;
      if (muscleGroup && muscleGroup !== 'all' && ex.group !== muscleGroup) return false;
      if (q && !ex.name.toLowerCase().includes(q) && !ex.cue.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function calculateSessionStrengthMetrics(exercisesLog, weightKg) {
    let totalVolumeKg = 0;
    let workingSets = 0;
    let warmupSets = 0;
    let totalDurationSec = 0;

    for (const item of (exercisesLog || [])) {
      const sets = Array.isArray(item.sets) ? item.sets : [];
      for (const s of sets) {
        if (s.completed === false) continue;
        if (s.isWarmup) {
          warmupSets += 1;
        } else {
          workingSets += 1;
          const w = Math.max(0, Number(s.weightKg) || 0);
          const r = Math.max(0, Number(s.reps) || 0);
          totalVolumeKg += w * r;
        }
        totalDurationSec += Math.max(0, Number(s.durationSec) || 0);
      }
    }

    const kg = Math.max(40, Number(weightKg) || 70);
    // Estimate ~1.6 min per working set + 1 min per warmup set
    const estActiveMin = Math.max(5, Math.round(workingSets * 1.6 + warmupSets * 0.9 + totalDurationSec / 60));
    const estBurnKcal = Math.round((5.8 * 3.5 * kg / 200) * estActiveMin);

    return {
      totalVolumeKg: Math.round(totalVolumeKg),
      workingSets,
      warmupSets,
      estBurnKcal
    };
  }

  function computeMuscleRecoveryMap(todayStr, dailyLogs) {
    const logs = dailyLogs || {};
    const result = {};
    for (const id of Object.keys(MUSCLE_GROUPS)) {
      result[id] = {
        id,
        label: MUSCLE_GROUPS[id].label,
        status: 'detrained', // fatigued (<=48h) | recovered (3..7d) | detrained (>7d or never)
        daysSince: null,
        loadScore: 0
      };
    }

    // Scan last 10 days up to todayStr
    for (let offset = 0; offset <= 10; offset++) {
      const dateStr = NutritionMath.addDays(todayStr, -offset);
      const dayLog = logs[dateStr];
      if (!dayLog || !Array.isArray(dayLog.workouts)) continue;

      for (const w of dayLog.workouts) {
        if (w.completed === false) continue;

        // Strength exercises
        if (Array.isArray(w.strengthExercises) && w.strengthExercises.length > 0) {
          for (const se of w.strengthExercises) {
            const ex = EXERCISE_BY_ID[se.exerciseId];
            if (!ex) continue;
            const completedCount = (se.sets || []).filter((s) => s.completed !== false && !s.isWarmup).length || 1;
            for (const m of ex.primaryMuscles) {
              if (!result[m]) continue;
              if (result[m].daysSince === null || offset < result[m].daysSince) {
                result[m].daysSince = offset;
              }
              if (offset <= 2) result[m].loadScore += completedCount * 2;
            }
            for (const m of ex.secondaryMuscles) {
              if (!result[m]) continue;
              if (result[m].daysSince === null || offset < result[m].daysSince) {
                result[m].daysSince = offset;
              }
              if (offset <= 2) result[m].loadScore += completedCount;
            }
          }
        } else if (['outdoor_run', 'treadmill_run', 'treadmill_incline', 'stairmaster', 'hiking', 'cycling'].includes(w.activityType)) {
          // Cardio lower-body load awareness so AI avoids stacking squats right after heavy stairmaster/run
          const lowerMuscles = w.activityType === 'stairmaster' || w.activityType === 'treadmill_incline' || w.activityType === 'hiking'
            ? ['quads', 'glutes', 'calves']
            : ['quads', 'hamstrings', 'calves'];
          for (const m of lowerMuscles) {
            if (result[m].daysSince === null || offset < result[m].daysSince) {
              result[m].daysSince = offset;
            }
            if (offset <= 1) result[m].loadScore += 3;
          }
        }
      }
    }

    for (const id of Object.keys(result)) {
      const m = result[id];
      if (m.daysSince === null || m.daysSince > 7) {
        m.status = 'detrained';
      } else if (m.daysSince <= 2 && m.loadScore >= 2) {
        m.status = 'fatigued';
      } else {
        m.status = 'recovered';
      }
    }

    return result;
  }

  return {
    MUSCLE_GROUPS,
    GROUP_FILTERS,
    EXERCISES,
    EXERCISE_BY_ID,
    DEFAULT_ROUTINES,
    filterExercises,
    calculateSessionStrengthMetrics,
    computeMuscleRecoveryMap
  };
}));
