# Windows 离线桌面包

在 Windows 上进入 `web`，运行 `npm ci` 和 `npm run package:desktop`。打包脚本依次构建 TypeScript 客户端、编译启动器、自检本地页面与音频分段读取，并压缩完整发行目录。默认输出为 `desktop-out/沧海桑田-Web-Windows.zip`。

玩家解压后双击“沧海桑田.exe”。启动器使用 Windows 10/11 上的 .NET Framework 4.x 和已安装的 Microsoft Edge 打开独立应用窗口。包内的 `game` 目录包含完整网页与原始图片和音频，离线即可游玩。开发者测试启动器可运行 `沧海桑田.exe --self-test` 并检查退出码。

桌面端只监听 `127.0.0.1:42739`，所有版本使用相同的来源地址与独立用户配置。更新游戏前先关闭应用，保留 `%LOCALAPPDATA%\CanghaiFarmWeb\Profile`。普通浏览器、其他设备或不同 Windows 用户之间通过游戏设置中的导入导出转移进度。

桌面版进入游戏时按存档音量自动播放随包提供的《儿时的画》，切换场景时接着播放。要自定义全游戏的配乐，可将本机 MP3 放到 `%LOCALAPPDATA%\CanghaiFarmWeb\farm-music.mp3`，或在快捷方式的目标末尾追加 `--farm-music "D:\音乐\农场.mp3"`。快捷方式指定的文件优先。
