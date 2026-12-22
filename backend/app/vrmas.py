"""VRMA 动作库：把 .vrma 动画文件绑定到动作名，供前端程序化动作加载。

- 用户上传 .vrma 文件 → 存储在 data/vrmas/ 目录
- 绑定关系存在 data/vrmas.json：{ action: "wave", file: "wave.vrma", name: "挥手" }
- 前端启动时 GET /api/vrmas 拿到所有绑定，收到 playAction(name) 时如果有绑定就播 VRMA
- VRMA 本质是 glTF + VRMC_vrm_animation extension，前端用 GLTFLoader 加载后做 humanoid 重定向
"""
from __future__ import annotations

import json
import logging
import os
import threading
from dataclasses import asdict, dataclass
from typing import Iterable

from .config import settings

logger = logging.getLogger("vrmas")

DATA_DIR = os.path.join(settings.base_dir, "data")
VRMA_DIR = os.path.join(DATA_DIR, "vrmas")
VRMAS_PATH = os.path.join(DATA_DIR, "vrmas.json")
_lock = threading.Lock()

ALLOWED_EXT = {".vrma", ".glb", ".gltf"}
MAX_FILE_BYTES = 30 * 1024 * 1024  # 30MB，VRMA 一般不大


# 预置动作库：按语义分类展示（共 115 个 .vrma）
# 字段：action(动作名) / name(中文名) / icon(图标 key) / category(分类) / desc(描述) / file(已有文件名) / loop(是否循环)
PRESET: list[dict] = [
    # ========== 一、静态姿态与展示（12 个） ==========
    {"action": "agentvrm_idle_loop", "name": "待机呼吸循环", "icon": "spark", "category": "静态姿态与展示", "file": "agentvrm-idle-loop.vrma", "loop": True,
     "desc": "待机呼吸循环"},
    {"action": "idle_gangly_teen_wait", "name": "瘦高少年等待", "icon": "spark", "category": "静态姿态与展示", "file": "idle-gangly-teen-wait.vrma", "loop": True,
     "desc": "瘦高少年等待（重心左右换脚）"},
    {"action": "idle_graceful_lady_wait", "name": "优雅女士等待", "icon": "spark", "category": "静态姿态与展示", "file": "idle-graceful-lady-wait.vrma", "loop": True,
     "desc": "优雅女士站姿等待"},
    {"action": "idle_standing_still", "name": "自然站立", "icon": "spark", "category": "静态姿态与展示", "file": "idle-standing-still.vrma", "loop": True,
     "desc": "自然站立不动"},
    {"action": "idle_standing_still_2", "name": "站立不动", "icon": "spark", "category": "静态姿态与展示", "file": "idle-standing-still-2.vrma", "loop": True,
     "desc": "站立不动（第二版）"},
    {"action": "interact_appearing", "name": "登场亮相", "icon": "spark", "category": "静态姿态与展示", "file": "interact-appearing.vrma", "loop": False,
     "desc": "登场/进场亮相"},
    {"action": "interact_waiting", "name": "站立等待", "icon": "clock", "category": "静态姿态与展示", "file": "interact-waiting.vrma", "loop": True,
     "desc": "站立等待待机，首尾差 0°，最推荐无缝循环"},
    {"action": "lumi_idle", "name": "Lumi 待机", "icon": "spark", "category": "静态姿态与展示", "file": "lumi-idle.vrma", "loop": True,
     "desc": "自然待机（52 通道高密度）"},
    {"action": "official_model_pose", "name": "模特站姿", "icon": "spark", "category": "静态姿态与展示", "file": "official-model-pose.vrma", "loop": False,
     "desc": "Model pose 模特站姿摆拍"},
    {"action": "official_show_full_body", "name": "全身展示", "icon": "spark", "category": "静态姿态与展示", "file": "official-show-full-body.vrma", "loop": False,
     "desc": "Show full body 全身展示（含抬手/转身/摆姿）"},
    {"action": "quaternius_idle", "name": "标准待机", "icon": "spark", "category": "静态姿态与展示", "file": "quaternius-idle.vrma", "loop": True,
     "desc": "标准待机循环"},
    {"action": "sunwood_idle_breathe", "name": "呼吸待机", "icon": "spark", "category": "静态姿态与展示", "file": "sunwood-idle-breathe.vrma", "loop": True,
     "desc": "待机呼吸"},

    # ========== 二、社交手势与礼仪（25 个） ==========
    {"action": "emotion_goodbye", "name": "挥手告别", "icon": "hand", "category": "社交手势与礼仪", "file": "emotion-goodbye.vrma", "loop": False,
     "desc": "挥手告别"},
    {"action": "interact_liked", "name": "点赞手势", "icon": "cheer", "category": "社交手势与礼仪", "file": "interact-liked.vrma", "loop": False,
     "desc": "点赞手势（可循环，适合比心/点赞触发）"},
    {"action": "lumi_wave", "name": "Lumi 挥手", "icon": "hand", "category": "社交手势与礼仪", "file": "lumi-wave.vrma", "loop": False,
     "desc": "挥手"},
    {"action": "official_greeting", "name": "打招呼", "icon": "hand", "category": "社交手势与礼仪", "file": "official-greeting.vrma", "loop": False,
     "desc": "Greeting 打招呼挥手"},
    {"action": "official_peace_sign", "name": "比耶", "icon": "hand", "category": "社交手势与礼仪", "file": "official-peace-sign.vrma", "loop": False,
     "desc": "Peace sign 比耶/剪刀手"},
    {"action": "official_shoot", "name": "比枪射击", "icon": "hand", "category": "社交手势与礼仪", "file": "official-shoot.vrma", "loop": False,
     "desc": "Shoot 双手比枪射击后吹枪口"},
    {"action": "react_handshake", "name": "握手（长版）", "icon": "hand", "category": "社交手势与礼仪", "file": "react-handshake.vrma", "loop": False,
     "desc": "握手（长版）"},
    {"action": "react_high_five", "name": "击掌", "icon": "hand", "category": "社交手势与礼仪", "file": "react-high-five.vrma", "loop": False,
     "desc": "抬手击掌"},
    {"action": "react_nod_yes", "name": "点头", "icon": "nod", "category": "社交手势与礼仪", "file": "react-nod-yes.vrma", "loop": True,
     "desc": "点头赞同（可循环）"},
    {"action": "react_shake_hands", "name": "伸手握手", "icon": "hand", "category": "社交手势与礼仪", "file": "react-shake-hands.vrma", "loop": False,
     "desc": "伸手握手"},
    {"action": "react_shake_no", "name": "摇头", "icon": "shake", "category": "社交手势与礼仪", "file": "react-shake-no.vrma", "loop": True,
     "desc": "摇头否定（可循环）"},
    {"action": "react_shrug", "name": "耸肩", "icon": "hand", "category": "社交手势与礼仪", "file": "react-shrug.vrma", "loop": False,
     "desc": "耸肩摊手"},
    {"action": "react_shrug_2", "name": "耸肩（大幅）", "icon": "hand", "category": "社交手势与礼仪", "file": "react-shrug-2.vrma", "loop": False,
     "desc": "耸肩摊手（大幅版）"},
    {"action": "react_shrug_3", "name": "耸肩（短版）", "icon": "hand", "category": "社交手势与礼仪", "file": "react-shrug-3.vrma", "loop": False,
     "desc": "耸肩摊手（短版）"},
    {"action": "thank_bow", "name": "鞠躬", "icon": "bow", "category": "社交手势与礼仪", "file": "thank-bow.vrma", "loop": True,
     "desc": "鞠躬致谢（可循环）"},
    {"action": "thank_bow_2", "name": "鞠躬（第二版）", "icon": "bow", "category": "社交手势与礼仪", "file": "thank-bow-2.vrma", "loop": False,
     "desc": "鞠躬致谢（第二版）"},
    {"action": "thank_curtsey", "name": "屈膝礼", "icon": "bow", "category": "社交手势与礼仪", "file": "thank-curtsey.vrma", "loop": False,
     "desc": "屈膝礼/提裙礼"},
    {"action": "thank_curtsey_2", "name": "屈膝礼（二）", "icon": "bow", "category": "社交手势与礼仪", "file": "thank-curtsey-2.vrma", "loop": False,
     "desc": "屈膝礼（第二版）"},
    {"action": "thank_curtsey_3", "name": "屈膝礼（三）", "icon": "bow", "category": "社交手势与礼仪", "file": "thank-curtsey-3.vrma", "loop": False,
     "desc": "屈膝礼（第三版）"},
    {"action": "welcome_peekaboo", "name": "躲猫猫", "icon": "hand", "category": "社交手势与礼仪", "file": "welcome-peekaboo.vrma", "loop": False,
     "desc": "躲猫猫：捂脸再探头"},
    {"action": "welcome_peekaboo_2", "name": "躲猫猫（二）", "icon": "hand", "category": "社交手势与礼仪", "file": "welcome-peekaboo-2.vrma", "loop": False,
     "desc": "躲猫猫（第二版）"},
    {"action": "welcome_peekaboo_3", "name": "躲猫猫（三）", "icon": "hand", "category": "社交手势与礼仪", "file": "welcome-peekaboo-3.vrma", "loop": False,
     "desc": "躲猫猫（第三版）"},
    {"action": "welcome_wave_hello", "name": "打招呼", "icon": "hand", "category": "社交手势与礼仪", "file": "welcome-wave-hello.vrma", "loop": False,
     "desc": "抬手打招呼 Hello，轻快挥手"},
    {"action": "welcome_wave_loop", "name": "挥手循环", "icon": "hand", "category": "社交手势与礼仪", "file": "welcome-wave-loop.vrma", "loop": True,
     "desc": "挥手问候循环版"},
    {"action": "welcome_wave_short", "name": "短促挥手", "icon": "hand", "category": "社交手势与礼仪", "file": "welcome-wave-short.vrma", "loop": False,
     "desc": "短促挥手"},

    # ========== 三、情绪与表情（27 个） ==========
    {"action": "emo_crying", "name": "哭泣", "icon": "sad", "category": "情绪与表情", "file": "emo-crying.vrma", "loop": False,
     "desc": "哭泣"},
    {"action": "emo_happy", "name": "开心", "icon": "heart", "category": "情绪与表情", "file": "emo-happy.vrma", "loop": False,
     "desc": "开心"},
    {"action": "emo_happy_long", "name": "长时间开心", "icon": "heart", "category": "情绪与表情", "file": "emo-happy-long.vrma", "loop": False,
     "desc": "长时间开心"},
    {"action": "emo_laugh_1", "name": "大笑（一）", "icon": "cheer", "category": "情绪与表情", "file": "emo-laugh-1.vrma", "loop": False,
     "desc": "长段大笑（一）"},
    {"action": "emo_laugh_2", "name": "大笑（二）", "icon": "cheer", "category": "情绪与表情", "file": "emo-laugh-2.vrma", "loop": False,
     "desc": "长段大笑（二）"},
    {"action": "emo_laugh_3", "name": "大笑（三）", "icon": "cheer", "category": "情绪与表情", "file": "emo-laugh-3.vrma", "loop": False,
     "desc": "长段大笑（三）"},
    {"action": "emo_laughing", "name": "笑", "icon": "cheer", "category": "情绪与表情", "file": "emo-laughing.vrma", "loop": False,
     "desc": "笑"},
    {"action": "emo_laughing_2", "name": "笑（二）", "icon": "cheer", "category": "情绪与表情", "file": "emo-laughing-2.vrma", "loop": False,
     "desc": "笑（第二版）"},
    {"action": "emo_sad", "name": "难过", "icon": "sad", "category": "情绪与表情", "file": "emo-sad.vrma", "loop": False,
     "desc": "难过"},
    {"action": "emo_scared", "name": "害怕", "icon": "eye", "category": "情绪与表情", "file": "emo-scared.vrma", "loop": False,
     "desc": "害怕/惊吓"},
    {"action": "emo_very_happy", "name": "非常开心", "icon": "heart", "category": "情绪与表情", "file": "emo-very-happy.vrma", "loop": False,
     "desc": "非常开心"},
    {"action": "emotion_angry", "name": "生气", "icon": "angry", "category": "情绪与表情", "file": "emotion-angry.vrma", "loop": False,
     "desc": "生气挥拳"},
    {"action": "emotion_blush", "name": "害羞", "icon": "heart", "category": "情绪与表情", "file": "emotion-blush.vrma", "loop": False,
     "desc": "脸红害羞"},
    {"action": "emotion_look_around", "name": "左右张望", "icon": "eye", "category": "情绪与表情", "file": "emotion-look-around.vrma", "loop": False,
     "desc": "左右张望"},
    {"action": "emotion_relax", "name": "放松", "icon": "spark", "category": "情绪与表情", "file": "emotion-relax.vrma", "loop": False,
     "desc": "放松姿势（一次性，别当待机）"},
    {"action": "emotion_sad", "name": "悲伤", "icon": "sad", "category": "情绪与表情", "file": "emotion-sad.vrma", "loop": False,
     "desc": "悲伤"},
    {"action": "emotion_sleepy", "name": "困倦", "icon": "sleep", "category": "情绪与表情", "file": "emotion-sleepy.vrma", "loop": False,
     "desc": "困倦打哈欠"},
    {"action": "emotion_surprised", "name": "惊讶", "icon": "eye", "category": "情绪与表情", "file": "emotion-surprised.vrma", "loop": False,
     "desc": "惊讶"},
    {"action": "emotion_thinking", "name": "思考", "icon": "mic", "category": "情绪与表情", "file": "emotion-thinking.vrma", "loop": False,
     "desc": "思考/托腮"},
    {"action": "lumi_anger", "name": "Lumi 生气", "icon": "angry", "category": "情绪与表情", "file": "lumi-anger.vrma", "loop": False,
     "desc": "生气"},
    {"action": "lumi_cute", "name": "Lumi 卖萌", "icon": "heart", "category": "情绪与表情", "file": "lumi-cute.vrma", "loop": False,
     "desc": "卖萌"},
    {"action": "lumi_guilty", "name": "Lumi 心虚", "icon": "sad", "category": "情绪与表情", "file": "lumi-guilty.vrma", "loop": False,
     "desc": "心虚/愧疚"},
    {"action": "lumi_happy", "name": "Lumi 开心", "icon": "heart", "category": "情绪与表情", "file": "lumi-happy.vrma", "loop": False,
     "desc": "开心"},
    {"action": "lumi_laugh", "name": "Lumi 笑", "icon": "cheer", "category": "情绪与表情", "file": "lumi-laugh.vrma", "loop": False,
     "desc": "笑"},
    {"action": "lumi_sad", "name": "Lumi 难过", "icon": "sad", "category": "情绪与表情", "file": "lumi-sad.vrma", "loop": False,
     "desc": "难过"},
    {"action": "lumi_surprise", "name": "Lumi 惊讶", "icon": "eye", "category": "情绪与表情", "file": "lumi-surprise.vrma", "loop": False,
     "desc": "惊讶"},
    {"action": "sunwood_idle_suspicion", "name": "怀疑审视", "icon": "eye", "category": "情绪与表情", "file": "sunwood-idle-suspicion.vrma", "loop": True,
     "desc": "待机怀疑/眯眼打量"},

    # ========== 四、言语与沟通（11 个） ==========
    {"action": "lumi_listen", "name": "倾听", "icon": "ear", "category": "言语与沟通", "file": "lumi-listen.vrma", "loop": True,
     "desc": "倾听状态"},
    {"action": "sunwood_accuse", "name": "指责", "icon": "angry", "category": "言语与沟通", "file": "sunwood-accuse.vrma", "loop": False,
     "desc": "指着对方指责"},
    {"action": "sunwood_deny", "name": "否认", "icon": "shake", "category": "言语与沟通", "file": "sunwood-deny.vrma", "loop": False,
     "desc": "摆手否认"},
    {"action": "sunwood_idle_listen", "name": "待机倾听", "icon": "ear", "category": "言语与沟通", "file": "sunwood-idle-listen.vrma", "loop": True,
     "desc": "待机倾听"},
    {"action": "sunwood_observe", "name": "观察", "icon": "eye", "category": "言语与沟通", "file": "sunwood-observe.vrma", "loop": False,
     "desc": "观察/上下打量"},
    {"action": "sunwood_talk_calm", "name": "平静说话", "icon": "mic", "category": "言语与沟通", "file": "sunwood-talk-calm.vrma", "loop": False,
     "desc": "平静说话"},
    {"action": "sunwood_talk_press", "name": "追问", "icon": "mic", "category": "言语与沟通", "file": "sunwood-talk-press.vrma", "loop": False,
     "desc": "逼近追问"},
    {"action": "sunwood_talk_whisper", "name": "低语", "icon": "mic", "category": "言语与沟通", "file": "sunwood-talk-whisper.vrma", "loop": False,
     "desc": "低声说话/凑近耳语"},
    {"action": "talk_idle_loop", "name": "站立说话", "icon": "mic", "category": "言语与沟通", "file": "talk-idle-loop.vrma", "loop": True,
     "desc": "站立说话手势循环"},
    {"action": "talk_idle_phone", "name": "打电话", "icon": "mic", "category": "言语与沟通", "file": "talk-idle-phone.vrma", "loop": False,
     "desc": "站着打电话式说话手势"},
    {"action": "talk_sitting_loop", "name": "坐姿说话", "icon": "mic", "category": "言语与沟通", "file": "talk-sitting-loop.vrma", "loop": True,
     "desc": "坐姿说话手势循环"},

    # ========== 五、庆祝与兴奋反应（4 个） ==========
    {"action": "emotion_clapping", "name": "鼓掌", "icon": "cheer", "category": "庆祝与兴奋反应", "file": "emotion-clapping.vrma", "loop": False,
     "desc": "鼓掌"},
    {"action": "emotion_jump", "name": "跳跃", "icon": "dance", "category": "庆祝与兴奋反应", "file": "emotion-jump.vrma", "loop": False,
     "desc": "原地跳"},
    {"action": "sunwood_victory", "name": "胜利庆祝", "icon": "cheer", "category": "庆祝与兴奋反应", "file": "sunwood-victory.vrma", "loop": False,
     "desc": "胜利庆祝"},
    {"action": "welcome_cheering", "name": "欢呼", "icon": "cheer", "category": "庆祝与兴奋反应", "file": "welcome-cheering.vrma", "loop": True,
     "desc": "双手举起欢呼喝彩（短循环）"},

    # ========== 六、舞蹈（18 个） ==========
    {"action": "cmu_basketball_dance_mix", "name": "篮球舞混合", "icon": "dance", "category": "舞蹈", "file": "cmu-basketball-dance-mix.vrma", "loop": False,
     "desc": "擦窗+运球上篮传球+投球+复古舞混合"},
    {"action": "cmu_breakdance_fancy_footwork", "name": "街舞花式脚步", "icon": "dance", "category": "舞蹈", "file": "cmu-breakdance-fancy-footwork.vrma", "loop": False,
     "desc": "街舞花式脚步 FancyFootWork"},
    {"action": "cmu_breakdance_flip_sequence", "name": "霹雳舞翻腾连段", "icon": "dance", "category": "舞蹈", "file": "cmu-breakdance-flip-sequence.vrma", "loop": False,
     "desc": "带翻腾的霹雳舞连段"},
    {"action": "cmu_breakdance_handstand_kicks", "name": "倒立踢腿", "icon": "dance", "category": "舞蹈", "file": "cmu-breakdance-handstand-kicks.vrma", "loop": False,
     "desc": "倒立踢腿 HandStandKicks"},
    {"action": "cmu_breakdance_helicopter", "name": "直升机扫腿", "icon": "dance", "category": "舞蹈", "file": "cmu-breakdance-helicopter.vrma", "loop": False,
     "desc": "直升机式扫腿旋转 Helicopter"},
    {"action": "cmu_breakdance_long_sequence", "name": "霹雳舞长连段", "icon": "dance", "category": "舞蹈", "file": "cmu-breakdance-long-sequence.vrma", "loop": False,
     "desc": "霹雳舞长连段 LongSequenceGood"},
    {"action": "cmu_breakdance_short", "name": "短段霹雳舞", "icon": "dance", "category": "舞蹈", "file": "cmu-breakdance-short.vrma", "loop": False,
     "desc": "短段霹雳舞"},
    {"action": "cmu_breakdance_upright_sequence", "name": "街舞站立舞步", "icon": "dance", "category": "舞蹈", "file": "cmu-breakdance-upright-sequence.vrma", "loop": False,
     "desc": "街舞站立舞步（另一段）"},
    {"action": "cmu_breakdance_upright_sequence_loop", "name": "街舞站立循环", "icon": "dance", "category": "舞蹈", "file": "cmu-breakdance-upright-sequence-loop.vrma", "loop": True,
     "desc": "街舞站立舞步 UpRightSequence（可循环）"},
    {"action": "cmu_dance_mime_party_mix", "name": "哑剧混编舞段", "icon": "dance", "category": "舞蹈", "file": "cmu-dance-mime-party-mix.vrma", "loop": False,
     "desc": "哑剧混编舞段（非循环标记版）"},
    {"action": "cmu_dance_mime_party_mix_loop", "name": "复古舞大杂烩", "icon": "dance", "category": "舞蹈", "file": "cmu-dance-mime-party-mix-loop.vrma", "loop": True,
     "desc": "复古舞大杂烩：擦窗刷漆手势+埃及步/The Dive/扭扭舞/卷心菜舞+拳击（191s，可循环，全场最长）"},
    {"action": "cmu_dance_unlabeled", "name": "未标注舞段", "icon": "dance", "category": "舞蹈", "file": "cmu-dance-unlabeled.vrma", "loop": False,
     "desc": "原始标注 Unknown 的舞段"},
    {"action": "cmu_salsa_1", "name": "萨尔萨（一）", "icon": "dance", "category": "舞蹈", "file": "cmu-salsa-1.vrma", "loop": False,
     "desc": "萨尔萨双人舞"},
    {"action": "cmu_salsa_2", "name": "萨尔萨（二）", "icon": "dance", "category": "舞蹈", "file": "cmu-salsa-2.vrma", "loop": False,
     "desc": "萨尔萨舞（二）"},
    {"action": "cmu_salsa_3", "name": "萨尔萨（三）", "icon": "dance", "category": "舞蹈", "file": "cmu-salsa-3.vrma", "loop": False,
     "desc": "萨尔萨舞（三）"},
    {"action": "cmu_salsa_4", "name": "萨尔萨（四）", "icon": "dance", "category": "舞蹈", "file": "cmu-salsa-4.vrma", "loop": False,
     "desc": "萨尔萨舞（四）"},
    {"action": "official_spin", "name": "原地转圈", "icon": "dance", "category": "舞蹈", "file": "official-spin.vrma", "loop": False,
     "desc": "Spin 原地转圈"},
    {"action": "quaternius_dance", "name": "简单跳舞", "icon": "dance", "category": "舞蹈", "file": "quaternius-dance.vrma", "loop": True,
     "desc": "简单跳舞循环"},

    # ========== 七、杂技与身体技巧（6 个） ==========
    {"action": "cmu_acrobatics_backflip_handstand", "name": "后空翻倒立", "icon": "cube", "category": "杂技与身体技巧", "file": "cmu-acrobatics-backflip-handstand.vrma", "loop": False,
     "desc": "后空翻跳上平台、倒立、垂直俯卧撑"},
    {"action": "cmu_acrobatics_cartwheels_1", "name": "连续侧手翻", "icon": "cube", "category": "杂技与身体技巧", "file": "cmu-acrobatics-cartwheels-1.vrma", "loop": False,
     "desc": "连续侧手翻"},
    {"action": "cmu_acrobatics_cartwheels_2", "name": "连续侧手翻（二）", "icon": "cube", "category": "杂技与身体技巧", "file": "cmu-acrobatics-cartwheels-2.vrma", "loop": False,
     "desc": "连续侧手翻（另一段）"},
    {"action": "cmu_acrobatics_flips_handstand", "name": "倒立翻腾", "icon": "cube", "category": "杂技与身体技巧", "file": "cmu-acrobatics-flips-handstand.vrma", "loop": False,
     "desc": "倒立旋转+手倒立+翻腾"},
    {"action": "cmu_acrobatics_forehead_balance", "name": "额头平衡", "icon": "cube", "category": "杂技与身体技巧", "file": "cmu-acrobatics-forehead-balance.vrma", "loop": False,
     "desc": "额头平衡顶物"},
    {"action": "cmu_acrobatics_spin_one_hand_handstand", "name": "单手倒立", "icon": "cube", "category": "杂技与身体技巧", "file": "cmu-acrobatics-spin-one-hand-handstand.vrma", "loop": False,
     "desc": "旋转、翻腾、单手倒立站立"},

    # ========== 八、体育、武术与健身（9 个） ==========
    {"action": "cmu_basketball_dribble_shoot", "name": "篮球运球投篮", "icon": "cube", "category": "体育、武术与健身", "file": "cmu-basketball-dribble-shoot.vrma", "loop": False,
     "desc": "篮球运球、投篮、传球、双手运球"},
    {"action": "cmu_boxing_1", "name": "拳击（一）", "icon": "cube", "category": "体育、武术与健身", "file": "cmu-boxing-1.vrma", "loop": False,
     "desc": "拳击对练"},
    {"action": "cmu_boxing_2", "name": "拳击（二）", "icon": "cube", "category": "体育、武术与健身", "file": "cmu-boxing-2.vrma", "loop": False,
     "desc": "拳击（二）"},
    {"action": "cmu_boxing_3", "name": "拳击（三）", "icon": "cube", "category": "体育、武术与健身", "file": "cmu-boxing-3.vrma", "loop": False,
     "desc": "拳击（三）"},
    {"action": "cmu_karate_empi", "name": "空手道演武", "icon": "cube", "category": "体育、武术与健身", "file": "cmu-karate-empi.vrma", "loop": False,
     "desc": "空手道演武 Empi"},
    {"action": "cmu_stretching", "name": "全身拉伸", "icon": "cube", "category": "体育、武术与健身", "file": "cmu-stretching.vrma", "loop": False,
     "desc": "全身拉伸"},
    {"action": "cmu_tai_chi", "name": "太极全套", "icon": "cube", "category": "体育、武术与健身", "file": "cmu-tai-chi.vrma", "loop": False,
     "desc": "太极全套（最长 148s）"},
    {"action": "cmu_yoga_sun_salutation", "name": "瑜伽拜日式", "icon": "cube", "category": "体育、武术与健身", "file": "cmu-yoga-sun-salutation.vrma", "loop": False,
     "desc": "瑜伽拜日式"},
    {"action": "official_squat", "name": "深蹲", "icon": "cube", "category": "体育、武术与健身", "file": "official-squat.vrma", "loop": False,
     "desc": "Squat 深蹲（不是鞠躬）"},

    # ========== 九、日常动作与位移（3 个） ==========
    {"action": "cmu_climb_stepstool", "name": "爬踏脚凳", "icon": "cube", "category": "日常动作与位移", "file": "cmu-climb-stepstool.vrma", "loop": False,
     "desc": "爬上踏脚凳、跨步、坐下站起（带位移）"},
    {"action": "cmu_mime_wash_window_loop", "name": "哑剧擦窗", "icon": "cube", "category": "日常动作与位移", "file": "cmu-mime-wash-window-loop.vrma", "loop": True,
     "desc": "哑剧擦窗、画八字、打手势（可循环）"},
    {"action": "quaternius_walk", "name": "走路", "icon": "cube", "category": "日常动作与位移", "file": "quaternius-walk.vrma", "loop": True,
     "desc": "走路循环"},
]

# 分类展示顺序（按动作总表语义分类）
CATEGORY_ORDER = [
    "静态姿态与展示",
    "社交手势与礼仪",
    "情绪与表情",
    "言语与沟通",
    "庆祝与兴奋反应",
    "舞蹈",
    "杂技与身体技巧",
    "体育、武术与健身",
    "日常动作与位移",
    "自定义",
]
CATEGORY_DESC = {
    "静态姿态与展示": "身体基本静止的姿态：站立、等待、呼吸、全身展示、模特造型、登场定格",
    "社交手势与礼仪": "以手部和上肢为主的社交信号：招呼、挥手、点头摇头、鞠躬屈膝、握手击掌、耸肩、比耶、点赞、躲猫猫、告别",
    "情绪与表情": "情绪和心理状态的外显：喜怒哀乐、大笑哭泣、害羞惊讶、困倦思考、怀疑愧疚、卖萌张望",
    "言语与沟通": "说话与对话相关的口型和手势：站立说话、坐姿说话、打电话、倾听、观察、指责、否认、低语、追问",
    "庆祝与兴奋反应": "高强度正面反应：欢呼、鼓掌、跳跃、胜利庆祝",
    "舞蹈": "有节奏的全身舞动：霹雳舞、街舞、萨尔萨、复古舞段、转圈、哑剧混编舞段",
    "杂技与身体技巧": "高难度身体控制：翻腾、倒立、侧手翻、单手倒立、平衡顶物",
    "体育、武术与健身": "竞技与锻炼：太极、拳击、空手道、篮球、深蹲、瑜伽、拉伸",
    "日常动作与位移": "日常生活动作和移动：走路、爬踏脚凳、擦窗画八字",
    "自定义": "你自己上传的 VRMA 文件",
}


def list_categories(page: int = 1, page_size: int = 20, search: str = "", category: str = "") -> dict:
    """返回分类分组（用于管理端展示），支持分页和搜索。

    Args:
        page: 页码，从 1 开始
        page_size: 每页数量（按分类内动作数）
        search: 搜索关键词，模糊匹配动作名/中文名/描述
        category: 分类名称，只返回该分类的数据
    """
    vrmas = {v.action: v for v in list_vrmas()}
    groups: dict[str, list[dict]] = {}

    # 搜索关键词转小写
    search_lower = search.lower().strip() if search else ""
    category_filter = category.strip() if category else ""

    for p in PRESET:
        v = vrmas.get(p["action"])
        item = dict(p)
        # 用户编辑过的名称 / 分类 / 描述覆盖预置值
        if v:
            if v.name:
                item["name"] = v.name
            if v.category:
                item["category"] = v.category
            if v.desc:
                item["desc"] = v.desc
        item["bound"] = bool(v)
        item["file"] = v.file if v else p.get("file", "")
        item["loop"] = v.loop if v else p.get("loop", False)
        item["url"] = v.url() if v else (f"/vrma-assets/{p['file']}" if p.get("file") and os.path.isfile(os.path.join(VRMA_DIR, p["file"])) else "")

        # 分类过滤
        if category_filter and item["category"] != category_filter:
            continue

        # 搜索过滤
        if search_lower:
            match = (
                search_lower in item["action"].lower() or
                search_lower in item["name"].lower() or
                search_lower in item.get("desc", "").lower()
            )
            if not match:
                continue

        groups.setdefault(item["category"], []).append(item)

    # 自定义：vrmas.json 里绑定了但不在 preset 里的
    preset_actions = {p["action"] for p in PRESET}
    for v in list_vrmas():
        if v.action not in preset_actions:
            item = {
                "action": v.action, "name": v.name, "icon": "cube",
                "category": v.category or "自定义", "loop": v.loop,
                "desc": v.desc or f"自定义动作：{v.name}",
                "bound": True, "file": v.file, "url": v.url(),
            }
            # 分类过滤
            if category_filter and item["category"] != category_filter:
                continue
            # 搜索过滤
            if search_lower:
                match = (
                    search_lower in item["action"].lower() or
                    search_lower in item["name"].lower() or
                    search_lower in item.get("desc", "").lower()
                )
                if not match:
                    continue
            groups.setdefault(v.category or "自定义", []).append(item)

    # 按分类顺序组装，应用分页
    out = []
    total_items = 0
    for cat in CATEGORY_ORDER:
        if cat in groups:
            items = groups[cat]
            total_items += len(items)
            # 分页：只取当前页的数据
            start = (page - 1) * page_size
            end = start + page_size
            paged_items = items[start:end] if start < len(items) else []
            out.append({
                "name": cat,
                "desc": CATEGORY_DESC.get(cat, ""),
                "items": paged_items,
                "total": len(items),  # 该分类总数
            })
    # 可能有未在 CATEGORY_ORDER 里的分类
    for cat in groups:
        if cat not in CATEGORY_ORDER:
            items = groups[cat]
            total_items += len(items)
            start = (page - 1) * page_size
            end = start + page_size
            paged_items = items[start:end] if start < len(items) else []
            out.append({
                "name": cat,
                "desc": cat,
                "items": paged_items,
                "total": len(items),
            })

    return {
        "categories": out,
        "page": page,
        "page_size": page_size,
        "total": total_items,
        "total_pages": (total_items + page_size - 1) // page_size if page_size > 0 else 1,
    }


def list_presets() -> list[dict]:
    """返回扁平的预置列表（含绑定状态）。"""
    out = []
    result = list_categories(page=1, page_size=10000)  # 获取全部
    for g in result["categories"]:
        out.extend(g["items"])
    return out


@dataclass
class VRMAEntry:
    """一个动作和它绑定的 VRMA 文件。"""
    action: str        # 动作名：wave / heart / cheer / bow / dance / nod / shake / talk / idle
    file: str          # 相对文件名（相对于 vrmas 目录）
    name: str = ""     # 显示名
    loop: bool = False # 是否循环播放（如 idle）
    category: str = "" # 分类（留空表示沿用预置分类）
    desc: str = ""     # 描述（留空表示沿用预置描述）

    def url(self) -> str:
        return f"/vrma-assets/{self.file}"

    def to_dict(self) -> dict:
        d = asdict(self)
        d["url"] = self.url()
        return d


def _ensure_dir() -> None:
    os.makedirs(VRMA_DIR, exist_ok=True)


def _read_raw() -> list[dict]:
    _ensure_dir()
    if not os.path.exists(VRMAS_PATH):
        return []
    try:
        with open(VRMAS_PATH, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("vrmas.json 读取失败，回退空：%s", exc)
        return []


def _write_raw(items: list[dict]) -> None:
    _ensure_dir()
    with open(VRMAS_PATH, "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)


def auto_seed_bindings() -> None:
    """启动时自动把预置文件绑定到 vrmas.json（首次运行或文件变更时）。

    遍历 PRESET，找到有 file 且磁盘上存在的，就写进 vrmas.json。
    不覆盖用户已手动上传的同 action 绑定（用户上传后文件会在 vrmas.json 里）。
    """
    _ensure_dir()
    with _lock:
        items = _read_raw()
        existing_actions = {it.get("action") for it in items}
        changed = False
        for p in PRESET:
            filename = p.get("file")
            if not filename:
                continue  # 基础动作没有预置文件，跳过
            if p["action"] in existing_actions:
                continue  # 已绑定（用户上传过），不覆盖
            full = os.path.join(VRMA_DIR, filename)
            if os.path.isfile(full):
                items.append({
                    "action": p["action"],
                    "file": filename,
                    "name": p["name"],
                    "loop": p.get("loop", False),
                })
                changed = True
        if changed:
            _write_raw(items)
            logger.info("已自动绑定 %d 个预置 VRMA 文件", len(items) - len(existing_actions))


def list_vrmas() -> list[VRMAEntry]:
    with _lock:
        items = _read_raw()
    out: list[VRMAEntry] = []
    for item in items:
        try:
            out.append(VRMAEntry(**item))
        except TypeError:
            continue
    return out


def get_for_action(action: str) -> VRMAEntry | None:
    """查某动作有没有绑定 VRMA。"""
    for v in list_vrmas():
        if v.action == action:
            return v
    return None


def _safe_filename(name: str) -> str:
    """只保留安全字符，杜绝路径穿越。"""
    base = os.path.basename(name or "")
    base = "".join(c for c in base if c.isalnum() or c in "._-")
    return base.strip()


def upload(
    action: str,
    name: str,
    filename: str,
    data: bytes | None,
    loop: bool = False,
    category: str = "",
    desc: str = "",
) -> VRMAEntry:
    """新增 / 编辑一个动作。data 为空表示只改名称、分类、描述等元信息。"""
    if not action:
        raise ValueError("缺少动作名")

    _ensure_dir()
    with _lock:
        items = _read_raw()
        existing = next((it for it in items if it.get("action") == action), None)

        safe_name = existing.get("file", "") if existing else ""
        if data is not None:
            ext = os.path.splitext(filename)[1].lower()
            if ext not in ALLOWED_EXT:
                raise ValueError(f"不支持的文件类型：{ext or '无扩展名'}（只支持 .vrma / .glb / .gltf）")
            if len(data) > MAX_FILE_BYTES:
                raise ValueError("文件不能超过 30MB")
            safe_name = _safe_filename(filename) or f"{action}{ext}"
            # 换文件时删掉旧文件
            if existing and existing.get("file") and existing["file"] != safe_name:
                old_path = os.path.join(VRMA_DIR, existing["file"])
                if os.path.isfile(old_path):
                    try:
                        os.remove(old_path)
                    except OSError:
                        pass
            with open(os.path.join(VRMA_DIR, safe_name), "wb") as f:
                f.write(data)

        if not safe_name:
            raise ValueError("缺少 VRMA 文件")

        new_item = {
            "action": action,
            "file": safe_name,
            "name": name or action,
            "loop": loop,
            "category": category,
            "desc": desc,
        }
        for i, item in enumerate(items):
            if item.get("action") == action:
                items[i] = new_item
                break
        else:
            items.append(new_item)
        _write_raw(items)

    return VRMAEntry(**new_item)


def remove(action: str) -> bool:
    """解除某动作的 VRMA 绑定，同时删文件。"""
    with _lock:
        items = _read_raw()
        found = None
        remain = []
        for item in items:
            if item.get("action") == action:
                found = item
            else:
                remain.append(item)
        if found is None:
            return False
        _write_raw(remain)
        file_path = os.path.join(VRMA_DIR, found.get("file", ""))
        if os.path.isfile(file_path):
            try:
                os.remove(file_path)
            except OSError:
                pass
        return True


def scan_files() -> list[dict]:
    """扫描 vrmas 目录下所有文件（用于管理端预览）。"""
    _ensure_dir()
    out: list[dict] = []
    for name in sorted(os.listdir(VRMA_DIR)):
        full = os.path.join(VRMA_DIR, name)
        if os.path.isfile(full):
            ext = os.path.splitext(name)[1].lower()
            if ext in ALLOWED_EXT:
                out.append({
                    "name": name,
                    "size": os.path.getsize(full),
                    "url": f"/vrma-assets/{name}",
                })
    return out
