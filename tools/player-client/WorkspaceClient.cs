using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DimensionSummon
{
    internal static class WorkspaceClient
    {
        [STAThread]
        private static void Main(string[] args)
        {
            string mode = args.Length == 0 ? "local" : "remote";
            foreach (var argument in args)
                if (argument.StartsWith("--workspace-mode=", StringComparison.Ordinal))
                    mode = argument.Substring("--workspace-mode=".Length);
            int port;
            if (!Int32.TryParse(Environment.GetEnvironmentVariable("TSOD_LOCAL_PORT"), out port) || port < 1 || port > 65535)
                port = 5173;
            Uri server;
            var valid = PlayerWindow.TryResolveServer(args, mode == "local" ? "http://127.0.0.1:" + port + "/" : "", out server);
            var title = mode == "local" ? "次元召唤 · 本地测试端" : mode == "link" ? "次元召唤" : "次元召唤 · 联机端";
            var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "DimensionSummonWorkspace", mode == "local" ? "Local" : mode == "link" ? "Links" : "Online", "WebView2");
            Func<Task> prepare = null;
            if (valid && mode == "local" && server.IsLoopback)
                prepare = () => PrepareLocalServer(server);
            else if (valid && mode == "local-online-link" && server.IsLoopback)
                prepare = () => PrepareOnlineServer(server);
            else if (valid && mode == "online" && server.IsLoopback)
                prepare = () => WaitForServer(new Uri(server, "/api/version"), "联机服务");
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            var launchArgs = new[] { "--server=" + (valid ? server.AbsoluteUri : "") };
            var window = new PlayerWindow(launchArgs, title, profile, prepare);
            if (valid && mode != "link")
                window.OpenLink = address => OpenLink(address, server, mode);
            Application.Run(window);
        }

        private static async Task PrepareLocalServer(Uri server)
        {
            await StartService("Local", server.Port, "本地测试服务");
            await WaitForServer(new Uri(server, "/@vite/client"), "本地测试服务");
        }

        private static async Task PrepareOnlineServer(Uri server)
        {
            await StartService("Online", null, "联机服务");
            await WaitForServer(new Uri(server, "/api/version"), "联机服务");
        }

        private static void OpenLink(Uri address, Uri server, string currentMode)
        {
            string mode;
            if (address.GetLeftPart(UriPartial.Authority).Equals(server.GetLeftPart(UriPartial.Authority), StringComparison.OrdinalIgnoreCase))
                mode = currentMode;
            else if (currentMode == "local" && server.IsLoopback && address.IsLoopback)
                mode = "local-online-link";
            else
                mode = "link";
            var launch = new ProcessStartInfo {
                FileName = Application.ExecutablePath,
                Arguments = "--workspace-mode=" + mode + " \"--server=" + address.AbsoluteUri + "\"",
                UseShellExecute = false
            };
            using (Process.Start(launch)) {}
        }

        private static async Task StartService(string target, int? localPort, string service)
        {
            var directory = new DirectoryInfo(AppDomain.CurrentDomain.BaseDirectory);
            while (directory != null && !File.Exists(Path.Combine(directory.FullName, @"tools\game-launcher.ps1")))
                directory = directory.Parent;
            if (directory == null)
                throw new InvalidOperationException("找不到本地测试端的项目目录。请从服务控制台启动。");

            var launcher = Path.Combine(directory.FullName, @"tools\game-launcher.ps1");
            var info = new ProcessStartInfo {
                FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + launcher +
                    "\" -Action Start -Target " + target,
                WorkingDirectory = directory.FullName,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            if (localPort.HasValue) info.EnvironmentVariables["TSOD_LOCAL_PORT"] = localPort.Value.ToString();
            using (var process = Process.Start(info))
            {
                var exit = await Task.Run(() => process.WaitForExit(20000) ? process.ExitCode : -1);
                if (exit != 0)
                    throw new InvalidOperationException(service + "启动失败。请在服务控制台查看日志，确认端口可用后重试。");
            }
        }

        private static async Task WaitForServer(Uri probe, string service)
        {
            using (var http = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false })) {
                http.Timeout = TimeSpan.FromSeconds(2);
                var elapsed = Stopwatch.StartNew();
                while (elapsed.Elapsed < TimeSpan.FromSeconds(90))
                {
                    try {
                        using (var response = await http.GetAsync(probe, HttpCompletionOption.ResponseHeadersRead))
                            if (response.IsSuccessStatusCode) return;
                    } catch (HttpRequestException) {
                    } catch (TaskCanceledException) {
                    }
                    await Task.Delay(350);
                }
            }
            throw new InvalidOperationException(service + "尚未就绪。请在服务控制台查看日志后重试。");
        }
    }
}
