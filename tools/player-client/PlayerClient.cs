using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Net.NetworkInformation;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DimensionSummon
{
    internal static class PlayerClient
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new PlayerWindow(args));
        }
    }

    internal sealed class PlayerWindow : Form
    {
        private const string HttpCompatibilityScript = @"
            (() => {
                if (location.protocol !== 'http:' || !globalThis.crypto || typeof crypto.randomUUID === 'function') return;
                Object.defineProperty(crypto, 'randomUUID', {
                    configurable: true,
                    value() {
                        const bytes = crypto.getRandomValues(new Uint8Array(16));
                        bytes[6] = (bytes[6] & 15) | 64;
                        bytes[8] = (bytes[8] & 63) | 128;
                        const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
                        return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
                    }
                });
            })();";

        private readonly string profile;
        private readonly Func<Task> prepareServer;
        private readonly Color background = Color.FromArgb(13, 27, 46);
        private readonly Panel connectionScreen = new Panel { Dock = DockStyle.Fill };
        private readonly Label heading = new Label { AutoSize = true, Text = "次元召唤" };
        private readonly Label status = new Label { AutoSize = true };
        private readonly Button retry = new Button { AutoSize = true, Text = "重试" };
        private readonly Timer connectionTimeout = new Timer { Interval = 12000 };
#if !WORKSPACE_CLIENT
        private readonly InstalledAssets assets = new InstalledAssets(AppDomain.CurrentDomain.BaseDirectory);
#endif
        private readonly Uri server;
        private readonly string addressError;
        private WebView2 browser;
        private bool starting;
#if WORKSPACE_CLIENT
        internal Action<Uri> OpenLink { get; set; }
#endif

        internal PlayerWindow(string[] args) : this(args, null, null, null) {}

        internal PlayerWindow(string[] args, string windowTitle, string profileDirectory, Func<Task> prepare)
        {
            profile = profileDirectory ?? Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DimensionSummonPlayer", "WebView2");
            prepareServer = prepare;
            var defaultAddress = ReadAddress(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "server.txt"));
            if (!TryResolveServer(args, defaultAddress, out server))
                addressError = "联机地址无效。请检查启动选项中的 --server 参数。";
            Text = windowTitle ?? "次元召唤";
            heading.Text = Text;
            Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(1360, 870);
            MinimumSize = new Size(640, 480);
            Font = new Font("Microsoft YaHei UI", 10);
            BackColor = connectionScreen.BackColor = background;
            ForeColor = Color.FromArgb(230, 241, 252);
            heading.Font = new Font(Font.FontFamily, 26, FontStyle.Bold);
            var card = new TableLayoutPanel {
                AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, ColumnCount = 1,
                Padding = new Padding(30), BackColor = Color.FromArgb(24, 46, 69)
            };
            var actions = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = new Padding(0, 16, 0, 0) };
            var exit = new Button { AutoSize = true, Text = "退出" };
            foreach (var button in new[] { retry, exit })
            {
                button.FlatStyle = FlatStyle.Flat;
                button.FlatAppearance.BorderColor = Color.FromArgb(106, 158, 194);
                button.Padding = new Padding(14, 4, 14, 4);
                actions.Controls.Add(button);
            }
            retry.Click += async delegate { await Connect(); };
            exit.Click += delegate { Close(); };
            status.MaximumSize = new Size(395, 0);
            status.Margin = new Padding(0, 12, 0, 0);
            card.Controls.Add(heading);
            card.Controls.Add(status);
            card.Controls.Add(actions);
            connectionScreen.Controls.Add(card);
            Controls.Add(connectionScreen);
            connectionScreen.Resize += delegate { CenterCard(card); };
            card.SizeChanged += delegate { CenterCard(card); };
            connectionTimeout.Tick += delegate {
                ShowConnection("连接服务器超时，请重试。", true);
                if (browser != null && browser.CoreWebView2 != null) browser.CoreWebView2.Stop();
            };
            ShowConnection("正在连接服务器…", false);
        }

        private void CenterCard(Control card)
        {
            card.Left = Math.Max(0, (connectionScreen.ClientSize.Width - card.Width) / 2);
            card.Top = Math.Max(0, (connectionScreen.ClientSize.Height - card.Height) / 2);
        }

        protected override async void OnShown(EventArgs args)
        {
            base.OnShown(args);
            await Connect();
        }

        private async System.Threading.Tasks.Task Connect()
        {
            if (starting || IsDisposed) return;
            if (addressError != null)
            {
                ShowConnection(addressError, false);
                return;
            }
            starting = true;
            ShowConnection("正在连接服务器…", false);
            if (prepareServer != null)
            {
                try { await prepareServer(); }
                catch (Exception error)
                {
                    if (!IsDisposed) ShowConnection(error.Message, true);
                    return;
                }
                if (IsDisposed) return;
            }
            try
            {
                if (browser != null && browser.CoreWebView2 != null)
                {
                    Navigate();
                    return;
                }
                browser = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = background };
                Controls.Add(browser);
                connectionScreen.BringToFront();
                var environment = await CoreWebView2Environment.CreateAsync(null, profile);
                if (IsDisposed) return;
                await browser.EnsureCoreWebView2Async(environment);
                if (IsDisposed) return;
                var web = browser.CoreWebView2;
                web.Settings.IsGeneralAutofillEnabled = true;
                web.Settings.IsPasswordAutosaveEnabled = false;
                web.Settings.IsZoomControlEnabled = false;
                web.Settings.IsBuiltInErrorPageEnabled = false;
                web.Settings.AreDefaultContextMenusEnabled = false;
                browser.ZoomFactor = 1.0;
                web.Settings.AreHostObjectsAllowed = false;
                web.Settings.IsWebMessageEnabled = false;
                web.Settings.AreDevToolsEnabled = false;
                await web.AddScriptToExecuteOnDocumentCreatedAsync(HttpCompatibilityScript);
                if (IsDisposed) return;
#if !WORKSPACE_CLIENT
#if STEAM_CLIENT
                web.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All,
#else
                web.AddWebResourceRequestedFilter("*://*/assets/*", CoreWebView2WebResourceContext.All,
#endif
                    CoreWebView2WebResourceRequestSourceKinds.All);
                web.WebResourceRequested += ServeInstalledAsset;
#endif
                web.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs navigation) {
                    Uri target;
                    if (!Uri.TryCreate(navigation.Uri, UriKind.Absolute, out target) || !SameServer(server, target))
                        navigation.Cancel = true;
                };
                web.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs opening) {
                    opening.Handled = true;
                    Uri target;
                    if (!Uri.TryCreate(opening.Uri, UriKind.Absolute, out target)) return;
#if WORKSPACE_CLIENT
                    if (OpenLink != null && opening.IsUserInitiated && target.UserInfo.Length == 0 &&
                        (target.Scheme == Uri.UriSchemeHttps || target.Scheme == Uri.UriSchemeHttp))
                    {
                        OpenLink(target);
                        return;
                    }
#endif
                    if (SameServer(server, target)) web.Navigate(target.AbsoluteUri);
                };
                web.NavigationCompleted += OnNavigationCompleted;
                web.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs failure) {
                    if (failure.ProcessFailedKind != CoreWebView2ProcessFailedKind.BrowserProcessExited &&
                        failure.ProcessFailedKind != CoreWebView2ProcessFailedKind.RenderProcessExited) return;
                    if (IsDisposed) return;
                    BeginInvoke(new Action(delegate {
                        if (IsDisposed || browser == null || !Object.ReferenceEquals(browser.CoreWebView2, sender)) return;
                        ReleaseBrowser();
                        ShowConnection("游戏窗口意外关闭，请重试。", true);
                    }));
                };
                Navigate();
            }
            catch (Exception)
            {
                if (IsDisposed) return;
                ReleaseBrowser();
                ShowConnection("游戏组件启动失败。请确认已安装 Microsoft Edge WebView2 Runtime，再点击重试。", true);
            }
        }

        private void Navigate()
        {
            connectionTimeout.Start();
            browser.CoreWebView2.Navigate(server.AbsoluteUri);
        }

        private void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs navigation)
        {
            if (navigation.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled && !starting) return;
            if (navigation.IsSuccess && navigation.HttpStatusCode >= 200 && navigation.HttpStatusCode < 400)
            {
                connectionTimeout.Stop();
                starting = false;
                connectionScreen.Hide();
                browser.BringToFront();
                return;
            }
            var offline = navigation.WebErrorStatus == CoreWebView2WebErrorStatus.Disconnected ||
                !NetworkInterface.GetIsNetworkAvailable();
            ShowConnection(offline ? "网络未连接。请检查网络后重试。" :
                "暂时无法连接服务器，请稍后重试。", true);
        }

        private void ShowConnection(string message, bool canRetry)
        {
            if (canRetry)
            {
                connectionTimeout.Stop();
                starting = false;
            }
            status.Text = message;
            retry.Enabled = retry.Visible = canRetry;
            connectionScreen.Show();
            connectionScreen.BringToFront();
        }

        protected override void OnFormClosed(FormClosedEventArgs args)
        {
            connectionTimeout.Dispose();
            base.OnFormClosed(args);
        }

        private void ReleaseBrowser()
        {
            if (browser == null) return;
            Controls.Remove(browser);
            browser.Dispose();
            browser = null;
        }

        internal static bool TryResolveServer(string[] args, string defaultAddress, out Uri target)
        {
            string address = null;
            target = null;
            for (var index = 0; index < args.Length; index++)
            {
                var argument = args[index];
                var inline = argument.StartsWith("--server=", StringComparison.OrdinalIgnoreCase);
                if (!inline && !String.Equals(argument, "--server", StringComparison.OrdinalIgnoreCase)) continue;
                if (address != null || (!inline && index + 1 == args.Length)) return false;
                address = inline ? argument.Substring("--server=".Length) : args[++index];
            }
            var value = (address ?? defaultAddress).Trim();
            Uri uri;
            if (value.Length > 2048 || !Uri.TryCreate(value, UriKind.Absolute, out uri) ||
                uri.UserInfo.Length != 0 || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp))
                return false;
            target = uri;
            return true;
        }

#if !WORKSPACE_CLIENT
        private void ServeInstalledAsset(object sender, CoreWebView2WebResourceRequestedEventArgs args)
        {
            Uri target;
            if (!Uri.TryCreate(args.Request.Uri, UriKind.Absolute, out target) || !SameServer(server, target)) return;
            var method = args.Request.Method;
            if (method != "GET" && method != "HEAD") return;
            string range = null;
            if (args.Request.Headers.Contains("Range")) range = args.Request.Headers.GetHeader("Range");
#if STEAM_CLIENT
            if (target.AbsolutePath.StartsWith("/api/", StringComparison.Ordinal)) return;
            using (var response = assets.OpenFrontend(target, server, method) ?? assets.Open(target, method, range)
                ?? new AssetResponse(404, "Not Found", "text/plain", 0, null))
#else
            using (var response = assets.Open(target, method, range))
#endif
            {
                if (response == null) return;
                args.Response = browser.CoreWebView2.Environment.CreateWebResourceResponse(
                    response.Stream, response.Status, response.Reason, response.Headers);
                response.Stream = null;
            }
        }
#endif

        private static bool SameServer(Uri server, Uri target)
        {
            return server != null && target.UserInfo.Length == 0 &&
                String.Equals(server.GetLeftPart(UriPartial.Authority), target.GetLeftPart(UriPartial.Authority),
                    StringComparison.OrdinalIgnoreCase);
        }

        private static string ReadAddress(string path)
        {
            try { return File.Exists(path) ? File.ReadAllText(path).Trim() : ""; }
            catch (IOException) { return ""; }
            catch (UnauthorizedAccessException) { return ""; }
        }
    }


#if !WORKSPACE_CLIENT
    internal sealed class InstalledAssets
    {
        internal const string Prefix = "/assets/";
        private static readonly Regex VersionedName = new Regex(@"-[A-Za-z0-9_-]{8}\.[a-zA-Z0-9]+$");
        private static readonly Regex ByteRange = new Regex(@"^bytes=(\d*)-(\d*)$");
        private static readonly Dictionary<string, string> MediaTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
#if STEAM_CLIENT
            { ".html", "text/html; charset=utf-8" }, { ".js", "text/javascript; charset=utf-8" },
            { ".css", "text/css; charset=utf-8" }, { ".json", "application/json" },
            { ".wasm", "application/wasm" }, { ".txt", "text/plain; charset=utf-8" },
#endif
            { ".png", "image/png" }, { ".jpg", "image/jpeg" }, { ".jpeg", "image/jpeg" },
            { ".webp", "image/webp" }, { ".avif", "image/avif" }, { ".gif", "image/gif" }, { ".svg", "image/svg+xml" },
            { ".ico", "image/x-icon" }, { ".mp3", "audio/mpeg" }, { ".wav", "audio/wav" }, { ".ogg", "audio/ogg" },
            { ".m4a", "audio/mp4" }, { ".flac", "audio/flac" }, { ".woff", "font/woff" },
            { ".oga", "audio/ogg" }, { ".opus", "audio/ogg" }, { ".aac", "audio/aac" }, { ".weba", "audio/webm" },
            { ".woff2", "font/woff2" }, { ".ttf", "font/ttf" }, { ".otf", "font/otf" }
        };
        private readonly string folder;
#if STEAM_CLIENT
        private readonly Dictionary<string, string> frontend = new Dictionary<string, string>(StringComparer.Ordinal);

        internal AssetResponse OpenFrontend(Uri target, Uri server, string method)
        {
            var route = Uri.UnescapeDataString(target.AbsolutePath);
            if (route == "/" || target.AbsolutePath == server.AbsolutePath) route = "/index.html";
            string path, type;
            if (!frontend.TryGetValue(route, out path) || !MediaTypes.TryGetValue(Path.GetExtension(path), out type)) return null;
            try
            {
                var file = new FileInfo(path);
                return new AssetResponse(200, "OK", type, file.Length, method == "HEAD" ? null : file.OpenRead());
            }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
        }
#endif

        internal InstalledAssets(string installDirectory)
        {
            folder = Path.Combine(installDirectory, "sealed-assets");
#if STEAM_CLIENT
            var root = Path.Combine(installDirectory, "frontend");
            if (Directory.Exists(root))
                foreach (var file in Directory.GetFiles(root, "*", SearchOption.AllDirectories))
                    frontend[file.Substring(root.Length).Replace('\\', '/')] = file;
#endif
        }

        internal AssetResponse Open(Uri target, string method, string range)
        {
            if (!target.AbsolutePath.StartsWith(Prefix, StringComparison.Ordinal)) return null;
            var name = Uri.UnescapeDataString(target.AbsolutePath.Substring(Prefix.Length));
            string type;
            if (!VersionedName.IsMatch(name) || !MediaTypes.TryGetValue(Path.GetExtension(name), out type)) return null;
            Stream file;
            try { file = SealedAssets.Open(folder, name, AssetKeys.Encryption, AssetKeys.Authentication); }
            catch (IOException) { return null; }
            catch (UnauthorizedAccessException) { return null; }
            if (file == null) return null;
            try
            {
                var size = file.Length;
                if (range == null || method == "HEAD")
                {
                    var full = new AssetResponse(200, "OK", type, size, method == "HEAD" ? null : file);
                    if (method != "HEAD") file = null;
                    return full;
                }
                long start, end;
                if (!TryGetRange(range, size, out start, out end)) return null;
                var length = end - start + 1;
                var body = new AssetSlice(file, start, length);
                file = null;
                return new AssetResponse(206, "Partial Content", type, length, body) {
                    Headers = AssetResponse.BuildHeaders(type, length) + String.Format(CultureInfo.InvariantCulture,
                        "\r\nContent-Range: bytes {0}-{1}/{2}", start, end, size)
                };
            }
            finally { if (file != null) file.Dispose(); }
        }

        private static bool TryGetRange(string value, long size, out long start, out long end)
        {
            start = 0;
            end = size - 1;
            var match = ByteRange.Match(value);
            if (!match.Success || size < 1) return false;
            var first = match.Groups[1].Value;
            var last = match.Groups[2].Value;
            long number;
            if (first.Length == 0)
            {
                if (!Int64.TryParse(last, out number) || number <= 0) return false;
                start = Math.Max(0, size - number);
            }
            else
            {
                if (!Int64.TryParse(first, out start) || start >= size) return false;
                if (last.Length > 0)
                {
                    if (!Int64.TryParse(last, out number) || number < start) return false;
                    end = Math.Min(end, number);
                }
            }
            return true;
        }
    }

    internal sealed class AssetResponse : IDisposable
    {
        internal readonly int Status;
        internal readonly string Reason;
        internal Stream Stream;
        internal string Headers;

        internal AssetResponse(int status, string reason, string type, long length, Stream stream)
        {
            Status = status;
            Reason = reason;
            Stream = stream;
            Headers = BuildHeaders(type, length);
        }

        internal static string BuildHeaders(string type, long length)
        {
            return "Content-Type: " + type + "\r\nContent-Length: " + length.ToString(CultureInfo.InvariantCulture) +
                "\r\nAccept-Ranges: bytes\r\nCache-Control: no-store";
        }

        public void Dispose() { if (Stream != null) Stream.Dispose(); }
    }

    internal sealed class AssetSlice : Stream
    {
        private readonly Stream file;
        private readonly long start;
        private readonly long length;

        internal AssetSlice(Stream file, long start, long length)
        {
            this.file = file;
            this.start = start;
            this.length = length;
            Position = 0;
        }

        public override bool CanRead { get { return true; } }
        public override bool CanSeek { get { return true; } }
        public override bool CanWrite { get { return false; } }
        public override long Length { get { return length; } }
        public override long Position
        {
            get { return file.Position - start; }
            set { if (value < 0) throw new ArgumentOutOfRangeException("value"); file.Position = checked(start + value); }
        }
        public override int Read(byte[] buffer, int offset, int count)
        {
            return file.Read(buffer, offset, (int)Math.Min(count, Math.Max(0, length - Position)));
        }
        public override long Seek(long offset, SeekOrigin origin)
        {
            Position = checked((origin == SeekOrigin.Begin ? 0 : origin == SeekOrigin.Current ? Position : length) + offset);
            return Position;
        }
        public override void Flush() { }
        public override void SetLength(long value) { throw new NotSupportedException(); }
        public override void Write(byte[] buffer, int offset, int count) { throw new NotSupportedException(); }
        protected override void Dispose(bool disposing)
        {
            if (disposing) file.Dispose();
            base.Dispose(disposing);
        }
    }
#endif
}
