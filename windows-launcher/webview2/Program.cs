using System.Diagnostics;
using System.Net.Http;
using Microsoft.Web.WebView2.WinForms;

namespace SmartSuite.WebView;

static class Program
{
    const int Port = 8787;
    const string HealthUrl = "http://127.0.0.1:8787/api/health";
    const string AppUrl = "http://127.0.0.1:8787/suite.html";

    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();

        var repoRoot = FindRepoRoot();
        EnsureServer(repoRoot);

        var form = new Form
        {
            Text = "سامانه هوشمند — Smart Suite",
            Width = 1280,
            Height = 800,
            StartPosition = FormStartPosition.CenterScreen
        };

        var web = new WebView2 { Dock = DockStyle.Fill };
        form.Controls.Add(web);
        form.Shown += async (_, _) =>
        {
            await web.EnsureCoreWebView2Async(null);
            web.CoreWebView2.Navigate(AppUrl);
        };

        Application.Run(form);
    }

    static string FindRepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null)
        {
            var server = Path.Combine(dir.FullName, "server", "START.bat");
            if (File.Exists(server)) return dir.FullName;
            // running from windows-launcher/webview2/bin/...
            var up = Path.Combine(dir.FullName, "..", "..", "..", "..", "..", "server", "START.bat");
            var full = Path.GetFullPath(up);
            if (File.Exists(full))
                return Path.GetFullPath(Path.Combine(full, "..", ".."));
            dir = dir.Parent;
        }
        return Directory.GetCurrentDirectory();
    }

    static void EnsureServer(string repoRoot)
    {
        if (IsHealthy()) return;

        var startBat = Path.Combine(repoRoot, "server", "START.bat");
        if (!File.Exists(startBat))
            throw new FileNotFoundException("server/START.bat not found", startBat);

        Process.Start(new ProcessStartInfo
        {
            FileName = startBat,
            WorkingDirectory = Path.Combine(repoRoot, "server"),
            UseShellExecute = true
        });

        for (var i = 0; i < 30; i++)
        {
            Thread.Sleep(1000);
            if (IsHealthy()) return;
        }

        throw new InvalidOperationException("Server did not become healthy on port " + Port);
    }

    static bool IsHealthy()
    {
        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
            var json = http.GetStringAsync(HealthUrl).GetAwaiter().GetResult();
            return json.Contains("\"ok\":true") || json.Contains("\"ok\": true");
        }
        catch
        {
            return false;
        }
    }
}
