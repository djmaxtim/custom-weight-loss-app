(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FitApp = root.FitApp || {};
    root.FitApp.ExerciseDemos = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // 36 exercises bundled offline with Unlicense public-domain dual-frame coach photos (yuhonas/free-exercise-db)
  const PHOTO_EXERCISES = new Set([
    'db_goblet_squat', 'db_rdl', 'db_lunge', 'db_bulgarian_squat', 'db_glute_bridge',
    'db_single_row', 'db_bent_row', 'db_rear_delt_fly',
    'db_floor_press', 'db_incline_press', 'db_chest_fly',
    'db_shoulder_press', 'db_lateral_raise', 'db_bicep_curl', 'db_hammer_curl', 'db_tricep_ext',
    'db_thruster', 'db_russian_twist', 'db_farmer_walk',
    'bw_pushup', 'bw_knee_pushup', 'bw_wide_pushup', 'bw_diamond_pushup', 'bw_chair_dip',
    'bw_squat', 'bw_alt_lunge', 'bw_split_squat', 'bw_single_glute_bridge', 'bw_calf_raise',
    'bw_superman', 'bw_plank', 'bw_side_plank', 'bw_dead_bug', 'bw_crunch',
    'bw_leg_raise', 'bw_mountain_climber'
  ]);

  function pose(cfg) {
    const sh = cfg.sh || cfg.shR || [110, 56];
    const hip = cfg.hip || cfg.hipR || [110, 88];
    const shL = cfg.shL || [sh[0] - 2, sh[1] - 1];
    const shR = cfg.shR || sh;
    const hipL = cfg.hipL || [hip[0] - 2, hip[1]];
    const hipR = cfg.hipR || hip;
    return {
      head: cfg.head || [shR[0], shR[1] - 16],
      shL, shR,
      elL: cfg.elL || cfg.el || [shL[0] - 6, shL[1] + 18],
      elR: cfg.elR || cfg.el || [shR[0] + 6, shR[1] + 18],
      wrL: cfg.wrL || cfg.wr || [shL[0] - 4, shL[1] + 34],
      wrR: cfg.wrR || cfg.wr || [shR[0] + 4, shR[1] + 34],
      hipL, hipR,
      knL: cfg.knL || cfg.kn || [hipL[0] - 2, hipL[1] + 22],
      knR: cfg.knR || cfg.kn || [hipR[0] + 2, hipR[1] + 22],
      anL: cfg.anL || cfg.an || [hipL[0] - 2, 130],
      anR: cfg.anR || cfg.an || [hipR[0] + 2, 130]
    };
  }

  // Bespoke kinematic animations + step-by-step guides for all 40 strength exercises
  const DEMO_SPECS = {
    // ================= DUMBBELL — LEGS & GLUTES =================
    db_goblet_squat: {
      view: 'side', prop: 'none', dumbbell: 'chest', focus: 'quads', secondaryFocus: 'glutes', periodMs: 2400,
      tempo: '下蹲吸气 2 秒 · 底部略停 · 起身呼气发力',
      steps: ['双手捧住哑铃一端贴近胸前，双脚略宽于肩、脚尖微外展。', '屈髋屈膝缓慢下蹲至大腿平行地面，保持挺胸不弓背。', '脚跟踩实地面，臀腿同步发力站直并呼气。'],
      frames: [
        pose({ head: [112, 32], sh: [110, 48], el: [118, 66], wr: [126, 56], hip: [106, 84], kn: [110, 108], an: [108, 131] }),
        pose({ head: [118, 56], sh: [110, 70], el: [122, 86], wr: [128, 76], hip: [86, 100], kn: [122, 98], an: [108, 131] })
      ]
    },
    db_rdl: {
      view: 'side', prop: 'none', dumbbell: 'both', focus: 'hamstrings', secondaryFocus: 'glutes', periodMs: 2500,
      tempo: '髋部后推下放 2 秒 · 背部平直 · 夹臀拉起',
      steps: ['双手持哑铃置于大腿前侧，双膝保持微屈锁住角度。', '核心收紧，髋部向后推，让哑铃紧贴大腿与小腿前侧下放。', '感受大腿后侧明显牵拉后，臀部发力向前顶起恢复站立。'],
      frames: [
        pose({ head: [112, 32], sh: [110, 48], el: [114, 70], wr: [116, 90], hip: [106, 84], kn: [108, 108], an: [106, 131] }),
        pose({ head: [148, 60], sh: [132, 68], el: [130, 92], wr: [128, 114], hip: [90, 82], kn: [106, 108], an: [106, 131] })
      ]
    },
    db_lunge: {
      view: 'side', prop: 'none', dumbbell: 'both', focus: 'quads', secondaryFocus: 'glutes', periodMs: 2400,
      tempo: '保持上身直立垂直下蹲 · 前脚足中发力蹬起',
      steps: ['双手垂持哑铃，一脚向前迈出一大步，上身保持直立。', '垂直下蹲至前后膝盖均约呈 90°，后膝轻触或接近地面。', '前脚全掌发力蹬起回到起始位，完成一侧后换腿。'],
      frames: [
        pose({ head: [110, 34], sh: [110, 50], el: [110, 70], wr: [110, 90], hip: [108, 84], knL: [92, 108], anL: [74, 131], knR: [128, 108], anR: [138, 131] }),
        pose({ head: [110, 54], sh: [110, 70], el: [110, 90], wr: [110, 108], hip: [106, 102], knL: [92, 126], anL: [70, 130], knR: [138, 102], anR: [140, 131] })
      ]
    },
    db_bulgarian_squat: {
      view: 'side', prop: 'bench_left', dumbbell: 'both', focus: 'glutes', secondaryFocus: 'quads', periodMs: 2400,
      tempo: '后脚轻搭凳面 · 重心压在前腿 · 慢下快起',
      steps: ['背对训练凳站立，将后脚脚背轻搭在凳面上，双手持哑铃。', '上身微前倾，控制前腿屈膝下蹲至大腿与地面平行。', '用前腿臀部与大腿发力稳步蹬起，避免后脚过度借力。'],
      frames: [
        pose({ head: [120, 34], sh: [118, 50], el: [118, 70], wr: [118, 90], hip: [114, 84], knL: [94, 102], anL: [68, 100], knR: [130, 108], anR: [136, 131] }),
        pose({ head: [122, 54], sh: [118, 70], el: [118, 90], wr: [118, 108], hip: [112, 102], knL: [94, 122], anL: [68, 100], knR: [140, 102], anR: [138, 131] })
      ]
    },
    db_glute_bridge: {
      view: 'side', prop: 'mat', dumbbell: 'hip', focus: 'glutes', secondaryFocus: 'hamstrings', periodMs: 2300,
      tempo: '脚跟发力顶髋 · 顶峰夹臀停顿 1 秒 · 慢放',
      steps: ['仰卧屈膝双脚踩实地面，将哑铃横放于髋部折痕处并扶稳。', '脚跟发力向上顶起骨盆，使肩、髋、膝呈一条直线。', '顶峰用力夹紧臀部停顿 1 秒，再缓慢下放避免腰部反弓。'],
      frames: [
        pose({ head: [54, 122], sh: [72, 126], el: [88, 128], wr: [108, 124], hip: [110, 126], kn: [142, 98], an: [164, 130] }),
        pose({ head: [54, 122], sh: [72, 124], el: [92, 118], wr: [114, 102], hip: [114, 100], kn: [148, 92], an: [164, 130] })
      ]
    },

    // ================= DUMBBELL — BACK =================
    db_single_row: {
      view: 'side', prop: 'none', dumbbell: 'front', focus: 'back', secondaryFocus: 'biceps', periodMs: 2100,
      tempo: '手肘贴近身体向髋部拉起 · 背部发力不耸肩',
      steps: ['前后分腿俯身，非发力侧手稳撑支撑物或膝盖，背部平直。', '发力侧大臂贴近躯干，将哑铃向腰髋侧后上方拉起。', '顶峰挤压背阔肌停顿 1 秒，缓慢下放至手臂伸直。'],
      frames: [
        pose({ head: [146, 52], sh: [130, 62], elL: [134, 86], wrL: [132, 102], elR: [128, 88], wrR: [128, 112], hip: [92, 80], knL: [120, 104], anL: [126, 131], knR: [84, 106], anR: [76, 131] }),
        pose({ head: [146, 52], sh: [130, 62], elL: [134, 86], wrL: [132, 102], elR: [102, 58], wrR: [112, 82], hip: [92, 80], knL: [120, 104], anL: [126, 131], knR: [84, 106], anR: [76, 131] })
      ]
    },
    db_bent_row: {
      view: 'side', prop: 'none', dumbbell: 'both', focus: 'back', secondaryFocus: 'biceps', periodMs: 2200,
      tempo: '躯干前倾 45° 锁住核心 · 双肘向后上方拉起',
      steps: ['双脚与肩同宽微屈膝，屈髋前倾约 45°，核心绷紧挺直脊柱。', '沉肩收紧肩胛骨，双肘贴身向后上方拉起哑铃至腰侧。', '顶峰停顿 1 秒后控制缓慢下放，全程避免借力晃腰。'],
      frames: [
        pose({ head: [146, 54], sh: [130, 64], elL: [126, 88], wrL: [124, 110], elR: [132, 88], wrR: [130, 112], hip: [92, 82], kn: [104, 108], an: [98, 131] }),
        pose({ head: [146, 54], sh: [130, 64], elL: [104, 58], wrL: [112, 82], elR: [108, 60], wrR: [116, 84], hip: [92, 82], kn: [104, 108], an: [98, 131] })
      ]
    },
    db_rear_delt_fly: {
      view: 'front', prop: 'none', dumbbell: 'both', focus: 'shoulders', secondaryFocus: 'back', periodMs: 2200,
      tempo: '俯身微屈肘 · 向两侧平展挤压上背 · 慢放',
      steps: ['俯身保持脊柱平直，双手轻握小重量哑铃自然下垂。', '手肘固定微屈角度，双臂向身体两侧展开抬至与肩平齐。', '感受肩后束与上背挤压感，缓慢有控制地合拢回落。'],
      frames: [
        pose({ head: [110, 52], shL: [94, 62], shR: [126, 62], elL: [96, 84], wrL: [102, 102], elR: [124, 84], wrR: [118, 102], hipL: [98, 86], hipR: [122, 86], knL: [96, 108], knR: [124, 108], anL: [94, 131], anR: [126, 131] }),
        pose({ head: [110, 52], shL: [94, 62], shR: [126, 62], elL: [68, 64], wrL: [46, 66], elR: [152, 64], wrR: [174, 66], hipL: [98, 86], hipR: [122, 86], knL: [96, 108], knR: [124, 108], anL: [94, 131], anR: [126, 131] })
      ]
    },

    // ================= DUMBBELL — CHEST =================
    db_floor_press: {
      view: 'side', prop: 'mat', dumbbell: 'both', focus: 'chest', secondaryFocus: 'triceps', periodMs: 2200,
      tempo: '沉肩收胛 · 垂直向上推起呼气 · 慢放 2 秒',
      steps: ['仰卧于瑜伽垫或平板上，屈膝踩实地面，肩胛骨微收沉肩。', '大臂与身体约呈 45°，呼气垂直将哑铃推举至胸口正上方。', '吸气慢控下放 2 秒至大臂轻触垫面，再发力推起。'],
      frames: [
        pose({ head: [54, 120], sh: [74, 124], elL: [72, 126], wrL: [74, 104], elR: [78, 126], wrR: [80, 104], hip: [114, 124], kn: [144, 100], an: [164, 130] }),
        pose({ head: [54, 120], sh: [74, 124], elL: [74, 98], wrL: [74, 74], elR: [80, 98], wrR: [80, 74], hip: [114, 124], kn: [144, 100], an: [164, 130] })
      ]
    },
    db_incline_press: {
      view: 'side', prop: 'incline_bench', dumbbell: 'both', focus: 'chest', secondaryFocus: 'shoulders', periodMs: 2200,
      tempo: '上斜 30° 针对上胸 · 推至手臂微屈锁紧',
      steps: ['仰卧在 30° 上斜凳上，双脚踩稳地面，挺胸沉肩。', '哑铃置于上胸两侧，呼气发力垂直向上推起并向中线微靠。', '吸气慢放 2 秒感受上胸充分拉伸，肘关节不过度外展。'],
      frames: [
        pose({ head: [66, 70], sh: [80, 84], elL: [74, 100], wrL: [84, 80], elR: [80, 102], wrR: [90, 80], hip: [112, 106], kn: [142, 104], an: [148, 131] }),
        pose({ head: [66, 70], sh: [80, 84], elL: [82, 62], wrL: [84, 42], elR: [88, 62], wrR: [90, 42], hip: [112, 106], kn: [142, 104], an: [148, 131] })
      ]
    },
    db_chest_fly: {
      view: 'front', prop: 'bench_center', dumbbell: 'both', focus: 'chest', secondaryFocus: 'shoulders', periodMs: 2400,
      tempo: '如环抱大树般画弧开合 · 肘角全程固定',
      steps: ['仰卧平板上双手对握举起哑铃，手肘保持微屈固定角度。', '吸气将双臂沿弧线缓慢向两侧打开，直到胸肌有明显拉伸感。', '呼气像环抱大树一样用胸肌力量把哑铃合拢至胸口上方。'],
      frames: [
        pose({ head: [110, 62], shL: [92, 76], shR: [128, 76], elL: [62, 84], wrL: [46, 74], elR: [158, 84], wrR: [174, 74], hipL: [98, 104], hipR: [122, 104], knL: [88, 118], knR: [132, 118], anL: [84, 131], anR: [136, 131] }),
        pose({ head: [110, 62], shL: [92, 76], shR: [128, 76], elL: [88, 56], wrL: [102, 42], elR: [132, 56], wrR: [118, 42], hipL: [98, 104], hipR: [122, 104], knL: [88, 118], knR: [132, 118], anL: [84, 131], anR: [136, 131] })
      ]
    },

    // ================= DUMBBELL — SHOULDERS & ARMS =================
    db_shoulder_press: {
      view: 'front', prop: 'none', dumbbell: 'both', focus: 'shoulders', secondaryFocus: 'triceps', periodMs: 2200,
      tempo: '核心收紧不反弓腰 · 垂直推过头顶呼气',
      steps: ['站姿或坐姿挺胸收腹，双手持哑铃举至耳侧，小臂垂直地面。', '呼气将哑铃沿直线向上推举至头顶上方，注意不要锁死肘关节。', '吸气慢控下放回耳侧，全程保持躯干稳定不后仰。'],
      frames: [
        pose({ head: [110, 40], shL: [94, 56], shR: [126, 56], elL: [74, 62], wrL: [74, 44], elR: [146, 62], wrR: [146, 44], hipL: [98, 88], hipR: [122, 88], knL: [96, 110], knR: [124, 110], anL: [94, 131], anR: [126, 131] }),
        pose({ head: [110, 40], shL: [94, 56], shR: [126, 56], elL: [92, 34], wrL: [96, 16], elR: [128, 34], wrR: [124, 16], hipL: [98, 88], hipR: [122, 88], knL: [96, 110], knR: [124, 110], anL: [94, 131], anR: [126, 131] })
      ]
    },
    db_lateral_raise: {
      view: 'front', prop: 'none', dumbbell: 'both', focus: 'shoulders', periodMs: 2200,
      tempo: '手肘微屈抬至与肩齐平 · 避免耸肩借力',
      steps: ['自然站立挺胸沉肩，双手轻握小重量哑铃垂于身体两侧。', '手肘微屈略高于手腕，用肩中束带动双臂向两侧抬至与肩同高。', '顶峰稍作停顿后控制下放，不要靠身体前后晃动借力。'],
      frames: [
        pose({ head: [110, 34], shL: [94, 50], shR: [126, 50], elL: [88, 72], wrL: [90, 92], elR: [132, 72], wrR: [130, 92], hipL: [98, 84], hipR: [122, 84], knL: [96, 108], knR: [124, 108], anL: [94, 131], anR: [126, 131] }),
        pose({ head: [110, 34], shL: [94, 50], shR: [126, 50], elL: [66, 50], wrL: [44, 52], elR: [154, 50], wrR: [176, 52], hipL: [98, 84], hipR: [122, 84], knL: [96, 108], knR: [124, 108], anL: [94, 131], anR: [126, 131] })
      ]
    },
    db_bicep_curl: {
      view: 'side', prop: 'none', dumbbell: 'both', focus: 'biceps', periodMs: 2100,
      tempo: '大臂贴紧身侧不动 · 顶峰停顿 1 秒挤压二头',
      steps: ['自然站立掌心朝前持哑铃，双肘紧贴躯干两侧固定不动。', '呼气弯曲手肘将哑铃弯举至肩前，顶峰充分挤压肱二头肌。', '吸气控制缓慢下放 2 秒至手臂接近伸直，全程不耸肩。'],
      frames: [
        pose({ head: [110, 32], sh: [108, 48], el: [108, 72], wr: [112, 94], hip: [106, 84], kn: [108, 108], an: [106, 131] }),
        pose({ head: [110, 32], sh: [108, 48], el: [110, 72], wr: [124, 52], hip: [106, 84], kn: [108, 108], an: [106, 131] })
      ]
    },
    db_hammer_curl: {
      view: 'side', prop: 'none', dumbbell: 'both', focus: 'biceps', periodMs: 2200,
      tempo: '掌心相对交替弯举 · 全程控制不前后晃动',
      steps: ['双手掌心相对（对握）持哑铃垂于身侧，大臂贴紧身体。', '左右手交替向上弯举至肩前，保持手腕中立不翻腕。', '缓慢下放控制离心过程，强化肱肌与前臂线条。'],
      loop: true,
      frames: [
        pose({ head: [110, 32], sh: [108, 48], elL: [106, 72], wrL: [122, 52], elR: [110, 72], wrR: [114, 94], hip: [106, 84], kn: [108, 108], an: [106, 131] }),
        pose({ head: [110, 32], sh: [108, 48], elL: [106, 72], wrL: [110, 94], elR: [110, 72], wrR: [126, 52], hip: [106, 84], kn: [108, 108], an: [106, 131] })
      ]
    },
    db_tricep_ext: {
      view: 'side', prop: 'none', dumbbell: 'overhead', focus: 'triceps', periodMs: 2200,
      tempo: '大臂夹紧耳侧不动 · 前臂向上伸直发力',
      steps: ['双手托住一只哑铃高举过头顶，双大臂贴近耳侧保持垂直。', '吸气屈肘将哑铃缓慢下放至颈后，感受大臂后侧充分拉伸。', '呼气靠肱三头肌发力将前臂重新伸直推回顶点。'],
      frames: [
        pose({ head: [110, 40], sh: [108, 56], el: [106, 34], wr: [92, 48], hip: [106, 88], kn: [108, 110], an: [106, 131] }),
        pose({ head: [110, 40], sh: [108, 56], el: [106, 34], wr: [106, 14], hip: [106, 88], kn: [108, 110], an: [106, 131] })
      ]
    },

    // ================= DUMBBELL — CORE & FULL BODY =================
    db_thruster: {
      view: 'side', prop: 'none', dumbbell: 'both', focus: 'quads', secondaryFocus: 'shoulders', periodMs: 2800,
      tempo: '深蹲起身顺势爆发推举 · 全身连贯呼气',
      steps: ['双手持哑铃架于双肩前侧，双脚与肩同宽站立。', '屈髋下蹲至大腿平行地面，保持手肘微抬、核心收紧。', '爆发力蹬地起身，顺势将哑铃一口气推举过头顶。'],
      loop: true,
      frames: [
        pose({ head: [112, 38], sh: [110, 54], el: [116, 68], wr: [118, 52], hip: [106, 88], kn: [110, 110], an: [108, 131] }),
        pose({ head: [116, 60], sh: [108, 74], el: [118, 86], wr: [120, 70], hip: [86, 102], kn: [122, 100], an: [108, 131] }),
        pose({ head: [112, 38], sh: [110, 54], el: [110, 34], wr: [110, 14], hip: [106, 88], kn: [110, 110], an: [108, 131] })
      ]
    },
    db_russian_twist: {
      view: 'front', prop: 'mat', dumbbell: 'chest', focus: 'core', periodMs: 2200,
      tempo: '坐姿微后仰 · 胸椎带动哑铃左右匀速转体',
      steps: ['坐于垫上屈膝，上身挺直微微后仰约 45°，双手抱紧一只哑铃。', '核心绷紧，用腹斜肌带动胸椎向左侧匀速转体，视线随哑铃移动。', '再平稳转向右侧，全程避免只甩手臂或驼背。'],
      loop: true,
      frames: [
        pose({ head: [106, 60], shL: [90, 76], shR: [120, 78], elL: [74, 92], wrL: [68, 104], elR: [96, 94], wrR: [76, 104], hipL: [98, 114], hipR: [122, 114], knL: [94, 96], knR: [126, 96], anL: [96, 126], anR: [124, 126] }),
        pose({ head: [114, 60], shL: [100, 78], shR: [130, 76], elL: [124, 94], wrL: [144, 104], elR: [146, 92], wrR: [152, 104], hipL: [98, 114], hipR: [122, 114], knL: [94, 96], knR: [126, 96], anL: [96, 126], anR: [124, 126] })
      ]
    },
    db_farmer_walk: {
      view: 'side', prop: 'none', dumbbell: 'both', focus: 'core', secondaryFocus: 'back', periodMs: 1800,
      tempo: '挺胸沉肩收腹 · 稳健迈步不左右晃动',
      steps: ['双手各握较重哑铃自然垂于体侧，挺胸沉肩目视前方。', '核心收紧像系紧腰带，保持双肩水平不倾斜。', '以稳定步频匀速前行至规定时间，强化握力与全身核心稳定。'],
      loop: true,
      frames: [
        pose({ head: [112, 32], sh: [110, 48], elL: [108, 70], wrL: [108, 92], elR: [112, 70], wrR: [112, 92], hip: [108, 84], knL: [94, 108], anL: [84, 130], knR: [124, 108], anR: [132, 131] }),
        pose({ head: [112, 30], sh: [110, 46], elL: [108, 68], wrL: [108, 90], elR: [112, 68], wrR: [112, 90], hip: [108, 82], knL: [124, 106], anL: [132, 131], knR: [94, 108], anR: [84, 130] })
      ]
    },

    // ================= BODYWEIGHT — CHEST & PUSH =================
    bw_pushup: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'chest', secondaryFocus: 'triceps', periodMs: 2200,
      tempo: '身体成一条直线 · 胸口贴近地面后呼气推起',
      steps: ['双手略宽于肩撑地，收紧腹肌与臀部，头肩髋踝呈一条直线。', '吸气屈肘（大臂与躯干呈 45°）缓慢下放至胸口距地一拳。', '呼气胸肌与三头同步发力推起回到平板支撑位。'],
      frames: [
        pose({ head: [164, 72], sh: [148, 84], el: [148, 108], wr: [148, 130], hip: [106, 98], kn: [78, 114], an: [52, 130] }),
        pose({ head: [168, 104], sh: [148, 112], el: [132, 102], wr: [148, 130], hip: [106, 116], kn: [78, 124], an: [52, 130] })
      ]
    },
    bw_knee_pushup: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'chest', secondaryFocus: 'triceps', periodMs: 2200,
      tempo: '双膝跪垫核心收紧 · 慢放控制胸肌发力',
      steps: ['双膝跪垫或双手撑稳高处（如沙发沿），肩髋膝保持直线。', '吸气控制身体匀速下放，让胸部贴近支撑面。', '呼气发力推起，专注感受胸肌收缩而非耸肩。'],
      frames: [
        pose({ head: [162, 76], sh: [146, 88], el: [146, 110], wr: [146, 130], hip: [104, 104], kn: [74, 128], an: [54, 114] }),
        pose({ head: [166, 106], sh: [146, 114], el: [130, 104], wr: [146, 130], hip: [104, 118], kn: [74, 128], an: [54, 114] })
      ]
    },
    bw_wide_pushup: {
      view: 'front', prop: 'mat', dumbbell: 'none', focus: 'chest', secondaryFocus: 'shoulders', periodMs: 2200,
      tempo: '双手宽于肩 · 感受胸肌外沿充分拉伸',
      steps: ['双手间距设为约 1.5 倍肩宽撑地，手指微向外展。', '收紧核心缓慢屈肘下放，感受胸大肌外侧充分拉开。', '呼气集中胸肌力量推起，避免塌腰。'],
      frames: [
        pose({ head: [110, 62], shL: [90, 76], shR: [130, 76], elL: [68, 102], wrL: [54, 130], elR: [152, 102], wrR: [166, 130], hipL: [98, 98], hipR: [122, 98], knL: [94, 114], knR: [126, 114], anL: [92, 126], anR: [128, 126] }),
        pose({ head: [110, 96], shL: [90, 108], shR: [130, 108], elL: [56, 102], wrL: [54, 130], elR: [164, 102], wrR: [166, 130], hipL: [98, 116], hipR: [122, 116], knL: [94, 122], knR: [126, 122], anL: [92, 128], anR: [128, 128] })
      ]
    },
    bw_diamond_pushup: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'triceps', secondaryFocus: 'chest', periodMs: 2300,
      tempo: '双手靠拢呈菱形 · 手肘贴紧身侧主攻三头',
      steps: ['双手在胸口正下方靠拢，大拇指与食指围成菱形撑地。', '吸气慢放身体，手肘尽量向后贴近身体两侧。', '呼气用力伸直手臂推起，重点刺激大臂后侧肱三头肌。'],
      frames: [
        pose({ head: [162, 72], sh: [146, 84], el: [142, 108], wr: [140, 130], hip: [104, 98], kn: [78, 114], an: [52, 130] }),
        pose({ head: [166, 106], sh: [146, 114], el: [126, 102], wr: [140, 130], hip: [104, 116], kn: [78, 124], an: [52, 130] })
      ]
    },
    bw_chair_dip: {
      view: 'side', prop: 'chair_left', dumbbell: 'none', focus: 'triceps', secondaryFocus: 'shoulders', periodMs: 2200,
      tempo: '背部紧贴椅沿垂直下放 · 伸肘推起呼气',
      steps: ['背对稳固椅子，双手撑住椅沿、臀部移出椅面，双腿微屈或伸直。', '吸气屈肘让臀部贴近椅沿垂直下放，至大臂接近平行地面。', '呼气肱三头肌发力撑起身体，注意不要耸肩。'],
      frames: [
        pose({ head: [102, 56], sh: [98, 72], el: [86, 84], wr: [78, 96], hip: [108, 100], kn: [140, 104], an: [164, 130] }),
        pose({ head: [102, 76], sh: [98, 92], el: [78, 86], wr: [78, 96], hip: [108, 118], kn: [140, 104], an: [164, 130] })
      ]
    },

    // ================= BODYWEIGHT — LEGS & GLUTES =================
    bw_squat: {
      view: 'side', prop: 'none', dumbbell: 'none', focus: 'quads', secondaryFocus: 'glutes', periodMs: 2200,
      tempo: '下蹲双臂前伸平衡 · 起身夹臀呼气',
      steps: ['双脚略宽于肩站立，脚尖微向外展约 15°。', '吸气屈髋向后坐下，双臂自然前平举保持平衡，膝盖与脚尖同向。', '脚跟发力起身站直，顶峰微夹臀呼气。'],
      frames: [
        pose({ head: [112, 32], sh: [110, 48], el: [110, 68], wr: [112, 86], hip: [106, 84], kn: [108, 108], an: [108, 131] }),
        pose({ head: [118, 56], sh: [110, 70], el: [130, 68], wr: [152, 66], hip: [84, 100], kn: [122, 98], an: [108, 131] })
      ]
    },
    bw_alt_lunge: {
      view: 'side', prop: 'none', dumbbell: 'none', focus: 'quads', secondaryFocus: 'glutes', periodMs: 2600,
      tempo: '左右脚交替迈步下蹲 · 核心收紧躯干直立',
      steps: ['自然站立核心收紧，右脚向前迈出一大步。', '垂直下蹲至双膝约 90°，前膝不过度内扣。', '蹬地还原站姿后立刻换左脚迈步交替进行。'],
      loop: true,
      frames: [
        pose({ head: [110, 32], sh: [110, 48], el: [110, 68], wr: [110, 84], hip: [108, 84], knL: [106, 108], anL: [106, 131], knR: [110, 108], anR: [110, 131] }),
        pose({ head: [112, 54], sh: [110, 70], el: [114, 84], wr: [108, 92], hip: [106, 102], knL: [90, 126], anL: [70, 130], knR: [138, 102], anR: [140, 131] }),
        pose({ head: [110, 32], sh: [110, 48], el: [110, 68], wr: [110, 84], hip: [108, 84], knL: [106, 108], anL: [106, 131], knR: [110, 108], anR: [110, 131] }),
        pose({ head: [108, 54], sh: [110, 70], el: [106, 84], wr: [112, 92], hip: [110, 102], knL: [138, 102], anL: [140, 131], knR: [90, 126], anR: [70, 130] })
      ]
    },
    bw_split_squat: {
      view: 'side', prop: 'bench_left', dumbbell: 'none', focus: 'glutes', secondaryFocus: 'quads', periodMs: 2200,
      tempo: '后脚搭凳面 · 垂直下蹲感受前腿臀腿发力',
      steps: ['后脚脚背轻搭床沿或椅子，前脚踩稳，重心落在前腿足中。', '吸气垂直下蹲，双臂可前伸辅助保持平衡。', '呼气前腿发力站起，做完规定次数后换另一条腿。'],
      frames: [
        pose({ head: [120, 34], sh: [118, 50], el: [120, 68], wr: [116, 80], hip: [114, 84], knL: [94, 102], anL: [68, 100], knR: [130, 108], anR: [136, 131] }),
        pose({ head: [122, 54], sh: [118, 70], el: [134, 72], wr: [148, 70], hip: [112, 102], knL: [94, 122], anL: [68, 100], knR: [140, 102], anR: [138, 131] })
      ]
    },
    bw_single_glute_bridge: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'glutes', secondaryFocus: 'hamstrings', periodMs: 2300,
      tempo: '一腿伸直抬高 · 支撑侧臀部发力顶起骨盆',
      steps: ['仰卧垫上双臂放身侧，一腿屈膝踩地，另一腿伸直向上抬起。', '呼气用支撑腿的臀部发力将骨盆顶高至肩髋膝成直线。', '顶峰夹臀停顿 1 秒后缓慢下放，保持骨盆水平不歪斜。'],
      frames: [
        pose({ head: [52, 122], sh: [70, 126], el: [88, 128], wr: [106, 128], hip: [110, 126], knL: [134, 96], anL: [158, 66], knR: [142, 100], anR: [164, 130] }),
        pose({ head: [52, 122], sh: [70, 124], el: [88, 128], wr: [108, 128], hip: [114, 98], knL: [140, 72], anL: [166, 46], knR: [148, 92], anR: [164, 130] })
      ]
    },
    bw_wall_sit: {
      view: 'side', prop: 'wall_left', dumbbell: 'none', focus: 'quads', secondaryFocus: 'glutes', periodMs: 2800,
      tempo: '静力保持 · 背部紧贴墙面 · 均匀深呼吸',
      steps: ['背部与后脑勺紧贴墙面，双脚向前移约一步并分开与肩同宽。', '沿墙面缓慢下滑至大腿平行地面、小腿垂直地面（约 90°）。', '双手自然垂放或抱胸，保持均匀呼吸坚持到倒计时结束。'],
      isometric: true,
      frames: [
        pose({ head: [76, 48], sh: [76, 64], el: [78, 84], wr: [92, 92], hip: [76, 98], kn: [116, 98], an: [116, 131] }),
        pose({ head: [76, 49], sh: [76, 65], el: [78, 85], wr: [93, 92], hip: [76, 99], kn: [116, 99], an: [116, 131] })
      ]
    },
    bw_calf_raise: {
      view: 'side', prop: 'none', dumbbell: 'none', focus: 'calves', periodMs: 1900,
      tempo: '踮脚至最高点停顿 1 秒 · 缓慢落回地面',
      steps: ['双脚与髋同宽自然站立，手可轻扶墙面或椅背保持平衡。', '呼气用力踮起脚跟至最高点，充分挤压小腿后侧肌肉 1 秒。', '吸气慢控 2 秒落回地面，避免快速弹跳借力。'],
      frames: [
        pose({ head: [110, 36], sh: [110, 52], el: [110, 72], wr: [110, 88], hip: [108, 86], kn: [110, 110], an: [108, 131] }),
        pose({ head: [110, 26], sh: [110, 42], el: [110, 62], wr: [110, 78], hip: [108, 76], kn: [110, 100], an: [110, 121] })
      ]
    },

    // ================= BODYWEIGHT — BACK & POSTURE =================
    bw_superman: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'back', secondaryFocus: 'glutes', periodMs: 2400,
      tempo: '同时轻抬胸口与双腿 · 顶峰停 1 秒感受下背发力',
      steps: ['俯卧于瑜伽垫上，双臂向前伸直、双腿向后自然伸展。', '呼气同时轻抬胸口、双臂与双腿离地，视线微向下看保持颈部中立。', '顶峰夹紧臀背停顿 1 秒，吸气缓慢放回垫面。'],
      frames: [
        pose({ head: [152, 122], sh: [134, 126], el: [156, 126], wr: [178, 128], hip: [96, 126], kn: [72, 128], an: [46, 128] }),
        pose({ head: [156, 102], sh: [136, 110], el: [160, 100], wr: [182, 92], hip: [96, 126], kn: [72, 116], an: [46, 102] })
      ]
    },
    bw_wyt_raise: {
      view: 'front', prop: 'mat', dumbbell: 'none', focus: 'back', secondaryFocus: 'shoulders', periodMs: 3200,
      tempo: '俯卧缓慢切换 W → Y → T · 挤压中下斜方肌',
      steps: ['俯卧于垫上，胸口微离地，双臂先屈肘向两侧夹紧摆出「W」字。', '再向前上方斜举伸直摆出「Y」字，拇指朝向天花板。', '最后双臂向正两侧平展成「T」字，全程沉肩不耸肩。'],
      loop: true,
      frames: [
        pose({ head: [110, 36], shL: [94, 52], shR: [126, 52], elL: [72, 68], wrL: [62, 46], elR: [148, 68], wrR: [158, 46], hipL: [98, 86], hipR: [122, 86], knL: [96, 108], knR: [124, 108], anL: [94, 130], anR: [126, 130] }),
        pose({ head: [110, 36], shL: [94, 52], shR: [126, 52], elL: [76, 36], wrL: [60, 20], elR: [144, 36], wrR: [160, 20], hipL: [98, 86], hipR: [122, 86], knL: [96, 108], knR: [124, 108], anL: [94, 130], anR: [126, 130] }),
        pose({ head: [110, 36], shL: [94, 52], shR: [126, 52], elL: [68, 52], wrL: [44, 52], elR: [152, 52], wrR: [176, 52], hipL: [98, 86], hipR: [122, 86], knL: [96, 108], knR: [124, 108], anL: [94, 130], anR: [126, 130] })
      ]
    },
    bw_towel_pulldown: {
      view: 'front', prop: 'towel', dumbbell: 'none', focus: 'back', secondaryFocus: 'shoulders', periodMs: 2400,
      tempo: '双手向外绷紧毛巾 · 下拉至锁骨位置挤压背阔肌',
      steps: ['俯卧于垫上，双手宽握一条毛巾两端并向前上方伸直。', '保持双手始终用力把毛巾向外扯紧，模拟器械阻力。', '呼气屈肘将毛巾下拉至锁骨/胸前位置，用力挤压背阔肌 1 秒。'],
      frames: [
        pose({ head: [110, 44], shL: [94, 58], shR: [126, 58], elL: [84, 36], wrL: [76, 18], elR: [136, 36], wrR: [144, 18], hipL: [98, 90], hipR: [122, 90], knL: [96, 112], knR: [124, 112], anL: [94, 130], anR: [126, 130] }),
        pose({ head: [110, 44], shL: [94, 58], shR: [126, 58], elL: [70, 74], wrL: [76, 50], elR: [150, 74], wrR: [144, 50], hipL: [98, 90], hipR: [122, 90], knL: [96, 112], knR: [124, 112], anL: [94, 130], anR: [126, 130] })
      ]
    },

    // ================= BODYWEIGHT — CORE & HIIT =================
    bw_plank: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'core', secondaryFocus: 'shoulders', periodMs: 2800,
      tempo: '静力支撑 · 肘在肩正下方 · 收腹夹臀不塌腰',
      steps: ['双前臂撑垫，手肘垂直位于肩膀正下方，脚尖蹬地撑起身体。', '用力收紧腹部与臀部，使耳、肩、髋、踝呈一条稳定直线。', '保持均匀浅呼吸不要憋气，一旦出现塌腰即休息结束本组。'],
      isometric: true,
      frames: [
        pose({ head: [164, 98], sh: [146, 104], el: [144, 128], wr: [166, 128], hip: [104, 108], kn: [76, 118], an: [50, 128] }),
        pose({ head: [164, 97], sh: [146, 103], el: [144, 128], wr: [166, 128], hip: [104, 106], kn: [76, 117], an: [50, 128] })
      ]
    },
    bw_side_plank: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'core', secondaryFocus: 'shoulders', periodMs: 2800,
      tempo: '侧桥保持身体成直线 · 顶髋收紧侧腹 · 左右交替',
      steps: ['侧卧垫上，下方前臂撑地且手肘在肩正下方，双脚叠放或前后交错。', '呼气向上顶起骨盆使身体成一条斜直线，上方手臂可向上伸直。', '保持侧腹收紧不塌髋，完成计时后换另一侧进行。'],
      isometric: true,
      frames: [
        pose({ head: [158, 76], sh: [142, 90], elL: [142, 128], wrL: [162, 128], elR: [142, 66], wrR: [142, 44], hip: [104, 104], kn: [76, 116], an: [50, 128] }),
        pose({ head: [158, 74], sh: [142, 88], elL: [142, 128], wrL: [162, 128], elR: [142, 64], wrR: [142, 42], hip: [104, 101], kn: [76, 115], an: [50, 128] })
      ]
    },
    bw_dead_bug: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'core', periodMs: 2800,
      tempo: '下背紧贴垫面 · 对侧手脚缓慢交替伸展',
      steps: ['仰卧垫上，双臂垂直举向天花板，双腿屈膝 90° 抬离地面。', '呼气将下背牢牢压紧垫面，同时缓慢伸展对侧手臂与腿部。', '吸气收回起始位后立刻换另一侧手脚交替，全程切忌腰部悬空。'],
      loop: true,
      frames: [
        pose({ head: [66, 122], sh: [84, 124], elL: [84, 102], wrL: [84, 82], elR: [62, 116], wrR: [42, 114], hip: [120, 124], knL: [146, 118], anL: [176, 118], knR: [124, 98], anR: [148, 98] }),
        pose({ head: [66, 122], sh: [84, 124], elL: [62, 116], wrL: [42, 114], elR: [84, 102], wrR: [84, 82], hip: [120, 124], knL: [124, 98], anL: [148, 98], knR: [146, 118], anR: [176, 118] })
      ]
    },
    bw_crunch: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'core', periodMs: 2100,
      tempo: '呼气卷起肩胛骨离地 · 下背贴垫不拉扯颈部',
      steps: ['仰卧屈膝双脚平放垫上，双手轻扶耳侧或交叉贴胸。', '呼气用腹直肌发力将上背和肩胛骨卷离地面，下背始终贴垫。', '顶峰停顿 1 秒感受腹部酸胀，吸气缓慢放回但头肩不完全泄力。'],
      frames: [
        pose({ head: [58, 122], sh: [78, 125], el: [70, 112], wr: [62, 118], hip: [116, 125], kn: [146, 98], an: [168, 130] }),
        pose({ head: [76, 94], sh: [92, 106], el: [96, 92], wr: [82, 92], hip: [116, 125], kn: [146, 98], an: [168, 130] })
      ]
    },
    bw_leg_raise: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'core', periodMs: 2400,
      tempo: '双腿抬至垂直地面 · 慢放至离地 10cm 控住',
      steps: ['仰卧垫上，双手放在臀侧或垫在臀下稳住骨盆，双腿并拢微屈。', '呼气下腹发力将双腿抬起至接近垂直地面。', '吸气慢控下放至脚跟离地约 10cm 停住，腰部始终贴地。'],
      frames: [
        pose({ head: [56, 122], sh: [74, 126], el: [94, 128], wr: [114, 128], hip: [112, 126], kn: [144, 122], an: [176, 118] }),
        pose({ head: [56, 122], sh: [74, 126], el: [94, 128], wr: [114, 128], hip: [112, 126], kn: [114, 94], an: [116, 62] })
      ]
    },
    bw_mountain_climber: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'core', secondaryFocus: 'quads', periodMs: 1400,
      tempo: '平板位收紧核心 · 左右提膝快速交替燃脂',
      steps: ['双手撑地进入高平板支撑位，肩在腕正上方，核心绷紧。', '保持臀部不上下大幅起伏，一侧膝盖快速提向胸口方向。', '左右腿如跑步般流畅交替提膝，兼顾核心稳定与高效燃脂。'],
      loop: true,
      frames: [
        pose({ head: [164, 72], sh: [148, 84], el: [148, 108], wr: [148, 130], hip: [106, 96], knL: [124, 108], anL: [104, 126], knR: [78, 114], anR: [52, 130] }),
        pose({ head: [164, 72], sh: [148, 84], el: [148, 108], wr: [148, 130], hip: [106, 96], knL: [78, 114], anL: [52, 130], knR: [124, 108], anR: [104, 126] })
      ]
    },
    bw_burpee_low: {
      view: 'side', prop: 'mat', dumbbell: 'none', focus: 'quads', secondaryFocus: 'core', periodMs: 3200,
      tempo: '下蹲撑地 → 后撤步进平板 → 起身举手（护膝低冲击）',
      steps: ['自然站立，屈髋下蹲双手撑于双脚前侧地面。', '双脚依次向后迈一步进入标准高平板位，核心收紧不塌腰。', '双脚依次迈回双手旁，起身站直并高举双臂（免跳跃更护膝）。'],
      loop: true,
      frames: [
        pose({ head: [112, 36], sh: [110, 52], el: [112, 32], wr: [114, 14], hip: [108, 86], kn: [110, 108], an: [108, 131] }),
        pose({ head: [132, 86], sh: [122, 98], el: [128, 114], wr: [134, 130], hip: [92, 110], kn: [116, 108], an: [104, 131] }),
        pose({ head: [164, 76], sh: [148, 88], el: [146, 110], wr: [146, 130], hip: [106, 100], kn: [78, 116], an: [52, 130] }),
        pose({ head: [132, 86], sh: [122, 98], el: [128, 114], wr: [134, 130], hip: [92, 110], kn: [116, 108], an: [104, 131] })
      ]
    }
  };

  const JOINT_KEYS = ['head', 'shL', 'shR', 'elL', 'elR', 'wrL', 'wrR', 'hipL', 'hipR', 'knL', 'knR', 'anL', 'anR'];

  function easeInOutSine(t) {
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  }

  function lerpPose(a, b, t) {
    const out = {};
    for (let i = 0; i < JOINT_KEYS.length; i++) {
      const k = JOINT_KEYS[i];
      out[k] = [
        a[k][0] + (b[k][0] - a[k][0]) * t,
        a[k][1] + (b[k][1] - a[k][1]) * t
      ];
    }
    return out;
  }

  function samplePose(spec, elapsedMs) {
    const frames = spec.frames;
    const period = spec.periodMs || 2200;
    const u = ((elapsedMs % period) + period) % period / period;

    if (frames.length === 2 && !spec.loop) {
      const half = u < 0.5 ? u * 2 : (1 - u) * 2;
      const eased = easeInOutSine(half);
      return { pose: lerpPose(frames[0], frames[1], eased), intensity: eased, phaseIdx: u < 0.5 ? 0 : 1 };
    }

    const n = frames.length;
    const scaled = u * n;
    const idx = Math.floor(scaled) % n;
    const nextIdx = (idx + 1) % n;
    const localT = easeInOutSine(scaled - Math.floor(scaled));
    const pulse = 0.5 + 0.5 * Math.sin(u * Math.PI * 2);
    return { pose: lerpPose(frames[idx], frames[nextIdx], localT), intensity: pulse, phaseIdx: idx % 2 };
  }

  // Sculpted anatomical tapered limb polygon between point A (radius r1) and B (radius r2)
  function limbPoly(a, b, r1, r2) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const p1 = [a[0] + nx * r1, a[1] + ny * r1];
    const p2 = [b[0] + nx * r2, b[1] + ny * r2];
    const p3 = [b[0] - nx * r2, b[1] - ny * r2];
    const p4 = [a[0] - nx * r1, a[1] - ny * r1];
    return `${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)} ${p3[0].toFixed(1)},${p3[1].toFixed(1)} ${p4[0].toFixed(1)},${p4[1].toFixed(1)}`;
  }

  // Returns anatomical red muscle segment coordinates for openGym-style direct red muscle highlighting
  function getMuscleHighlightLines(p, focus) {
    const mid = (a, b, t) => [a[0] + (b[0] - a[0]) * (t == null ? 0.5 : t), a[1] + (b[1] - a[1]) * (t == null ? 0.5 : t)];
    const sh = mid(p.shL, p.shR);
    const hip = mid(p.hipL, p.hipR);

    switch (focus) {
      case 'quads':
        return [
          { a: mid(p.hipR, p.knR, 0.18), b: mid(p.hipR, p.knR, 0.82), w: 9.5 },
          { a: mid(p.hipL, p.knL, 0.22), b: mid(p.hipL, p.knL, 0.78), w: 8 }
        ];
      case 'hamstrings':
        return [
          { a: mid(p.hipR, p.knR, 0.15), b: mid(p.hipR, p.knR, 0.85), w: 9 },
          { a: mid(hip, p.knL, 0.2), b: mid(hip, p.knL, 0.8), w: 7.5 }
        ];
      case 'glutes':
        return [
          { a: [p.hipR[0] - 4, p.hipR[1] - 3], b: [p.hipR[0] + 4, p.hipR[1] + 5], w: 13 },
          { a: mid(p.hipR, p.knR, 0.1), b: mid(p.hipR, p.knR, 0.45), w: 8.5 }
        ];
      case 'calves':
        return [
          { a: mid(p.knR, p.anR, 0.16), b: mid(p.knR, p.anR, 0.68), w: 8 },
          { a: mid(p.knL, p.anL, 0.16), b: mid(p.knL, p.anL, 0.68), w: 7 }
        ];
      case 'chest':
        return [
          { a: mid(p.shL, p.hipL, 0.18), b: mid(p.shR, p.hipR, 0.18), w: 11 },
          { a: mid(sh, hip, 0.12), b: mid(sh, hip, 0.42), w: 10.5 }
        ];
      case 'back':
        return [
          { a: mid(sh, hip, 0.12), b: mid(sh, hip, 0.68), w: 12 },
          { a: mid(p.shL, p.hipL, 0.25), b: mid(p.shR, p.hipR, 0.25), w: 9 }
        ];
      case 'shoulders':
        return [
          { a: [p.shR[0] - 3, p.shR[1] - 2], b: mid(p.shR, p.elR, 0.35), w: 10.5 },
          { a: [p.shL[0] + 3, p.shL[1] - 2], b: mid(p.shL, p.elL, 0.35), w: 9.5 }
        ];
      case 'biceps':
        return [
          { a: mid(p.shR, p.elR, 0.2), b: mid(p.shR, p.elR, 0.8), w: 8 },
          { a: mid(p.shL, p.elL, 0.2), b: mid(p.shL, p.elL, 0.8), w: 7 }
        ];
      case 'triceps':
        return [
          { a: mid(p.shR, p.elR, 0.18), b: mid(p.shR, p.elR, 0.82), w: 8.5 },
          { a: mid(p.shL, p.elL, 0.18), b: mid(p.shL, p.elL, 0.82), w: 7.5 }
        ];
      case 'core':
        return [
          { a: mid(sh, hip, 0.38), b: mid(sh, hip, 0.90), w: 11.5 }
        ];
      default:
        return [
          { a: mid(sh, hip, 0.2), b: mid(sh, hip, 0.8), w: 11 }
        ];
    }
  }

  function renderPropSvg(prop) {
    switch (prop) {
      case 'mat':
        return '<rect x="30" y="129" width="160" height="7" rx="3.5" fill="#DCE8F8" stroke="#BDD4F5" stroke-width="1" />';
      case 'bench_left':
        return '<rect x="34" y="99" width="46" height="9" rx="4" fill="#CBD5E1" stroke="#94A3B8" stroke-width="1" /><line x1="43" y1="108" x2="43" y2="132" stroke="#94A3B8" stroke-width="4.5" stroke-linecap="round" /><line x1="71" y1="108" x2="71" y2="132" stroke="#94A3B8" stroke-width="4.5" stroke-linecap="round" />';
      case 'chair_left':
        return '<rect x="40" y="95" width="42" height="8" rx="3.5" fill="#CBD5E1" stroke="#94A3B8" stroke-width="1" /><line x1="45" y1="60" x2="45" y2="132" stroke="#94A3B8" stroke-width="4.5" stroke-linecap="round" /><line x1="77" y1="103" x2="77" y2="132" stroke="#94A3B8" stroke-width="4.5" stroke-linecap="round" />';
      case 'incline_bench':
        return '<line x1="54" y1="79" x2="108" y2="112" stroke="#CBD5E1" stroke-width="10" stroke-linecap="round" /><line x1="108" y1="112" x2="132" y2="112" stroke="#CBD5E1" stroke-width="9" stroke-linecap="round" /><line x1="74" y1="95" x2="74" y2="132" stroke="#94A3B8" stroke-width="4.5" stroke-linecap="round" /><line x1="122" y1="115" x2="122" y2="132" stroke="#94A3B8" stroke-width="4.5" stroke-linecap="round" />';
      case 'bench_center':
        return '<rect x="85" y="53" width="50" height="64" rx="11" fill="#E2E8F0" stroke="#CBD5E1" stroke-width="1" />';
      case 'wall_left':
        return '<rect x="50" y="18" width="14" height="115" rx="4" fill="#E2E8F0" stroke="#CBD5E1" stroke-width="1" />';
      case 'towel':
        return '<rect x="34" y="129" width="152" height="6" rx="3" fill="#E2E8F0" />';
      default:
        return '';
    }
  }

  // OpenGym / GymVisual-inspired sculpted anatomical SVG with direct red active muscle fibers
  function buildAnatomicalSvgMarkup(exerciseId, compact) {
    const spec = DEMO_SPECS[exerciseId] || DEMO_SPECS.bw_squat;
    const cls = compact ? 'ex-demo-svg ex-demo-thumb' : 'ex-demo-svg ex-demo-large';
    const uid = `${exerciseId}_${compact ? 's' : 'l'}`;

    return `
      <svg class="${cls}" data-demo-id="${exerciseId}" viewBox="0 0 220 150" aria-hidden="true">
        <defs>
          <linearGradient id="bodyMain_${uid}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#D7DCE4" />
            <stop offset="100%" stop-color="#9CA3AF" />
          </linearGradient>
          <linearGradient id="bodyBack_${uid}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#C4CAD4" />
            <stop offset="100%" stop-color="#8B93A1" />
          </linearGradient>
          <linearGradient id="muscleRed_${uid}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#FF453A" />
            <stop offset="100%" stop-color="#D92D20" />
          </linearGradient>
          <radialGradient id="auraRed_${uid}" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="#FF3B30" stop-opacity="0.34" />
            <stop offset="100%" stop-color="#FF3B30" stop-opacity="0" />
          </radialGradient>
        </defs>
        <rect x="0" y="0" width="220" height="150" rx="14" fill="#FFFFFF" />
        <ellipse class="d-shadow" cx="110" cy="133" rx="46" ry="4" fill="#E8ECF2" />
        ${renderPropSvg(spec.prop)}
        <circle class="d-aura" cx="110" cy="80" r="22" fill="url(#auraRed_${uid})" />

        <!-- Far (left) limbs -->
        <polygon class="d-thigh-l" fill="url(#bodyBack_${uid})" />
        <polygon class="d-calf-l" fill="url(#bodyBack_${uid})" />
        <circle class="d-foot-l" r="4.5" fill="#4B5563" />
        <polygon class="d-uarm-l" fill="url(#bodyBack_${uid})" />
        <polygon class="d-farm-l" fill="url(#bodyBack_${uid})" />

        <!-- Sculpted Anatomical Torso + Athletic Shorts -->
        <polygon class="d-torso-shape" fill="url(#bodyMain_${uid})" stroke="#7B8494" stroke-width="1" stroke-linejoin="round" />
        <polygon class="d-shorts" fill="#374151" />
        <line class="d-neck" stroke="#B6BDC9" stroke-width="5.5" stroke-linecap="round" />
        <circle class="d-head" cx="110" cy="34" r="9.5" fill="url(#bodyMain_${uid})" stroke="#7B8494" stroke-width="1" />

        <!-- Near (right) limbs -->
        <polygon class="d-thigh-r" fill="url(#bodyMain_${uid})" stroke="#7B8494" stroke-width="0.8" stroke-linejoin="round" />
        <polygon class="d-calf-r" fill="url(#bodyMain_${uid})" stroke="#7B8494" stroke-width="0.8" stroke-linejoin="round" />
        <circle class="d-foot-r" r="4.8" fill="#1F2937" />

        <!-- Direct Red Active Muscle Overlays (openGym style) -->
        <line class="d-muscle-1" stroke="url(#muscleRed_${uid})" stroke-linecap="round" />
        <line class="d-muscle-2" stroke="url(#muscleRed_${uid})" stroke-linecap="round" visibility="hidden" />

        <!-- Near Arm on top -->
        <polygon class="d-uarm-r" fill="url(#bodyMain_${uid})" stroke="#7B8494" stroke-width="0.8" stroke-linejoin="round" />
        <polygon class="d-farm-r" fill="url(#bodyMain_${uid})" stroke="#7B8494" stroke-width="0.8" stroke-linejoin="round" />
        <line class="d-muscle-arm" stroke="url(#muscleRed_${uid})" stroke-linecap="round" visibility="hidden" />

        <!-- Towel prop -->
        ${spec.prop === 'towel' ? '<line class="d-towel" stroke="#007AFF" stroke-width="5" stroke-linecap="round" />' : ''}

        <!-- Metallic Hex Dumbbells -->
        <g class="d-db-l" visibility="hidden">
          <line x1="-9" y1="0" x2="9" y2="0" stroke="#64748B" stroke-width="3" stroke-linecap="round" />
          <rect x="-12" y="-5.5" width="5" height="11" rx="2" fill="#1E293B" />
          <rect x="7" y="-5.5" width="5" height="11" rx="2" fill="#1E293B" />
        </g>
        <g class="d-db-r" visibility="hidden">
          <line x1="-9" y1="0" x2="9" y2="0" stroke="#64748B" stroke-width="3" stroke-linecap="round" />
          <rect x="-12" y="-5.5" width="5" height="11" rx="2" fill="#1E293B" />
          <rect x="7" y="-5.5" width="5" height="11" rx="2" fill="#1E293B" />
        </g>
      </svg>
    `;
  }

  function applyPoseToSvg(svg, spec, p, intensity) {
    const setAttr = (sel, k, v) => {
      const el = svg.querySelector(sel);
      if (el) el.setAttribute(k, v);
    };

    const shMid = [(p.shL[0] + p.shR[0]) / 2, (p.shL[1] + p.shR[1]) / 2];
    const hipMid = [(p.hipL[0] + p.hipR[0]) / 2, (p.hipL[1] + p.hipR[1]) / 2];

    setAttr('.d-head', 'cx', p.head[0].toFixed(1));
    setAttr('.d-head', 'cy', p.head[1].toFixed(1));
    setAttr('.d-neck', 'x1', p.head[0].toFixed(1));
    setAttr('.d-neck', 'y1', p.head[1].toFixed(1));
    setAttr('.d-neck', 'x2', shMid[0].toFixed(1));
    setAttr('.d-neck', 'y2', shMid[1].toFixed(1));

    // Sculpted torso & athletic shorts
    if (spec.view === 'front') {
      setAttr('.d-torso-shape', 'points', `${p.shL[0].toFixed(1)},${(p.shL[1] - 3).toFixed(1)} ${p.shR[0].toFixed(1)},${(p.shR[1] - 3).toFixed(1)} ${p.hipR[0].toFixed(1)},${p.hipR[1].toFixed(1)} ${p.hipL[0].toFixed(1)},${p.hipL[1].toFixed(1)}`);
      const shMidL = [p.hipL[0], p.hipL[1] - 5];
      const shMidR = [p.hipR[0], p.hipR[1] - 5];
      const midThL = [(p.hipL[0] + p.knL[0]) / 2, (p.hipL[1] + p.knL[1]) / 2];
      const midThR = [(p.hipR[0] + p.knR[0]) / 2, (p.hipR[1] + p.knR[1]) / 2];
      setAttr('.d-shorts', 'points', `${shMidL[0].toFixed(1)},${shMidL[1].toFixed(1)} ${shMidR[0].toFixed(1)},${shMidR[1].toFixed(1)} ${midThR[0].toFixed(1)},${midThR[1].toFixed(1)} ${midThL[0].toFixed(1)},${midThL[1].toFixed(1)}`);
    } else {
      setAttr('.d-torso-shape', 'points', limbPoly(shMid, hipMid, 8.8, 7.2));
      const hipTop = [hipMid[0] + (shMid[0] - hipMid[0]) * 0.22, hipMid[1] + (shMid[1] - hipMid[1]) * 0.22];
      const hipLow = [hipMid[0] + (p.knR[0] - hipMid[0]) * 0.32, hipMid[1] + (p.knR[1] - hipMid[1]) * 0.32];
      setAttr('.d-shorts', 'points', limbPoly(hipTop, hipLow, 7.6, 7.2));
    }

    // Tapered anatomical limbs
    setAttr('.d-thigh-l', 'points', limbPoly(p.hipL, p.knL, 6.4, 4.6));
    setAttr('.d-calf-l', 'points', limbPoly(p.knL, p.anL, 4.5, 3.0));
    setAttr('.d-foot-l', 'cx', p.anL[0].toFixed(1));
    setAttr('.d-foot-l', 'cy', p.anL[1].toFixed(1));

    setAttr('.d-thigh-r', 'points', limbPoly(p.hipR, p.knR, 6.8, 4.8));
    setAttr('.d-calf-r', 'points', limbPoly(p.knR, p.anR, 4.8, 3.2));
    setAttr('.d-foot-r', 'cx', p.anR[0].toFixed(1));
    setAttr('.d-foot-r', 'cy', p.anR[1].toFixed(1));

    setAttr('.d-uarm-l', 'points', limbPoly(p.shL, p.elL, 4.6, 3.6));
    setAttr('.d-farm-l', 'points', limbPoly(p.elL, p.wrL, 3.5, 2.7));
    setAttr('.d-uarm-r', 'points', limbPoly(p.shR, p.elR, 4.9, 3.8));
    setAttr('.d-farm-r', 'points', limbPoly(p.elR, p.wrR, 3.7, 2.8));

    // Ground shadow tracks body center X
    setAttr('.d-shadow', 'cx', hipMid[0].toFixed(1));

    // Direct red muscle highlights (openGym style)
    const lines = getMuscleHighlightLines(p, spec.focus);
    const isArmFocus = spec.focus === 'biceps' || spec.focus === 'triceps' || spec.focus === 'shoulders';
    const op = (0.58 + intensity * 0.40).toFixed(2);
    const m1 = svg.querySelector('.d-muscle-1');
    const m2 = svg.querySelector('.d-muscle-2');
    const ma = svg.querySelector('.d-muscle-arm');

    if (lines[0]) {
      const target = isArmFocus ? ma : m1;
      const other = isArmFocus ? m1 : ma;
      if (other) other.setAttribute('visibility', 'hidden');
      if (target) {
        target.setAttribute('visibility', 'visible');
        target.setAttribute('x1', lines[0].a[0].toFixed(1));
        target.setAttribute('y1', lines[0].a[1].toFixed(1));
        target.setAttribute('x2', lines[0].b[0].toFixed(1));
        target.setAttribute('y2', lines[0].b[1].toFixed(1));
        target.setAttribute('stroke-width', String(lines[0].w));
        target.setAttribute('opacity', op);
      }
      const cx = (lines[0].a[0] + lines[0].b[0]) / 2;
      const cy = (lines[0].a[1] + lines[0].b[1]) / 2;
      setAttr('.d-aura', 'cx', cx.toFixed(1));
      setAttr('.d-aura', 'cy', cy.toFixed(1));
      setAttr('.d-aura', 'r', (16 + intensity * 10).toFixed(1));
      setAttr('.d-aura', 'opacity', (0.35 + intensity * 0.5).toFixed(2));
    }
    if (m2) {
      if (lines[1]) {
        m2.setAttribute('visibility', 'visible');
        m2.setAttribute('x1', lines[1].a[0].toFixed(1));
        m2.setAttribute('y1', lines[1].a[1].toFixed(1));
        m2.setAttribute('x2', lines[1].b[0].toFixed(1));
        m2.setAttribute('y2', lines[1].b[1].toFixed(1));
        m2.setAttribute('stroke-width', String(lines[1].w));
        m2.setAttribute('opacity', (0.45 + intensity * 0.38).toFixed(2));
      } else {
        m2.setAttribute('visibility', 'hidden');
      }
    }

    const towelEl = svg.querySelector('.d-towel');
    if (towelEl) {
      towelEl.setAttribute('x1', p.wrL[0].toFixed(1));
      towelEl.setAttribute('y1', p.wrL[1].toFixed(1));
      towelEl.setAttribute('x2', p.wrR[0].toFixed(1));
      towelEl.setAttribute('y2', p.wrR[1].toFixed(1));
    }

    const dbL = svg.querySelector('.d-db-l');
    const dbR = svg.querySelector('.d-db-r');
    if (dbL && dbR) {
      if (spec.dumbbell === 'both') {
        dbL.setAttribute('visibility', 'visible');
        dbR.setAttribute('visibility', 'visible');
        dbL.setAttribute('transform', `translate(${p.wrL[0].toFixed(1)},${p.wrL[1].toFixed(1)})`);
        dbR.setAttribute('transform', `translate(${p.wrR[0].toFixed(1)},${p.wrR[1].toFixed(1)})`);
      } else if (spec.dumbbell === 'front' || spec.dumbbell === 'chest' || spec.dumbbell === 'overhead') {
        dbL.setAttribute('visibility', 'hidden');
        dbR.setAttribute('visibility', 'visible');
        dbR.setAttribute('transform', `translate(${p.wrR[0].toFixed(1)},${p.wrR[1].toFixed(1)})`);
      } else if (spec.dumbbell === 'hip') {
        dbL.setAttribute('visibility', 'hidden');
        dbR.setAttribute('visibility', 'visible');
        dbR.setAttribute('transform', `translate(${p.hipR[0].toFixed(1)},${(p.hipR[1] - 4).toFixed(1)})`);
      } else {
        dbL.setAttribute('visibility', 'hidden');
        dbR.setAttribute('visibility', 'hidden');
      }
    }
  }

  const PORTRAIT_PHOTO_EXERCISES = new Set([
    'bw_diamond_pushup',
    'db_bulgarian_squat'
  ]);

  function hasRealPhotos(exerciseId) {
    return PHOTO_EXERCISES.has(exerciseId);
  }

  function getPhotoPaths(exerciseId) {
    if (!PHOTO_EXERCISES.has(exerciseId)) return null;
    return [
      `./assets/exercises/${exerciseId}_0.jpg`,
      `./assets/exercises/${exerciseId}_1.jpg`
    ];
  }

  function renderPhotoDemo(exerciseId) {
    const paths = getPhotoPaths(exerciseId);
    if (!paths) return buildAnatomicalSvgMarkup(exerciseId, false);
    const portraitCls = PORTRAIT_PHOTO_EXERCISES.has(exerciseId) ? ' is-portrait' : '';
    return `
      <div class="ex-photo-player${portraitCls}" data-photo-demo="${exerciseId}">
        <img class="ex-photo-frame ex-photo-f0" src="${paths[0]}" alt="起始动作" loading="eager" style="opacity:1;" />
        <img class="ex-photo-frame ex-photo-f1" src="${paths[1]}" alt="发力顶峰动作" loading="eager" style="opacity:0;" />
        <span class="ex-photo-phase">① 起始姿势</span>
      </div>
    `;
  }

  // Single lightweight rAF loop animating both anatomical SVGs and dual-frame real coach photos
  let rafId = null;
  let lastTs = null;
  const clockByEl = new WeakMap();

  function tick(ts) {
    if (typeof document === 'undefined') {
      rafId = null;
      return;
    }
    const svgs = document.querySelectorAll('svg.ex-demo-svg[data-demo-id]');
    const photos = document.querySelectorAll('.ex-photo-player[data-photo-demo]');
    if ((!svgs || svgs.length === 0) && (!photos || photos.length === 0)) {
      rafId = null;
      lastTs = null;
      return;
    }
    const dt = lastTs == null ? 16 : Math.min(64, ts - lastTs);
    lastTs = ts;

    svgs.forEach((svg) => {
      const id = svg.getAttribute('data-demo-id');
      const spec = DEMO_SPECS[id];
      if (!spec) return;
      const paused = svg.getAttribute('data-paused') === '1';
      const speed = Number(svg.getAttribute('data-speed')) || 1;
      let elapsed = clockByEl.get(svg);
      if (elapsed == null) elapsed = 0;
      else if (!paused) elapsed += dt * speed;
      clockByEl.set(svg, elapsed);
      const { pose: sampled, intensity } = samplePose(spec, elapsed);
      applyPoseToSvg(svg, spec, sampled, intensity);
    });

    photos.forEach((box) => {
      const paused = box.getAttribute('data-paused') === '1';
      const speed = Number(box.getAttribute('data-speed')) || 1;
      let elapsed = clockByEl.get(box);
      if (elapsed == null) elapsed = 0;
      else if (!paused) elapsed += dt * speed;
      clockByEl.set(box, elapsed);

      // Smooth 2.0s cycle alternating frame 0 (start) and frame 1 (peak contraction)
      const cycle = 2000;
      const phase = ((elapsed % cycle) + cycle) % cycle / cycle;
      const showSecond = phase >= 0.5;
      const f0 = box.querySelector('.ex-photo-f0');
      const f1 = box.querySelector('.ex-photo-f1');
      const badge = box.querySelector('.ex-photo-phase');
      if (f0) f0.style.opacity = showSecond ? '0' : '1';
      if (f1) f1.style.opacity = showSecond ? '1' : '0';
      if (badge) badge.textContent = showSecond ? '② 顶峰发力' : '① 起始姿势';
    });

    rafId = requestAnimationFrame(tick);
  }

  function startAnimationLoop() {
    if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
    const svgs = document.querySelectorAll('svg.ex-demo-svg[data-demo-id]');
    svgs.forEach((svg) => {
      const spec = DEMO_SPECS[svg.getAttribute('data-demo-id')];
      if (!spec) return;
      const elapsed = clockByEl.get(svg) || 0;
      const { pose: sampled, intensity } = samplePose(spec, elapsed);
      applyPoseToSvg(svg, spec, sampled, intensity);
    });
    const photos = document.querySelectorAll('.ex-photo-player[data-photo-demo]');
    if (!rafId && (svgs.length > 0 || photos.length > 0)) {
      lastTs = null;
      rafId = requestAnimationFrame(tick);
    }
  }

  function getSpec(exerciseId) {
    return DEMO_SPECS[exerciseId] || null;
  }

  function renderThumbnail(exerciseId) {
    if (PHOTO_EXERCISES.has(exerciseId)) {
      return `<img class="ex-demo-thumb-img" src="./assets/exercises/${exerciseId}_0.jpg" alt="" loading="lazy" />`;
    }
    return buildAnatomicalSvgMarkup(exerciseId, true);
  }

  function renderLargeDemo(exerciseId) {
    return buildAnatomicalSvgMarkup(exerciseId, false);
  }

  return {
    DEMO_SPECS,
    PHOTO_EXERCISES,
    getSpec,
    hasRealPhotos,
    getPhotoPaths,
    samplePose,
    renderThumbnail,
    renderLargeDemo,
    renderPhotoDemo,
    startAnimationLoop
  };
}));
