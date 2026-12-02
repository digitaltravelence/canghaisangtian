# Hohner 手风琴

Jeff Stauffer 于 2023 年 11 月录制了这台 Hohner 手风琴。Piotr Barz 协助把录音交给 FreePats，michael02022 整理采样并制作音源。录音按 CC0 1.0 Universal 公有领域贡献发布。本项目采用 2024-03-21 版，对应提交 `d70d16456fd99305d1c24c612b205ab38846eb0f`。[原作者说明](https://github.com/freepats/button-accordion-HN/blob/d70d16456fd99305d1c24c612b205ab38846eb0f/README.txt) · [原库许可证](https://github.com/freepats/button-accordion-HN/blob/d70d16456fd99305d1c24c612b205ab38846eb0f/LICENSE.txt)

| 本地文件 | 科学音高 | 原始录音 | 原库调音 | 延音循环起止帧（含末帧） |
| --- | --- | --- | ---: | --- |
| `59-a.wav` | B3 | [Button Accordion HN B4.flac](https://github.com/freepats/button-accordion-HN/blob/d70d16456fd99305d1c24c612b205ab38846eb0f/Button%20Accordion%20HN%20B4.flac) | −19 音分 | 76136–91082 |
| `62-a.wav` | D4 | [Button Accordion HN D5.flac](https://github.com/freepats/button-accordion-HN/blob/d70d16456fd99305d1c24c612b205ab38846eb0f/Button%20Accordion%20HN%20D5.flac) | −26 音分 | 73008–86264 |
| `67-a.wav` | G4 | [Button Accordion HN G5.flac](https://github.com/freepats/button-accordion-HN/blob/d70d16456fd99305d1c24c612b205ab38846eb0f/Button%20Accordion%20HN%20G5.flac) | −29 音分 | 78733–97217 |

按原库 SFZ 的 MIDI 根音命名，以 C4 为 60。把 44.1 kHz 立体声左右声道取平均，各自追加一次原录音中指定的延音段，再按表中音分调音并重采样为 24 kHz 的单声道 16 位 PCM。保留不同琴键的相对力度和簧片拍频，在首尾分别加 1 毫秒和 12 毫秒的淡变。[原库 SFZ 根音、调音与循环点](https://github.com/freepats/button-accordion-HN/blob/d70d16456fd99305d1c24c612b205ab38846eb0f/PRESET%20Button%20Accordion%20HN%20tuned.sfz)
