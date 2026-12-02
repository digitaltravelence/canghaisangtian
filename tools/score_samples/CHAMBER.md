# 农场配乐使用的木管、弦乐与竖琴录音

这四组单音选自 Versilian Studios 的 **VS Chamber Orchestra 2 – Community Edition**。录音由 Sam Gossner（Versilian Studios）与 Simon Dalzell（Ivy Audio）制作，原采样剪辑由 Elan Hickler（Soundemote）完成。上游以 CC0 1.0 Universal 发布。下表使用仓库提交 `440300901dfe9275fd84e0b7763af1f8443ae62e`。[音源主页](https://versilian-studios.com/vsco-community/) · [原录音署名](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) · [上游许可](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/LICENSE)

每列中的原文件音名与本地 MIDI 音高从左到右一一对应。`{音名}` 代表原文件名里要替换的部分。本地使用实测的音乐会音高编号，中央 C 为 60。例如 `clarinet/62-a.wav` 来自上游的 `DCClar_susLong_D3_v1_rr1_sum.wav`，基频约为 294.5 Hz。

| 本地目录 | 上游目录与文件名 | 原文件音名 | 本地 MIDI 音高 |
| --- | --- | --- | --- |
| `flute/` | `Woodwinds/Flute/susNV/LDFlute_susNV_{音名}_v1_1.wav` | C3, E3, A3, C4, E4 | 60, 64, 69, 72, 76 |
| `clarinet/` | `Woodwinds/Clarinet/susLong/DCClar_susLong_{音名}_v1_rr1_sum.wav` | F2, A#2, D3, F3, A#3, D4 | 53, 58, 62, 65, 70, 74 |
| `violin/` | `Strings/Solo Violin/Arco Vib/LLVln_ArcoVib_{音名}_p.wav` | G3, C4, E4, G4, A4, C5, E5 | 55, 60, 64, 67, 69, 72, 76 |
| `harp/` | `Strings/Harp/KSHarp_{音名}_mf.wav` | G3, B3, D4, F4, A4, C5, E5 | 55, 59, 62, 65, 69, 72, 76 |

本地剪辑保留每次吹奏、运弓或拨弦的原始起音。木管和小提琴各取开头 3.1 秒，竖琴各取开头 3.6 秒以保留拨弦的渐弱。剪辑经过前导静音裁剪、声道均值混合、直流偏移校正和抗混叠重采样，末端作短淡出。每组乐器使用统一增益，以保留各音区的原始强弱关系。文件格式为 24 kHz、16 位单声道 PCM，仅用于离线编曲。
