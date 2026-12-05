using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;

// Hosts the compiled TypeScript application. All gameplay runs in the browser.
internal static class Launcher
{
    const int GamePort = 42739;
    const string Title = "沧海桑田 · 网页桌面版";

    [STAThread]
    static int Main(string[] args)
    {
        bool verify = args.Length == 1 && args[0] == "--self-test";
        string farmMusic = null, resumeFrom = null;
        for (int i = 0; i + 1 < args.Length; i += 2)
        {
            if (args[i] == "--farm-music") farmMusic = args[i + 1];
            if (args[i] == "--resume-from") resumeFrom = args[i + 1];
        }
        try
        {
            string folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "game");
            if (!File.Exists(Path.Combine(folder, "index.html")))
                throw new InvalidOperationException("请解压整个游戏压缩包，并将启动器和 game 目录放在一起。");
            if (verify)
            {
                using (LocalFiles server = new LocalFiles(folder, 0)) Verify(server);
                return 0;
            }
            string browser = EdgePath();
            bool first;
            using (Mutex instance = new Mutex(true, @"Local\CanghaiFarmWebDesktop", out first))
            {
                if (!first)
                {
                    MessageBox.Show("游戏已经运行，可以从任务栏回到农场。", Title);
                    return 0;
                }
                using (LocalFiles server = new LocalFiles(folder, GamePort, farmMusic, resumeFrom))
                {
                    string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                                  "CanghaiFarmWeb", "Profile");
                    Directory.CreateDirectory(profile);
                    var start = new ProcessStartInfo(browser) {
                        Arguments = "--user-data-dir=\"" + profile + "\" --no-first-run --disable-background-mode " +
                                    "--autoplay-policy=no-user-gesture-required --app=" + server.StartUrl,
                        WorkingDirectory = folder,
                        UseShellExecute = false
                    };
                    using (Process window = Process.Start(start)) window.WaitForExit();
                }
            }
            return 0;
        }
        catch (Exception e)
        {
            if (!verify)
            {
                string message = e is SocketException ? "本机游戏端口已被占用。请关闭旧的桌面版窗口后重试。" : e.Message;
                MessageBox.Show(message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            return 1;
        }
    }

    static string EdgePath()
    {
        var places = new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles,
                             Environment.SpecialFolder.LocalApplicationData };
        foreach (var place in places)
        {
            string path = Path.Combine(Environment.GetFolderPath(place), "Microsoft", "Edge", "Application", "msedge.exe");
            if (File.Exists(path)) return path;
        }
        throw new InvalidOperationException("桌面版使用 Microsoft Edge 显示农场，请先安装 Microsoft Edge。");
    }

    static void Verify(LocalFiles server)
    {
        using (var client = new WebClient { Proxy = null })
        {
            if (!client.DownloadString(server.StartUrl).Contains(server.Origin + "/desktop-start"))
                throw new IOException("Invalid desktop startup page");
            if (!client.UploadString(server.Origin + "/desktop-start", "POST", "").Contains("location.replace"))
                throw new IOException("Invalid desktop cache migration page");
            string html = client.DownloadString(server.Origin + "/");
            if (!html.Contains("<canvas") || !html.Contains("type=\"module\"")) throw new IOException("Invalid game HTML");
            byte[] farm = client.DownloadData(server.Origin + "/assets/art/scenes/farm.png");
            if (farm.Length < 8 || farm[0] != 137 || farm[1] != 80) throw new IOException("Invalid farm sprite");
        }
        var request = (HttpWebRequest)WebRequest.Create(server.Origin + "/assets/audio/pasture.wav");
        request.Proxy = null;
        request.AddRange(0, 3);
        using (var response = (HttpWebResponse)request.GetResponse())
        using (var stream = response.GetResponseStream())
        using (var reader = new BinaryReader(stream))
            if ((int)response.StatusCode != 206 || response.ContentLength != 4 || new string(reader.ReadChars(4)) != "RIFF")
                throw new IOException("Audio streaming failed");
    }
}
