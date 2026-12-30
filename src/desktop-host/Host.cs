using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyProduct("MonsterForge")]
[assembly: System.Reflection.AssemblyTitle("MonsterForge")]
[assembly: System.Reflection.AssemblyVersion("1.1.1.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.1.1.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("1.1.1")]

internal sealed partial class ForgeWindow : Form
{
    const string Home = "https://monsterforge.invalid/index.html";
    const string ExitPage = "about:blank";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    readonly WebView2 view = new WebView2();
    CoreWebView2 browser;
    bool ready, allowClose;
    bool exportingWavs, closeAfterExport;
    readonly WavBatch.Transfer wavs = new WavBatch.Transfer();
    readonly Timer packetTimeout = new Timer { Interval = 90000 };
    double dpi;

    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var window = new ForgeWindow()) Application.Run(window);
    }

    ForgeWindow()
    {
        Text = "MonsterForge Studio";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(16, 22, 25);
        AutoScaleMode = AutoScaleMode.None;
        StartPosition = FormStartPosition.Manual;
        using (var graphics = Graphics.FromHwnd(IntPtr.Zero)) dpi = graphics.DpiX / 96.0;
        Rectangle work = Screen.FromPoint(Cursor.Position).WorkingArea;
        MinimumSize = new Size(Math.Min(work.Width, (int)(1040 * dpi)),
                               Math.Min(work.Height, (int)(700 * dpi)));
        int w = Math.Min(work.Width, (int)(1440 * dpi));
        int h = Math.Min(work.Height, (int)(920 * dpi));
        Bounds = new Rectangle(work.Left + (work.Width - w) / 2, work.Top + (work.Height - h) / 2, w, h);
        if (w == work.Width || h == work.Height) WindowState = FormWindowState.Maximized;
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        view.Resize += delegate { FitPage(); };
        packetTimeout.Tick += delegate {
            packetTimeout.Stop();
            if (!exportingWavs) wavs.Clear();
        };
        FormClosed += delegate { packetTimeout.Dispose(); wavs.Dispose(); };
#if SELFTEST
        WindowState = FormWindowState.Normal;
        ShowInTaskbar = false;
        Opacity = 0;
        Location = new Point(-16000, -16000);
#endif
    }

    void FitPage()
    {
        if (browser == null || view.Width <= 0 || view.Height <= 0) return;
        double scale = Math.Min(view.Width / (1040 * dpi), view.Height / (700 * dpi));
        view.ZoomFactor = Math.Max(0.5, Math.Min(scale, 1));
    }

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    void SetWindowTheme(bool dark)
    {
        // Only this window. Older Windows versions can ignore the request.
        int enabled = dark ? 1 : 0;
        try {
            if (DwmSetWindowAttribute(Handle, 20, ref enabled, sizeof(int)) != 0)
                DwmSetWindowAttribute(Handle, 19, ref enabled, sizeof(int));
        } catch (DllNotFoundException) { }
          catch (EntryPointNotFoundException) { }
    }

    protected override async void OnShown(EventArgs args)
    {
        base.OnShown(args);
        SetWindowTheme(true);
        try {
            if (!File.Exists(Path.Combine(Root, "index.html")))
                throw new FileNotFoundException("Поместите index.html рядом с MonsterForge.exe.");
#if SELFTEST
            string profile = Path.Combine(Root, "TestProfile");
#else
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                          "MonsterForge", "WebView2");
#endif
            var environment = await CoreWebView2Environment.CreateAsync(null, profile);
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;
            browser = view.CoreWebView2;
            browser.Settings.AreBrowserAcceleratorKeysEnabled = false;
            browser.Settings.AreDefaultContextMenusEnabled = false;
            browser.Settings.AreHostObjectsAllowed = false;
            browser.Settings.IsStatusBarEnabled = false;
            browser.Settings.IsZoomControlEnabled = false;
            // Stable origin for localStorage. Only the single bundled page is served.
            browser.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            browser.WebResourceRequested += delegate(object sender, CoreWebView2WebResourceRequestedEventArgs e) {
                string url = e.Request.Uri;
                if (url == Home) {
                    try {
                        e.Response = environment.CreateWebResourceResponse(
                            new MemoryStream(File.ReadAllBytes(Path.Combine(Root, "index.html"))),
                            200, "OK", "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
                        return;
                    } catch (IOException) { }
                      catch (UnauthorizedAccessException) { }
                }
                if (url.StartsWith("https:") || url.StartsWith("http:") || url.StartsWith("file:"))
                    e.Response = environment.CreateWebResourceResponse(null, 404, "Not Found", "");
            };
            browser.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e) {
                e.Handled = true;
            };
            browser.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) {
                if (e.Uri != Home && e.Uri != ExitPage && !e.Uri.StartsWith("blob:"))
                    e.Cancel = true;
            };
            browser.NavigationCompleted += Navigated;
            browser.DownloadStarting += Download;
            browser.WebMessageReceived += ReceiveMessage;
            await browser.AddScriptToExecuteOnDocumentCreatedAsync(
                "if(window===window.top && location.href==='https://monsterforge.invalid/index.html')" +
                "{window.forgeBatchAvailable=true;window.forgeBatchStream=true;}");
            if (IsDisposed) return;
            // Several exports may follow one another. Each still goes through AskPath.
            browser.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs e) {
                if (e.PermissionKind == CoreWebView2PermissionKind.MultipleAutomaticDownloads &&
                    e.Uri.StartsWith("https://monsterforge.invalid/", StringComparison.OrdinalIgnoreCase)) {
                    e.SavesInProfile = false;
                    e.State = CoreWebView2PermissionState.Allow;
                }
            };
            browser.WindowCloseRequested += delegate { Finish(); };
            browser.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs e) {
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    ready = false;
            };
#if SELFTEST
            SetUpTest();
#endif
            FitPage();
            browser.Navigate(Home);
            view.Focus();
        } catch (Exception ex) {
            if (IsDisposed) return;
            Fail("Не удалось открыть приложение. Проверьте комплект файлов и наличие Microsoft Edge WebView2 Runtime.\n\n" + ex.Message);
        }
    }

    void Navigated(object sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        if (ready && e.IsSuccess && browser.Source == ExitPage) {
            Finish();
            return;
        }
        if (!ready && (!e.IsSuccess || e.HttpStatusCode >= 400)) {
            Fail("Не удалось прочитать index.html. Проверьте комплект файлов.");
            return;
        }
        ready = true;
    }

    void Fail(string message)
    {
#if SELFTEST
        Log(message);
#else
        MessageBox.Show(this, message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
#endif
        Finish();
    }

    void Finish()
    {
        if (IsDisposed || allowClose) return;
        allowClose = true;
        BeginInvoke(new Action(Close));
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        // Disposing the controller directly would skip window.beforeunload.
        if (exportingWavs && e.CloseReason == CloseReason.UserClosing) {
            e.Cancel = true;
            closeAfterExport = true;
        } else if (ready && !allowClose && e.CloseReason == CloseReason.UserClosing) {
            e.Cancel = true;
            // Cancel in a beforeunload dialog need not raise NavigationCompleted.
            // Let every close request try again until ExitPage actually loads.
            try { browser.Navigate(ExitPage); }
            catch (InvalidOperationException) { e.Cancel = false; }
        }
        base.OnFormClosing(e);
    }

    void ReceiveMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (e.Source != Home || browser.Source != Home || allowClose) return;
        string json;
        try { json = e.TryGetWebMessageAsString(); }
        catch (ArgumentException) { return; }
        if (json == "forge-theme:dark" || json == "forge-theme:light") {
            SetWindowTheme(json == "forge-theme:dark");
            return;
        }
        if (String.IsNullOrWhiteSpace(json) || !json.TrimStart().StartsWith("{")) return;
        BeginInvoke(new Action(delegate { ExportWavs(json); }));
    }

    async void ExportWavs(string json)
    {
        if (IsDisposed || allowClose || browser.Source != Home) return;
        if (exportingWavs) {
            NotifyWavs("error", 0, "", "Дождитесь окончания предыдущего экспорта.");
            return;
        }
        exportingWavs = true;
        packetTimeout.Stop();
        bool more = false;
        int count = 0;
        string folder = "", status = "error", error = null;
        try {
            // Validate and stage one packet at a time outside the UI thread.
            var clips = await Task.Run(() => wavs.Receive(json));
            if (clips == null || IsDisposed || browser.Source != Home) return;
            if (clips.Length == 0) {
                more = true;
            } else {
                folder = ChooseWavFolder();
                if (String.IsNullOrEmpty(folder)) {
                    status = "cancelled";
                } else {
                    await Task.Run(delegate {
                        foreach (var clip in clips) {
                            WavBatch.Save(folder, clip);
                            count++;
                        }
                    });
                    status = "saved";
                }
            }
        } catch (InvalidDataException ex) {
            error = ex.Message;
        } catch (PathTooLongException) {
            error = "Слишком длинный путь. Выберите другую папку.";
        } catch (UnauthorizedAccessException) {
            error = "Нет доступа к выбранной папке.";
        } catch (IOException) {
            error = "Не удалось записать WAV. Проверьте свободное место и доступ к папке.";
        } catch (Exception) {
            error = "Не удалось обработать пакет WAV.";
        } finally {
            exportingWavs = false;
            if (!more) wavs.Clear();
            if (closeAfterExport && !IsDisposed) {
                closeAfterExport = false;
                BeginInvoke(new Action(Close));
            }
        }
        if (more) {
            if (IsDisposed || allowClose || browser.Source != Home) { wavs.Clear(); return; }
            packetTimeout.Start();
            try {
                await browser.ExecuteScriptAsync("window.dispatchEvent(new CustomEvent('forge-wav-next',{detail:{index:" +
                    wavs.Next + "}}))");
            } catch (InvalidOperationException) {
                // A renderer that closed while acknowledging a packet cannot
                // send the next one. Its uncommitted files expire on timeout.
            }
        } else NotifyWavs(status, count, folder ?? "", error);
    }

    string ChooseWavFolder()
    {
#if SELFTEST
        string path = Path.Combine(Root, "BatchWav");
        Directory.CreateDirectory(path);
        return path;
#else
        using (var dialog = new FolderBrowserDialog()) {
            dialog.Description = "Выберите папку для всех звуков WAV";
            dialog.ShowNewFolderButton = true;
            return dialog.ShowDialog(this) == DialogResult.OK ? dialog.SelectedPath : "";
        }
#endif
    }

    void NotifyWavs(string status, int count, string folder, string error)
    {
        if (IsDisposed || browser.Source != Home || allowClose) return;
        object detail = error == null ? (object)new { status, count, folder } : new { status, count, folder, error };
        string data = new JavaScriptSerializer().Serialize(detail);
#if SELFTEST
        Log("BATCH " + data);
#endif
        browser.ExecuteScriptAsync("window.dispatchEvent(new CustomEvent('forge-wavs',{detail:" + data + "}))");
    }

    void Download(object sender, CoreWebView2DownloadStartingEventArgs e)
    {
        var deferral = e.GetDeferral();
        e.Handled = true;
        // Leave the WebView2 callback before running the native dialog's message loop.
        BeginInvoke(new Action(delegate {
            string name = "";
            string ext = "";
            bool accepted = false;
            string status = "error";
            try {
                name = Path.GetFileName(e.ResultFilePath);
                ext = Path.GetExtension(name).ToLowerInvariant();
                if (ext != ".forge" && ext != ".wav" ) return;
                string target = AskPath(name, ext);
                if (target == null) { status = "cancelled"; return; }
                name = Path.GetFileName(target);
                e.ResultFilePath = target;
                var operation = e.DownloadOperation;
                EventHandler<object> changed = null;
                changed = delegate {
                    if (operation.State == CoreWebView2DownloadState.InProgress) return;
                    operation.StateChanged -= changed;
                    string result = operation.State == CoreWebView2DownloadState.Completed ? "saved" :
                        operation.InterruptReason == CoreWebView2DownloadInterruptReason.UserCanceled ? "cancelled" : "error";
                    Notify(ext, result, name);
                };
                operation.StateChanged += changed;
                accepted = true;
            } catch (Exception) {
                status = "error";
            } finally {
                if (!accepted) e.Cancel = true;
                deferral.Complete();
                if (!accepted) Notify(ext, status, name);
            }
        }));
    }

    string AskPath(string name, string ext)
    {
#if SELFTEST
        return TestPath(name, ext);
#else
        string kind = ext == ".forge" ? "Проект MonsterForge" : "Аудио WAV";
        using (var dialog = new SaveFileDialog()) {
            dialog.Title = "Сохранить как";
            dialog.DefaultExt = ext.Substring(1);
            dialog.Filter = kind + " (*" + ext + ")|*" + ext;
            dialog.AddExtension = dialog.OverwritePrompt = dialog.RestoreDirectory = true;
            dialog.FileName = name;
            dialog.FileOk += delegate(object source, System.ComponentModel.CancelEventArgs args) {
                if (!String.Equals(Path.GetExtension(dialog.FileName), ext, StringComparison.OrdinalIgnoreCase)) {
                    args.Cancel = true;
                    MessageBox.Show(this, "Укажите расширение " + ext, Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
            };
            return dialog.ShowDialog(this) == DialogResult.OK ? dialog.FileName : null;
        }
#endif
    }

    void Notify(string ext, string status, string name)
    {
        if (IsDisposed || !ready) return;
        string data = new JavaScriptSerializer().Serialize(new { extension = ext, status = status, name = name });
        browser.ExecuteScriptAsync("window.dispatchEvent(new CustomEvent('forge-download',{detail:" + data + "}))");
    }
}
