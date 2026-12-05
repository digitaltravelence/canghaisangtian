using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;

// A fixed loopback origin keeps the browser's localStorage stable across app updates.
internal sealed class LocalFiles : IDisposable
{
    readonly Dictionary<string, string> files = new Dictionary<string, string>(StringComparer.Ordinal);
    readonly TcpListener listener;
    readonly Thread worker;
    readonly string gameUrl = "/?desktop=1";
    const string FarmMusicUrl = "/assets/audio/farm-music.mp3";
    volatile bool disposed;
    public readonly string Origin;
    public readonly string StartUrl;

    public LocalFiles(string directory, int port) : this(directory, port, null) {}

    public LocalFiles(string directory, int port, string musicPath, string resumeFrom = null)
    {
        string root = Path.GetFullPath(directory) + Path.DirectorySeparatorChar;
        foreach (string file in Directory.EnumerateFiles(directory, "*", SearchOption.AllDirectories))
        {
            string full = Path.GetFullPath(file);
            files.Add("/" + full.Substring(root.Length).Replace('\\','/'), full);
        }
        files.Add("/", files["/index.html"]);
        if (musicPath != null && Path.IsPathRooted(musicPath) &&
            String.Equals(Path.GetExtension(musicPath), ".mp3", StringComparison.OrdinalIgnoreCase) && File.Exists(musicPath))
            files[FarmMusicUrl] = Path.GetFullPath(musicPath);
        else if (!files.ContainsKey(FarmMusicUrl))
        {
            string userMusic = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                            "CanghaiFarmWeb", "farm-music.mp3");
            if (File.Exists(userMusic)) files[FarmMusicUrl] = userMusic;
        }
        if (files.ContainsKey(FarmMusicUrl)) gameUrl += "&farm-music=1";
        if (resumeFrom != null && Path.IsPathRooted(resumeFrom) &&
            String.Equals(Path.GetExtension(resumeFrom), ".json", StringComparison.OrdinalIgnoreCase) && File.Exists(resumeFrom))
        {
            var backup = new FileInfo(resumeFrom);
            if (backup.Length > 4 * 1024 * 1024) throw new IOException("农场备份超过 4 MiB。");
            files["/desktop-farm-backup.json"] = backup.FullName;
            gameUrl += "&resume=" + backup.LastWriteTimeUtc.Ticks + "-" + backup.Length;
        }
        listener = new TcpListener(IPAddress.Loopback, port);
        listener.ExclusiveAddressUse = true;
        listener.Start(32);
        Origin = "http://127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port;
        StartUrl = "http://localhost:" + ((IPEndPoint)listener.LocalEndpoint).Port + "/desktop-launch";
        worker = new Thread(Listen) { IsBackground = true };
        worker.Start();
    }

    void Listen()
    {
        while (!disposed)
        {
            TcpClient client;
            try { client = listener.AcceptTcpClient(); }
            catch (SocketException) { if (disposed) return; continue; }
            catch (ObjectDisposedException) { return; }
            catch (InvalidOperationException) { if (disposed) return; throw; }
            ThreadPool.QueueUserWorkItem(HandleConnection, client);
        }
    }
    void HandleConnection(object state)
    {
        using (var client = (TcpClient)state)
        {
            client.ReceiveTimeout = 3500; client.SendTimeout = 15000;
            try { using (var stream = client.GetStream()) Serve(stream); }
            catch (IOException) { /* Navigation or an audio seek canceled the request. */ }
            catch (SocketException) { }
            catch (ObjectDisposedException) { }
        }
    }
    static string[] Headers(NetworkStream stream)
    {
        const int limit = 16 * 1024;
        byte[] buffer = new byte[limit]; int used = 0;
        while (used < limit)
        {
            int n = stream.Read(buffer, used, limit - used);
            if (n == 0) return null;
            int end = used + n;
            for (int i = Math.Max(0, used - 3); i + 3 < end; i++)
                if (buffer[i] == 13 && buffer[i+1] == 10 && buffer[i+2] == 13 && buffer[i+3] == 10)
                    return Encoding.ASCII.GetString(buffer, 0, i).Split(new[] { "\r\n" }, StringSplitOptions.None);
            used = end;
        }
        return null;
    }

    void Serve(NetworkStream stream)
    {
        string[] lines = Headers(stream);
        if (lines == null) return;
        string[] request = lines[0].Split(' ');
        if (request.Length != 3) { Reply(stream, "400 Bad Request", 0, ""); return; }
        string host = "", range = "";
        for (int i = 1; i < lines.Length; i++)
        {
            int split = lines[i].IndexOf(':');
            if (split <= 0) continue;
            string key = lines[i].Substring(0, split);
            if (key.Equals("Host", StringComparison.OrdinalIgnoreCase)) host = lines[i].Substring(split+1).Trim();
            if (key.Equals("Range", StringComparison.OrdinalIgnoreCase)) range = lines[i].Substring(split+1).Trim();
        }
        string path = request[1].Split('?')[0], file;
        // A legacy worker owns every GET navigation on Origin. Start outside
        // its scope and POST back to the original origin that owns the saves.
        if (request[0] == "GET" && "http://" + host + path == StartUrl)
        {
            Html(stream, "<form method='post' action='" + Origin + "/desktop-start'></form><script>document.forms[0].submit()</script>");
            return;
        }
        if (request[0] == "POST" && "http://" + host == Origin && path == "/desktop-start")
        {
            Html(stream, @"<script>(async()=>{
                const scope=location.origin+'/';
                if ('serviceWorker' in navigator) {
                    const reg=await navigator.serviceWorker.getRegistration(scope);
                    if (reg && reg.scope===scope) await reg.unregister();
                }
                if ('caches' in window) {
                    const old=(await caches.keys()).filter(k=>k.startsWith('canghai-farm:'+scope+':'));
                    await Promise.all(old.map(k=>caches.delete(k)));
                }
                location.replace('" + gameUrl + @"');
            })().catch(()=>{document.body.textContent='游戏更新未完成，请关闭这个窗口再打开。'})</script>");
            return;
        }
        if (request[0] != "GET" && request[0] != "HEAD") { Reply(stream, "405 Method Not Allowed", 0, "Allow: GET, HEAD\r\n"); return; }
        if ("http://" + host != Origin || !files.TryGetValue(path, out file))
        { Reply(stream, "404 Not Found", 0, ""); return; }
        using (var src = File.OpenRead(file))
        {
            long size = src.Length, start = 0, end = size - 1;
            string extra = "Content-Type: " + Mime(file) + "\r\nAccept-Ranges: bytes\r\n";
            bool partial = range != "";
            if (partial && !ParseRange(range, size, out start, out end))
            { Reply(stream, "416 Range Not Satisfiable", 0, "Content-Range: bytes */" + size + "\r\n"); return; }
            long remaining = end - start + 1;
            if (partial) extra += "Content-Range: bytes " + start + "-" + end + "/" + size + "\r\n";
            Reply(stream, partial ? "206 Partial Content" : "200 OK", remaining, extra);
            if (request[0] == "HEAD" || remaining == 0) return;
            src.Position = start;
            byte[] buffer = new byte[48 * 1024];
            while (remaining > 0)
            {
                int read = src.Read(buffer, 0, (int)Math.Min(buffer.Length, remaining));
                if (read <= 0) break;
                stream.Write(buffer, 0, read);
                remaining -= read;
            }
        }
    }
    static void Html(NetworkStream stream, string body)
    {
        byte[] bytes = Encoding.UTF8.GetBytes("<!doctype html><meta charset='utf-8'><title>正在打开沧海桑田</title><body>" + body);
        Reply(stream, "200 OK", bytes.Length, "Content-Type: text/html; charset=utf-8\r\n");
        stream.Write(bytes, 0, bytes.Length);
    }
    static bool ParseRange(string text, long length, out long start, out long end)
    {
        start = 0; end = length - 1;
        if (length <= 0 || !text.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase)) return false;
        string[] parts = text.Substring(6).Split('-');
        if (parts.Length != 2) return false;
        long parsed;
        if (parts[0] == "")
        {
            if (!long.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out parsed) || parsed == 0) return false;
            start = Math.Max(0, length - parsed);
        }
        else
        {
            if (!long.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out start) || start >= length) return false;
            if (parts[1] != "")
            {
                if (!long.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out parsed) || parsed < start) return false;
                end = Math.Min(end, parsed);
            }
        }
        return true;
    }
    static void Reply(NetworkStream stream, string status, long length, string headers)
    {
        string message = "HTTP/1.1 " + status + "\r\nConnection: close\r\nCache-Control: no-cache\r\n" +
            "X-Content-Type-Options: nosniff\r\nContent-Length: " + length + "\r\n" + headers + "\r\n";
        byte[] data = Encoding.ASCII.GetBytes(message); stream.Write(data, 0, data.Length);
    }
    static string Mime(string name)
    {
        switch (Path.GetExtension(name).ToLowerInvariant())
        {
            case ".html": return "text/html; charset=utf-8";
            case ".js": case ".mjs": return "text/javascript; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".json": return "application/json";
            case ".webmanifest": return "application/manifest+json";
            case ".png": return "image/png";
            case ".jpg": case ".jpeg": return "image/jpeg";
            case ".ico": return "image/x-icon";
            case ".svg": return "image/svg+xml";
            case ".webp": return "image/webp";
            case ".wav": return "audio/wav";
            case ".mp3": return "audio/mpeg";
            default: return "application/octet-stream";
        }
    }
    public void Dispose()
    {
        disposed = true;
        listener.Stop();
        worker.Join(1000);
    }
}
