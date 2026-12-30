using System;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

internal sealed partial class ForgeWindow
{
    int dialogCount;
    Timer timeout;

    void Log(string text)
    {
        File.AppendAllText(Path.Combine(Root, "selftest.log"), text + "\r\n");
    }

    string TestPath(string name, string ext)
    {
        Log("ASK " + name);
        return name.StartsWith("Отмена") ? null : Path.Combine(Root, name);
    }

    void SetUpTest()
    {
        Log("START " + browser.Environment.BrowserVersionString);
        timeout = new Timer { Interval = 45000 };
        timeout.Tick += delegate { Log("TIMEOUT"); Finish(); };
        timeout.Start();
        browser.Settings.AreDefaultScriptDialogsEnabled = false;
        browser.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs e) {
            Log("PERMISSION " + e.PermissionKind + " " + e.Uri + " " + e.State);
        };
        browser.ScriptDialogOpening += async delegate(object sender, CoreWebView2ScriptDialogOpeningEventArgs e) {
            Log("DIALOG " + e.Kind);
            if (dialogCount++ > 0) e.Accept();
            else {
                await System.Threading.Tasks.Task.Delay(350);
                if (!allowClose && !IsDisposed) Close();
            }
        };
        browser.WebMessageReceived += async delegate(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
            string value;
            try { value = e.TryGetWebMessageAsString(); }
            catch (ArgumentException) { return; }
            if (value.Length > 4096 || value.StartsWith("{")) return;
            Log(value);
            if (value == "next") {
                Log(await browser.CallDevToolsProtocolMethodAsync("Runtime.evaluate",
                    "{\"expression\":\"nextDownload()\",\"userGesture\":true}"));
            }
            if (value == "close") BeginInvoke(new Action(Close));
        };
        browser.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs e) {
            Log("NAV " + browser.Source + " " + e.IsSuccess + " " + e.WebErrorStatus + " " + e.HttpStatusCode);
        };
    }
}
