using System.Text.Json;

namespace DukorAfkClient;

internal sealed class BotProfile
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string Username { get; set; } = "DukorBot";
    public string Host { get; set; } = "127.0.0.1";
    public int Port { get; set; } = 25565;
    public bool AutoReconnect { get; set; } = true;
    public bool AutoHome { get; set; }
    public string Address => $"{Host}:{Port}";
}

internal sealed class InventoryEntry
{
    public short Id { get; set; } = -1;
    public byte Count { get; set; }
    public bool Empty => Id < 0 || Count == 0;
}

internal sealed class DukorSettings
{
    public string? BackgroundPath { get; set; }
    public int Overlay { get; set; } = 180;
}

internal static class Storage
{
    public static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "DUKOR");
    private static readonly JsonSerializerOptions JsonOptions = new() { WriteIndented = true };
    public static string ProfilesPath => Path.Combine(Root, "accounts.json");
    public static string SettingsPath => Path.Combine(Root, "settings.json");
    public static string BackgroundsPath => Path.Combine(Root, "Backgrounds");

    public static List<BotProfile> LoadProfiles()
    {
        try { return File.Exists(ProfilesPath) ? JsonSerializer.Deserialize<List<BotProfile>>(File.ReadAllText(ProfilesPath)) ?? new() : new(); }
        catch { return new(); }
    }

    public static void SaveProfiles(IEnumerable<BotProfile> profiles)
    {
        Directory.CreateDirectory(Root);
        File.WriteAllText(ProfilesPath, JsonSerializer.Serialize(profiles, JsonOptions));
    }

    public static DukorSettings LoadSettings()
    {
        try { return File.Exists(SettingsPath) ? JsonSerializer.Deserialize<DukorSettings>(File.ReadAllText(SettingsPath)) ?? new() : new(); }
        catch { return new(); }
    }

    public static void SaveSettings(DukorSettings settings)
    {
        Directory.CreateDirectory(Root);
        File.WriteAllText(SettingsPath, JsonSerializer.Serialize(settings, JsonOptions));
    }
}
