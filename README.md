# Python期末大作业 · 玄符镇妖录

Windows 第一人称体感游戏。玩家通过摄像头手势或键鼠击败三波共 10 只妖灵，最后迎战玄煞妖王。Python 负责手势判定和战斗，MediaPipe 追踪双手，Three.js r180 在桌面窗口中绘制场景。

**[下载 Windows 免安装版 v1.0.0（133.5 MiB）](https://github.com/LSongming/python-final-project/releases/download/v1.0.0/XuanFuZhenYaoLu-Win64.zip)**　·　[下载演示视频（MP4，1080p）](https://github.com/LSongming/python-final-project/raw/refs/heads/main/media/demo.mp4)　·　[发行说明](https://github.com/LSongming/python-final-project/releases/tag/v1.0.0)

## 免安装版快速开始

适用于 64 位 Windows 10 或 11，需要 Microsoft Edge WebView2 运行时和支持 WebGL 2 的显卡驱动。游戏自带 Python、MediaPipe 手部模型和三维场景资源，解压后可离线运行。

1. 下载上方的 `XuanFuZhenYaoLu-Win64.zip`。也可在发行页的 **Assets** 中选择「玄符镇妖录-Win64.zip」。绿色 **Code → Download ZIP** 提供的是源码。
2. 右键选择「全部解压」，打开解压后的「玄符镇妖录」文件夹。保留 `_internal` 文件夹与 `玄符镇妖录.exe` 在同一目录，双击 `玄符镇妖录.exe`。
3. 按 **H** 查看招式，按 **Esc** 返回。点击「开启摄像头」可使用手势，也可以直接按住鼠标左键攻击、按 **F** 格挡。首次攻击后战斗开始。

## 演示视频

[下载完整演示](https://github.com/LSongming/python-final-project/raw/refs/heads/main/media/demo.mp4)（1 分 34 秒，82.9 MiB）。原始文件保存在 [media/demo.mp4](media/demo.mp4)。

| 时间 | 内容 |
| --- | --- |
| 00:12 | MediaPipe 双手追踪及骨骼预览 |
| 00:16 | 摄像头实录，依次展示护盾、掌心炮和火球术 |
| 00:38 | 双手横挥释放攻击波，随后竖掌下挥召雷 |
| 00:57 | 键鼠自动演示，打断妖王蓄力并追击 |
| 01:11 | 妖王半血变身与五剑连击 |
| 01:22 | 通关结算与本地战绩 |

## 从源码启动

开发环境使用 Python 3.11。若只想试玩，直接使用上方的免安装版即可。

在 PowerShell 中执行以下命令。如果通过 GitHub 的 **Download ZIP** 获取源码，请先解压并打开含有 `mountains.py` 的文件夹，从第三行开始执行。

```powershell
git clone https://github.com/LSongming/python-final-project.git
cd python-final-project
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe mountains.py
```

已有 Python 3.11 环境时，也可以在该环境中运行 `python -m pip install -r requirements.txt`，再执行 `python mountains.py`。手部模型和 Three.js 均随源码提供，装好依赖后可离线运行。

## 游戏操作

按 **H** 查看图鉴，点击右上角「战绩榜」查看本机高分。两种弹窗都会暂停战斗，按 **Esc** 关闭后继续。结算页也能打开图鉴和战绩榜。

### 摄像头手势

点击「开启摄像头」，允许本机应用访问摄像头。游戏向设备请求 640 × 360、30 FPS，实际帧率取决于设备和运行负载。左下角显示镜像画面和手部骨骼。左右标签相反时点击「左右手互换」，需要隐藏画面时选「只看骨骼」。

游戏不会录制或上传视频。打开图鉴或战绩榜时摄像头仍可采集，要停止采集请点击「关闭摄像头」。

| 法术 | 怎么做 | 效果 |
| --- | --- | --- |
| 护盾 | 双掌张开竖稳约 0.2 秒，保持姿势 | 持续防御，开盾后 0.6 秒内挡住攻击可反震 |
| 掌心炮 | 只让左手入镜，竖掌约 0.4 秒 | 每 0.48 秒自动发射一次，未命中仍会连射 |
| 攻击波 | 双手同时大幅横挥 | 攻击全场，可打断小怪扑击或妖王的蚀日焚天 |
| 九霄天雷 | 双掌竖稳，看到「天雷就绪」后双手同时快速下挥 | 全屏基础伤害 150，满灵力时额外进入 4.5 秒狂暴 |
| 火球术 | 右手拇指与中指捏合后快速弹开，火球出现后稍停，右掌向镜头前推 | 不用瞄准即可投出并爆炸。持球时暂停其他手势判定 |

持球时，其他攻击和格挡暂时停用。若右手离开画面，请重新入镜并前推投出火球，或点击「关闭摄像头」切回键鼠。

### 键鼠操作

| 按键 | 功能 |
| --- | --- |
| 按住鼠标左键 / 点击右键 | 左右连抓积攒灵力 / 重击破招 |
| E 或鼠标中键 | 投掷火球 |
| F / 空格 | 护盾 / 满灵力时释放雷煞狂暴 |
| H / Esc | 切换图鉴 / 关闭当前弹窗 |
| R | 重开本局 |

### 第三劫 · 玄煞妖王

妖王有 3900 点生命。半血后妖王破封，场景转入暮色，剑阵从三剑变为五剑。

| 技能 | 威胁 | 反制方法 |
| --- | --- | --- |
| 紫电剑阵 | 连续三剑或五剑，每剑伤害 18 | 双掌竖立保持至最后一剑，或等「现在按 F 格挡」提示再开盾 |
| 蚀日焚天 | 穿盾伤害 38，狂暴后 46 | 在绿色提示的 1.55 秒内用攻击波、天雷、火球爆炸或右键重击命中。破招后有 1.85 秒可打出 1.6 倍伤害 |
| 赤霄雷劫 | 破封时蓄力 2.3 秒，全屏伤害 50 | 双掌竖立或按 F 格挡。最后 0.6 秒开盾可反震 200 点伤害 |

## 战绩保存与恢复

- 胜负结算时自动写入 SQLite。发行版默认保存至 EXE 同级的 `data\xuanfu_stats.db`，源码版默认保存至项目的 `data\xuanfu_stats.db`。
- 若默认目录无法写入，游戏会尝试改用 `%LOCALAPPDATA%\XuanFu\xuanfu_stats.db`，结算页和战绩榜会提示。两个数据库独立，榜单显示当前数据库的前八名。
- 出现「战绩未保存」时，请先检查磁盘空间、数据库占用和写入权限，**再战或退出前打开战绩榜重试**。失败后可关闭榜单再打开。未写入的战绩仅在本局内存中保留。

## 测试与打包

以下命令使用上文的虚拟环境。`--test` 会打开短暂的自检窗口，使用合成手势检查模型、战斗和界面，无需开启摄像头。

```powershell
.\.venv\Scripts\python.exe -m pytest tests -q
.\.venv\Scripts\python.exe -m tests.gesture_replay
.\.venv\Scripts\python.exe mountains.py --test
```

如需自行生成 Windows 桌面应用，可在项目根目录执行以下命令。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\package.ps1 -Python .\.venv\Scripts\python.exe
```

生成的程序位于 `dist\玄符镇妖录\玄符镇妖录.exe`。移动时保留同目录的 `_internal` 文件夹。打包完成后，也可以双击 `run.bat` 启动。

## 主要文件

| 位置 | 用途 |
| --- | --- |
| `mountains.py`、`src/selfcheck.py` | 桌面窗口、本机通信、结算、自检与演示 |
| `src/vision/`、`assets/models/` | OpenCV 摄像头、MediaPipe 推理与本地模型 |
| `src/game/`、`src/storage.py` | 手势判定、战斗、地形生成与战绩 |
| `web/` | 内嵌 Three.js 场景、交互和音效 |
| `tests/` | 自动化单元与集成测试 |

手部关键点检测使用 [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)。内嵌 Three.js 的许可见 [THREE-LICENSE.txt](web/THREE-LICENSE.txt)。
