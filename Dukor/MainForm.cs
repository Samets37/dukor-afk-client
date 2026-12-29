using System.Drawing.Drawing2D;
using System.Text;
using System.Windows.Forms;

namespace DukorAfkClient;

internal sealed class MainForm : Form
{
    private static readonly Color Bg = Color.FromArgb(11, 10, 15);
    private static readonly Color Side = Color.FromArgb(22, 20, 29);
    private static readonly Color Card = Color.FromArgb(29, 27, 36);
    private static readonly Color Card2 = Color.FromArgb(39, 36, 48);
    private static readonly Color Purple = Color.FromArgb(143, 87, 231);
    private static readonly Color PurpleHot = Color.FromArgb(170, 124, 250);
    private static readonly Color White = Color.FromArgb(244, 241, 249);
    private static readonly Color Muted = Color.FromArgb(157, 150, 169);
    private static readonly Color Green = Color.FromArgb(80, 214, 153);
    private static readonly Color Red = Color.FromArgb(226, 87, 111);

    private readonly List<BotProfile> _profiles = Storage.LoadProfiles();
    private readonly Dictionary<string, MinecraftBot> _bots = new();
    private readonly Dictionary<string, List<string>> _logs = new();
    private readonly Dictionary<string, Label> _accountStates = new();
    private readonly Dictionary<string, Label> _accountDots = new();
    private readonly System.Windows.Forms.Timer _timer = new() { Interval = 650 };
    private readonly DukorSettings _settings = Storage.LoadSettings();
    private readonly BackgroundPanel _background = new() { Dock = DockStyle.Fill };
    private string? _selectedId;
    private string _activePage = "chat";
    private CancellationTokenSource? _scriptToken;
    private bool _closing;

    private FlowLayoutPanel _accountList = null!;
    private Label _accountCount = null!;
    private Label _selectedName = null!;
    private Label _selectedSub = null!;
    private Label _selectedState = null!;
    private Label _selectedDot = null!;
    private Button _connect = null!;
    private Button _delete = null!;
    private Button _allConnect = null!;
    private TextBox _target = null!;
    private CheckBox _autoHome = null!;
    private RichTextBox _chat = null!;
    private TextBox _chatInput = null!;
    private FlowLayoutPanel _inventory = null!;
    private TextBox _script = null!;
    private Label _statStatus = null!;
    private Label _statPosition = null!;
    private Label _statPackets = null!;
    private Label _statBytes = null!;
    private Label _statUptime = null!;
    private Label _footer = null!;
    private readonly Dictionary<string, Panel> _pages = new();
    private readonly Dictionary<string, Button> _pageButtons = new();

    private BotProfile? Selected => _selectedId is null ? null : _profiles.FirstOrDefault(p => p.Id == _selectedId);
    private MinecraftBot? Bot => _selectedId is not null && _bots.TryGetValue(_selectedId, out var b) ? b : null;

    public MainForm()
    {
        Text = "DUKOR AFK Client";
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(1030, 650);
        Size = new Size(1240, 780);
        BackColor = Bg;
        ForeColor = White;
        Font = new Font("Segoe UI", 9F);
        DoubleBuffered = true;
        AutoScaleMode = AutoScaleMode.Dpi;

        _background.SetImage(_settings.BackgroundPath, _settings.Overlay);
        Controls.Add(_background);
        BuildInterface();
        BuildAccountCards();
        SelectAccount(_profiles.FirstOrDefault()?.Id);
        SelectPage("chat");
        _timer.Tick += (_, _) => RefreshLiveState();
        _timer.Start();
        FormClosing += ClosingForm;
    }

    private void BuildInterface()
    {
        var shell = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(14), ColumnCount = 2, RowCount = 1, BackColor = Color.Transparent };
        shell.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 270));
        shell.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        _background.Controls.Add(shell);
        shell.Controls.Add(BuildAccountPanel(), 0, 0);
        shell.Controls.Add(BuildWorkspace(), 1, 0);
    }

    private Control BuildAccountPanel()
    {
        var panel = new Panel { Dock = DockStyle.Fill, BackColor = Side, Padding = new Padding(13) };
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 5, BackColor = Side };
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 55));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 48));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 46));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 60));
        panel.Controls.Add(layout);

        var head = new Panel { Dock = DockStyle.Fill, BackColor = Side };
        var logo = new LogoMark { Location = new Point(2, 7), Size = new Size(35, 35), BackColor = Side };
        var name = new Label { Text = "DUKOR", ForeColor = White, Font = new Font("Segoe UI Semibold", 16, FontStyle.Bold), AutoSize = true, Location = new Point(48, 6) };
        var sub = new Label { Text = "AFK CLIENT", ForeColor = PurpleHot, Font = new Font("Segoe UI", 7.5F, FontStyle.Bold), AutoSize = true, Location = new Point(50, 31) };
        var gear = SmallButton("⚙", Card2, 35);
        gear.Anchor = AnchorStyles.Top | AnchorStyles.Right;
        gear.Location = new Point(202, 6);
        gear.Click += (_, _) => ShowSettings();
        head.Resize += (_, _) => gear.Left = head.ClientSize.Width - gear.Width;
        head.Controls.AddRange(new Control[] { logo, name, sub, gear });
        layout.Controls.Add(head, 0, 0);

        _accountList = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, AutoScroll = true, BackColor = Side, Padding = new Padding(0, 8, 3, 8), Margin = Padding.Empty };
        layout.Controls.Add(_accountList, 0, 1);

        var add = PrimaryButton("＋  Yeni Hesap Ekle");
        add.Dock = DockStyle.Fill;
        add.Margin = new Padding(0, 6, 0, 4);
        add.Click += (_, _) => AddAccount();
        layout.Controls.Add(add, 0, 2);

        _allConnect = SecondaryButton("⇥  Tüm Hesaplara Gir");
        _allConnect.Dock = DockStyle.Fill;
        _allConnect.Margin = new Padding(0, 4, 0, 4);
        _allConnect.Click += async (_, _) => await ConnectAll();
        layout.Controls.Add(_allConnect, 0, 3);

        var footer = new Panel { Dock = DockStyle.Fill, BackColor = Side };
        var line = new Panel { Dock = DockStyle.Top, Height = 1, BackColor = Color.FromArgb(61, 56, 70) };
        var version = new Label { Text = "DUKOR  •  v1.0.0", ForeColor = Muted, AutoSize = true, Location = new Point(0, 17), Font = new Font("Segoe UI", 8F) };
        var edition = new Label { Text = "JAVA 1.8.9  •  OFFLINE TEST", ForeColor = PurpleHot, AutoSize = true, Location = new Point(0, 36), Font = new Font("Segoe UI", 7.5F, FontStyle.Bold) };
        footer.Controls.AddRange(new Control[] { line, version, edition });
        layout.Controls.Add(footer, 0, 4);
        return panel;
    }

    private Control BuildWorkspace()
    {
        var panel = new Panel { Dock = DockStyle.Fill, BackColor = Color.Transparent, Padding = new Padding(14, 0, 0, 0) };
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 5, BackColor = Color.Transparent };
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 82));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 56));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 43));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
        panel.Controls.Add(layout);
        layout.Controls.Add(BuildSelectedAccount(), 0, 0);
        layout.Controls.Add(BuildQuickActions(), 0, 1);
        layout.Controls.Add(BuildNavigation(), 0, 2);
        layout.Controls.Add(BuildPageHost(), 0, 3);
        var foot = new Panel { Dock = DockStyle.Fill, BackColor = Color.Transparent };
        _footer = new Label { Text = "●  BEKLENİYOR  •  Henüz bağlantı yok", ForeColor = Muted, AutoSize = true, Location = new Point(2, 5), Font = new Font("Segoe UI", 8F) };
        foot.Controls.Add(_footer);
        layout.Controls.Add(foot, 0, 4);
        return panel;
    }

    private Control BuildSelectedAccount()
    {
        var card = new Panel { Dock = DockStyle.Fill, BackColor = Card, Padding = new Padding(14, 10, 14, 10) };
        var avatar = new LogoMark { Location = new Point(1, 8), Size = new Size(47, 47), BackColor = Color.FromArgb(49, 39, 66) };
        _selectedName = new Label { Text = "Hesap seçilmedi", ForeColor = White, AutoSize = true, Font = new Font("Segoe UI Semibold", 12, FontStyle.Bold), Location = new Point(61, 7) };
        _selectedDot = new Label { Text = "●", ForeColor = Muted, AutoSize = true, Font = new Font("Segoe UI", 8F), Location = new Point(62, 34) };
        _selectedState = new Label { Text = "Çevrimdışı", ForeColor = Muted, AutoSize = true, Font = new Font("Segoe UI", 8F), Location = new Point(76, 32) };
        _selectedSub = new Label { Text = "Özel test sunucusu", ForeColor = Muted, AutoSize = true, Font = new Font("Segoe UI", 8F), Location = new Point(61, 52) };
        _delete = SecondaryButton("Sil"); _delete.Size = new Size(70, 34); _delete.Anchor = AnchorStyles.Top | AnchorStyles.Right;
        _delete.Click += async (_, _) => await DeleteSelected();
        _connect = PrimaryButton("➤  Bağlan"); _connect.Size = new Size(108, 34); _connect.Anchor = AnchorStyles.Top | AnchorStyles.Right;
        _connect.Click += async (_, _) => await ToggleConnection();
        card.Controls.AddRange(new Control[] { avatar, _selectedName, _selectedDot, _selectedState, _selectedSub, _delete, _connect });
        card.Resize += (_, _) => { _connect.Location = new Point(card.ClientSize.Width - _connect.Width - 2, 8); _delete.Location = new Point(_connect.Left - _delete.Width - 8, 8); };
        return card;
    }

    private Control BuildQuickActions()
    {
        var bar = new Panel { Dock = DockStyle.Fill, BackColor = Color.Transparent, Padding = new Padding(0, 8, 0, 0) };
        _target = new TextBox { Text = "Oyuncu adı", Location = new Point(2, 8), Width = 126, Height = 30, BackColor = Card, ForeColor = Muted, BorderStyle = BorderStyle.FixedSingle };
        _target.GotFocus += (_, _) => { if (_target.Text == "Oyuncu adı") { _target.Clear(); _target.ForeColor = White; } };
        _target.LostFocus += (_, _) => { if (string.IsNullOrWhiteSpace(_target.Text)) { _target.Text = "Oyuncu adı"; _target.ForeColor = Muted; } };
        var tpa = QuickButton("➤  TPA", 136, 85);
        tpa.Click += async (_, _) => { var who = _target.Text.Trim(); if (who.Length > 0 && who != "Oyuncu adı") await SendCommand("/tpa " + who); else Hint("TPA için oyuncu adı yaz."); };
        var set = QuickButton("⌂  Sethome", 229, 98); set.Click += async (_, _) => await SendCommand("/sethome");
        var home = QuickButton("⌂  Home", 335, 85); home.Click += async (_, _) => await SendCommand("/home");
        _autoHome = new CheckBox { Text = "Oto /home", AutoSize = true, ForeColor = Muted, Location = new Point(438, 16), Font = new Font("Segoe UI", 8F) };
        _autoHome.CheckedChanged += (_, _) => { if (Selected is { } p) { p.AutoHome = _autoHome.Checked; Storage.SaveProfiles(_profiles); } };
        bar.Controls.AddRange(new Control[] { _target, tpa, set, home, _autoHome });
        return bar;
    }

    private Control BuildNavigation()
    {
        var strip = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.LeftToRight, WrapContents = false, BackColor = Color.Transparent, Padding = new Padding(0, 4, 0, 0) };
        AddPageButton(strip, "chat", "☰  Sunucu Sohbeti");
        AddPageButton(strip, "inventory", "▦  Envanter");
        AddPageButton(strip, "script", "⌘  Script");
        AddPageButton(strip, "stats", "⌁  İstatistik");
        return strip;
    }

    private void AddPageButton(FlowLayoutPanel strip, string key, string title)
    {
        var b = new Button { Text = title, Size = new Size(key == "chat" ? 152 : 122, 34), FlatStyle = FlatStyle.Flat, BackColor = Card2, ForeColor = Muted, Font = new Font("Segoe UI Semibold", 8F, FontStyle.Bold), Margin = new Padding(0, 0, 7, 0), Cursor = Cursors.Hand, UseVisualStyleBackColor = false };
        b.FlatAppearance.BorderSize = 0;
        b.Click += (_, _) => SelectPage(key);
        _pageButtons[key] = b;
        strip.Controls.Add(b);
    }

    private Control BuildPageHost()
    {
        var host = new Panel { Dock = DockStyle.Fill, BackColor = Color.Transparent };
        _pages["chat"] = BuildChatPage();
        _pages["inventory"] = BuildInventoryPage();
        _pages["script"] = BuildScriptPage();
        _pages["stats"] = BuildStatsPage();
        foreach (var page in _pages.Values) { page.Dock = DockStyle.Fill; page.Visible = false; host.Controls.Add(page); }
        return host;
    }

    private Panel BuildChatPage()
    {
        var panel = new Panel { Dock = DockStyle.Fill, BackColor = Card, Padding = new Padding(12) };
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 3, BackColor = Card };
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 42));
        panel.Controls.Add(layout);
        layout.Controls.Add(new Label { Text = "Sunucu Sohbeti", ForeColor = White, AutoSize = true, Font = new Font("Segoe UI Semibold", 10, FontStyle.Bold), Padding = new Padding(0, 3, 0, 0) }, 0, 0);
        _chat = new RichTextBox { Dock = DockStyle.Fill, ReadOnly = true, BackColor = Color.FromArgb(8, 8, 11), ForeColor = Color.FromArgb(218, 214, 227), BorderStyle = BorderStyle.FixedSingle, Font = new Font("Consolas", 9.5F), WordWrap = true };
        layout.Controls.Add(_chat, 0, 1);
        var send = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, BackColor = Card, Padding = new Padding(0, 8, 0, 0) };
        send.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100)); send.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 92));
        _chatInput = new TextBox { Dock = DockStyle.Fill, BackColor = Card2, ForeColor = White, BorderStyle = BorderStyle.FixedSingle, PlaceholderText = "Komut (/help) veya mesaj yaz..." };
        _chatInput.KeyDown += async (_, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; await SendChat(); } };
        var button = PrimaryButton("➤  Gönder"); button.Dock = DockStyle.Fill; button.Margin = new Padding(8, 0, 0, 0); button.Click += async (_, _) => await SendChat();
        send.Controls.Add(_chatInput, 0, 0); send.Controls.Add(button, 1, 0); layout.Controls.Add(send, 0, 2);
        return panel;
    }

    private Panel BuildInventoryPage()
    {
        var panel = new Panel { Dock = DockStyle.Fill, BackColor = Card, Padding = new Padding(16) };
        panel.Controls.Add(new Label { Text = "Oyuncu Envanteri", ForeColor = White, Font = new Font("Segoe UI Semibold", 11, FontStyle.Bold), AutoSize = true, Location = new Point(16, 14) });
        panel.Controls.Add(new Label { Text = "Sunucudan alınan 45 envanter slotu", ForeColor = Muted, AutoSize = true, Location = new Point(16, 40) });
        _inventory = new FlowLayoutPanel { Location = new Point(14, 76), Size = new Size(700, 235), WrapContents = true, BackColor = Card, AutoScroll = true };
        for (int i = 0; i < 45; i++)
        {
            var cell = new Label { Text = $"{i + 1}\nBoş", Size = new Size(76, 55), BackColor = Card2, ForeColor = Muted, TextAlign = ContentAlignment.MiddleCenter, Margin = new Padding(4), Font = new Font("Segoe UI", 8F) };
            _inventory.Controls.Add(cell);
        }
        panel.Controls.Add(_inventory);
        return panel;
    }

    private Panel BuildScriptPage()
    {
        var panel = new Panel { Dock = DockStyle.Fill, BackColor = Card, Padding = new Padding(12) };
        var title = new Label { Text = "Script Merkezi", ForeColor = White, AutoSize = true, Location = new Point(14, 12), Font = new Font("Segoe UI Semibold", 11, FontStyle.Bold) };
        var info = new Label { Text = "Komutlar: say, wait, walk, jump, stop", ForeColor = Muted, AutoSize = true, Location = new Point(14, 38) };
        _script = new TextBox { Multiline = true, AcceptsTab = true, ScrollBars = ScrollBars.Both, WordWrap = false, BackColor = Color.FromArgb(8, 8, 11), ForeColor = Color.FromArgb(218, 214, 227), Font = new Font("Consolas", 9.5F), BorderStyle = BorderStyle.FixedSingle, Location = new Point(14, 66), Anchor = AnchorStyles.Top | AnchorStyles.Bottom | AnchorStyles.Left | AnchorStyles.Right, Size = new Size(700, 300), Text = "# DUKOR örnek script\nsay Merhaba!\nwait 2\nwalk stop\n" };
        var run = PrimaryButton("▶  Scripti Başlat"); run.Location = new Point(14, 376); run.Size = new Size(150, 34); run.Anchor = AnchorStyles.Bottom | AnchorStyles.Left;
        run.Click += async (_, _) => await RunScript();
        var stop = SecondaryButton("■  Durdur"); stop.Location = new Point(172, 376); stop.Size = new Size(110, 34); stop.Anchor = AnchorStyles.Bottom | AnchorStyles.Left;
        stop.Click += (_, _) => _scriptToken?.Cancel();
        panel.Controls.AddRange(new Control[] { title, info, _script, run, stop });
        panel.Resize += (_, _) => { _script.Width = Math.Max(260, panel.ClientSize.Width - 28); _script.Height = Math.Max(120, panel.ClientSize.Height - 126); run.Top = panel.ClientSize.Height - 46; stop.Top = run.Top; };
        return panel;
    }

    private Panel BuildStatsPage()
    {
        var panel = new Panel { Dock = DockStyle.Fill, BackColor = Card, Padding = new Padding(18) };
        panel.Controls.Add(new Label { Text = "Bağlantı İstatistikleri", ForeColor = White, Font = new Font("Segoe UI Semibold", 11, FontStyle.Bold), AutoSize = true, Location = new Point(16, 15) });
        AddStat(panel, "Bağlantı", out _statStatus, 64);
        AddStat(panel, "Konum", out _statPosition, 102);
        AddStat(panel, "Alınan paket", out _statPackets, 140);
        AddStat(panel, "Alınan veri", out _statBytes, 178);
        AddStat(panel, "Bağlı kalma", out _statUptime, 216);
        return panel;
    }

    private static void AddStat(Control panel, string caption, out Label value, int y)
    {
        panel.Controls.Add(new Label { Text = caption, ForeColor = Muted, AutoSize = true, Location = new Point(20, y) });
        value = new Label { Text = "—", ForeColor = White, AutoSize = true, Font = new Font("Segoe UI Semibold", 9F, FontStyle.Bold), Location = new Point(210, y) };
        panel.Controls.Add(value);
    }

    private void BuildAccountCards()
    {
        _accountList.SuspendLayout();
        _accountList.Controls.Clear();
        _accountStates.Clear(); _accountDots.Clear();
        _accountCount.Text = $"({_profiles.Count})";
        if (_profiles.Count == 0)
        {
            _accountList.Controls.Add(new Label { Text = "Henüz hesap eklenmedi.\nYeni Hesap Ekle ile\nilk botunu oluştur.", Width = 220, Height = 100, ForeColor = Muted, TextAlign = ContentAlignment.MiddleCenter });
        }
        foreach (var profile in _profiles) AddAccountCard(profile);
        _accountList.ResumeLayout();
    }

    private void AddAccountCard(BotProfile profile)
    {
        var card = new Panel { Width = 220, Height = 64, BackColor = Card, Margin = new Padding(0, 0, 0, 7), Cursor = Cursors.Hand, Tag = profile.Id };
        var avatar = new Label { Text = Initials(profile.Username), Size = new Size(42, 42), Location = new Point(8, 10), BackColor = Color.FromArgb(55, 45, 72), ForeColor = PurpleHot, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI Semibold", 10, FontStyle.Bold) };
        var name = new Label { Text = profile.Username, ForeColor = White, AutoSize = true, Location = new Point(60, 11), Cursor = Cursors.Hand, Font = new Font("Segoe UI Semibold", 9F, FontStyle.Bold) };
        var dot = new Label { Text = "●", ForeColor = Muted, AutoSize = true, Location = new Point(60, 36), Font = new Font("Segoe UI", 7F) };
        var status = new Label { Text = "Çevrimdışı", ForeColor = Muted, AutoSize = true, Location = new Point(72, 34), Cursor = Cursors.Hand, Font = new Font("Segoe UI", 7.5F) };
        _accountStates[profile.Id] = status; _accountDots[profile.Id] = dot;
        void select(object? _, EventArgs __) => SelectAccount(profile.Id);
        card.Click += select; avatar.Click += select; name.Click += select; dot.Click += select; status.Click += select;
        card.Controls.AddRange(new Control[] { avatar, name, dot, status });
        _accountList.Controls.Add(card);
    }

    private void SelectAccount(string? id)
    {
        _selectedId = id;
        var p = Selected;
        if (p is null)
        {
            _selectedName.Text = "Hesap seçilmedi"; _selectedSub.Text = "Yeni hesap ekleyerek başla";
            _selectedState.Text = "Çevrimdışı"; _selectedDot.ForeColor = Muted;
            _connect.Enabled = _delete.Enabled = _autoHome.Enabled = false;
            _chat.Clear();
        }
        else
        {
            var b = Bot;
            _selectedName.Text = p.Username;
            _selectedSub.Text = $"{p.Host}:{p.Port}  •  Offline hesap  •  {MinecraftBot.Version}";
            _selectedState.Text = b?.Status ?? "Çevrimdışı";
            _selectedDot.ForeColor = b?.Connected == true ? Green : Muted;
            _connect.Enabled = _delete.Enabled = _autoHome.Enabled = true;
            _autoHome.Checked = p.AutoHome;
            LoadChat();
        }
        RefreshLiveState();
    }

    private void SelectPage(string key)
    {
        _activePage = key;
        foreach (var (id, page) in _pages) page.Visible = id == key;
        foreach (var (id, button) in _pageButtons)
        {
            button.BackColor = id == key ? Purple : Card2;
            button.ForeColor = id == key ? Color.White : Muted;
        }
        if (key == "inventory") RefreshInventory();
        if (key == "stats") RefreshLiveState();
    }

    private void RefreshLiveState()
    {
        if (_closing) return;
        foreach (var profile in _profiles)
        {
            _bots.TryGetValue(profile.Id, out var bot);
            bool connected = bot?.Connected == true;
            if (_accountStates.TryGetValue(profile.Id, out var state)) state.Text = bot?.Status ?? "Çevrimdışı";
            if (_accountDots.TryGetValue(profile.Id, out var dot)) dot.ForeColor = connected ? Green : Muted;
        }
        _accountCount.Text = $"({_profiles.Count})";
        var selected = Selected;
        var botNow = Bot;
        if (selected is null)
        {
            _footer.Text = "●  BEKLENİYOR  •  Henüz bağlantı yok";
            _footer.ForeColor = Muted;
            _statStatus.Text = "Bağlı değil"; _statPosition.Text = "—"; _statPackets.Text = "0"; _statBytes.Text = "0 B"; _statUptime.Text = "—";
            return;
        }
        _selectedState.Text = botNow?.Status ?? "Çevrimdışı";
        _selectedDot.ForeColor = botNow?.Connected == true ? Green : Muted;
        _connect.Text = botNow?.Connected == true ? "■  Bağlantıyı Kes" : "➤  Bağlan";
        _connect.BackColor = botNow?.Connected == true ? Color.FromArgb(126, 48, 67) : Purple;
        _footer.Text = botNow?.Connected == true ? $"●  BAĞLI  •  {selected.Username}  •  {selected.Address}" : $"●  {(botNow?.Status ?? "BEKLENİYOR").ToUpperInvariant()}  •  {selected.Address}";
        _footer.ForeColor = botNow?.Connected == true ? Green : Muted;
        _statStatus.Text = botNow?.Status ?? "Bağlı değil";
        _statPosition.Text = botNow?.Position ?? "—";
        _statPackets.Text = botNow?.Packets.ToString("N0") ?? "0";
        _statBytes.Text = FormatBytes(botNow?.Bytes ?? 0);
        _statUptime.Text = botNow?.ConnectedAt is DateTime since ? (DateTime.UtcNow - since).ToString(@"hh\:mm\:ss") : "—";
    }

    private void RefreshInventory()
    {
        var bot = Bot;
        var items = bot?.Inventory;
        for (int i = 0; i < _inventory.Controls.Count; i++)
        {
            var cell = (Label)_inventory.Controls[i];
            if (items is null || i >= items.Count || items[i].Empty)
            {
                cell.Text = $"{i + 1}\nBoş"; cell.BackColor = Card2; cell.ForeColor = Muted;
            }
            else
            {
                cell.Text = $"{i + 1}\nID {items[i].Id} ×{items[i].Count}"; cell.BackColor = Color.FromArgb(67, 48, 96); cell.ForeColor = White;
            }
        }
    }

    private void AppendLog(string profileId, string line)
    {
        if (_closing || IsDisposed) return;
        if (InvokeRequired) { try { BeginInvoke(new Action(() => AppendLog(profileId, line))); } catch { } return; }
        if (!_logs.TryGetValue(profileId, out var list)) _logs[profileId] = list = new List<string>();
        lock (list) { list.Add(line); if (list.Count > 700) list.RemoveRange(0, list.Count - 700); }
        if (_selectedId != profileId || _activePage != "chat") return;
        _chat.AppendText(line + Environment.NewLine);
        if (_chat.TextLength > 100000) _chat.Text = _chat.Text[^80000..];
        _chat.SelectionStart = _chat.TextLength; _chat.ScrollToCaret();
    }

    private void LoadChat()
    {
        _chat.Clear();
        if (_selectedId is not null && _logs.TryGetValue(_selectedId, out var lines))
        {
            string[] copy; lock (lines) copy = lines.ToArray();
            if (copy.Length > 0) _chat.Text = string.Join(Environment.NewLine, copy) + Environment.NewLine;
        }
        _chat.SelectionStart = _chat.TextLength; _chat.ScrollToCaret();
    }

    private async Task SendChat()
    {
        string message = _chatInput.Text.Trim();
        if (message.Length == 0) return;
        if (Bot is not { Connected: true } bot) { Hint("Önce seçili botu sunucuya bağla."); return; }
        try { await bot.SendChatAsync(message); _chatInput.Clear(); }
        catch (Exception ex) { Hint("Mesaj gönderilemedi: " + ex.Message); }
    }

    private async Task SendCommand(string command)
    {
        if (Bot is not { Connected: true } bot) { Hint("Bu işlem için bot sunucuya bağlı olmalı."); return; }
        try { await bot.SendChatAsync(command); }
        catch (Exception ex) { Hint("Komut gönderilemedi: " + ex.Message); }
    }

    private async Task ToggleConnection()
    {
        if (Selected is not { } profile) return;
        if (Bot is { Connected: true } bot) await bot.StopAsync();
        else await StartBot(profile);
        RefreshLiveState();
    }

    private async Task StartBot(BotProfile profile)
    {
        if (_bots.TryGetValue(profile.Id, out var old))
        {
            if (old.Connected || old.Status is "Bağlanıyor" or "Yeniden bağlanıyor") return;
            try { await old.DisposeAsync(); } catch { }
            _bots.Remove(profile.Id);
        }
        var bot = new MinecraftBot(profile);
        _bots[profile.Id] = bot;
        bot.LogReceived += line => AppendLog(profile.Id, line);
        bool wasConnected = false;
        bot.Changed += () =>
        {
            bool connected = bot.Connected;
            if (connected && !wasConnected && profile.AutoHome) _ = bot.SendChatAsync("/home");
            wasConnected = connected;
            if (!_closing && IsHandleCreated) try { BeginInvoke(new Action(RefreshLiveState)); } catch { }
        };
        bot.Start();
        AppendLog(profile.Id, $"[{profile.Username}] bağlantı başlatıldı: {profile.Address}");
        RefreshLiveState();
    }

    private async Task ConnectAll()
    {
        if (_profiles.Count == 0) { Hint("Önce Yeni Hesap Ekle ile hesap oluştur."); return; }
        _allConnect.Enabled = false;
        try { foreach (var p in _profiles.ToArray()) await StartBot(p); }
        finally { _allConnect.Enabled = true; RefreshLiveState(); }
    }

    private async Task DeleteSelected()
    {
        var p = Selected;
        if (p is null) return;
        if (MessageBox.Show(this, $"{p.Username} hesabını silmek istiyor musun?", "Hesabı sil", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        if (_bots.TryGetValue(p.Id, out var bot)) { try { await bot.DisposeAsync(); } catch { } _bots.Remove(p.Id); }
        _profiles.RemoveAll(x => x.Id == p.Id);
        _logs.Remove(p.Id);
        Storage.SaveProfiles(_profiles);
        BuildAccountCards();
        SelectAccount(_profiles.FirstOrDefault()?.Id);
    }

    private void AddAccount()
    {
        using var dialog = new Form { Text = "Yeni offline test hesabı", StartPosition = FormStartPosition.CenterParent, FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false, ClientSize = new Size(390, 390), BackColor = Side, ForeColor = White, Font = Font };
        var title = new Label { Text = "Yeni bot hesabı", ForeColor = White, Font = new Font("Segoe UI Semibold", 13, FontStyle.Bold), AutoSize = true, Location = new Point(22, 18) };
        var user = Field(dialog, "Oyuncu adı", "DukorBot", 65);
        var host = Field(dialog, "Sunucu adresi", "127.0.0.1", 130);
        var port = Field(dialog, "Port", "25565", 195);
        var reconnect = new CheckBox { Text = "Bağlantı koparsa yeniden bağlan", Checked = true, ForeColor = Muted, AutoSize = true, Location = new Point(24, 265) };
        var auto = new CheckBox { Text = "Bağlanınca /home gönder", ForeColor = Muted, AutoSize = true, Location = new Point(24, 292) };
        var cancel = SecondaryButton("İptal"); cancel.Location = new Point(150, 335); cancel.Size = new Size(90, 34); cancel.Click += (_, _) => dialog.DialogResult = DialogResult.Cancel;
        var save = PrimaryButton("Hesabı Ekle"); save.Location = new Point(248, 335); save.Size = new Size(118, 34);
        save.Click += (_, _) =>
        {
            string username = user.Text.Trim(), address = host.Text.Trim();
            if (!System.Text.RegularExpressions.Regex.IsMatch(username, "^[A-Za-z0-9_]{1,16}$")) { Hint("Oyuncu adı 1-16 karakter, harf/rakam/_ olmalı."); return; }
            if (address.Length is < 1 or > 253 || address.Any(char.IsWhiteSpace)) { Hint("Sunucu adresi geçersiz."); return; }
            if (!int.TryParse(port.Text, out int portNo) || portNo is < 1 or > 65535) { Hint("Port 1-65535 arasında olmalı."); return; }
            dialog.Tag = new BotProfile { Username = username, Host = address, Port = portNo, AutoReconnect = reconnect.Checked, AutoHome = auto.Checked };
            dialog.DialogResult = DialogResult.OK;
        };
        dialog.Controls.AddRange(new Control[] { title, reconnect, auto, cancel, save });
        dialog.AcceptButton = save; dialog.CancelButton = cancel;
        if (dialog.ShowDialog(this) == DialogResult.OK && dialog.Tag is BotProfile created)
        {
            _profiles.Add(created); Storage.SaveProfiles(_profiles); BuildAccountCards(); SelectAccount(created.Id);
        }
    }

    private static TextBox Field(Form parent, string title, string value, int y)
    {
        parent.Controls.Add(new Label { Text = title, ForeColor = Muted, AutoSize = true, Location = new Point(24, y) });
        var input = new TextBox { Text = value, Location = new Point(24, y + 22), Size = new Size(340, 28), BackColor = Card2, ForeColor = White, BorderStyle = BorderStyle.FixedSingle };
        parent.Controls.Add(input); return input;
    }

    private void ShowSettings()
    {
        using var dialog = new Form { Text = "DUKOR Görünüm Ayarları", StartPosition = FormStartPosition.CenterParent, FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false, ClientSize = new Size(520, 350), BackColor = Side, ForeColor = White, Font = Font };
        var title = new Label { Text = "Arka plan ve görünüm", ForeColor = White, AutoSize = true, Font = new Font("Segoe UI Semibold", 13, FontStyle.Bold), Location = new Point(20, 18) };
        var preview = new Panel { Location = new Point(20, 58), Size = new Size(480, 165), BackColor = Bg, BorderStyle = BorderStyle.FixedSingle };
        if (!string.IsNullOrWhiteSpace(_settings.BackgroundPath) && File.Exists(_settings.BackgroundPath))
        {
            try { using var im = Image.FromFile(_settings.BackgroundPath); preview.BackgroundImage = new Bitmap(im); preview.BackgroundImageLayout = ImageLayout.Zoom; } catch { }
        }
        var previewText = new Label { Text = preview.BackgroundImage is null ? "Varsayılan siyah-mor görünüm" : "", Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, ForeColor = Muted };
        preview.Controls.Add(previewText);
        var choose = PrimaryButton("Bilgisayardan resim seç"); choose.Location = new Point(20, 238); choose.Size = new Size(190, 34);
        choose.Click += (_, _) =>
        {
            using var pick = new OpenFileDialog { Title = "DUKOR arka planını seç", Filter = "Resimler|*.png;*.jpg;*.jpeg;*.bmp|Tüm dosyalar|*.*" };
            if (pick.ShowDialog(dialog) != DialogResult.OK) return;
            try
            {
                Directory.CreateDirectory(Storage.BackgroundsPath);
                string ext = Path.GetExtension(pick.FileName).ToLowerInvariant();
                string path = Path.Combine(Storage.BackgroundsPath, "background" + ext);
                File.Copy(pick.FileName, path, true);
                using var im = Image.FromFile(path);
                preview.BackgroundImage?.Dispose(); preview.BackgroundImage = new Bitmap(im); preview.BackgroundImageLayout = ImageLayout.Zoom;
                previewText.Text = ""; _settings.BackgroundPath = path; Storage.SaveSettings(_settings);
                _background.SetImage(path, _settings.Overlay);
            }
            catch (Exception ex) { MessageBox.Show(dialog, "Resim yüklenemedi: " + ex.Message, "DUKOR", MessageBoxButtons.OK, MessageBoxIcon.Error); }
        };
        var reset = SecondaryButton("Varsayılana dön"); reset.Location = new Point(218, 238); reset.Size = new Size(150, 34);
        reset.Click += (_, _) => { _settings.BackgroundPath = null; Storage.SaveSettings(_settings); _background.SetImage(null, _settings.Overlay); preview.BackgroundImage?.Dispose(); preview.BackgroundImage = null; previewText.Text = "Varsayılan siyah-mor görünüm"; };
        var opacityLabel = new Label { Text = "Karartma", AutoSize = true, ForeColor = Muted, Location = new Point(20, 292) };
        var opacity = new TrackBar { Minimum = 30, Maximum = 235, Value = Math.Clamp(_settings.Overlay, 30, 235), TickFrequency = 25, Location = new Point(110, 274), Width = 360, BackColor = Side };
        opacity.Scroll += (_, _) => { _settings.Overlay = opacity.Value; _background.SetImage(_settings.BackgroundPath, _settings.Overlay); Storage.SaveSettings(_settings); };
        dialog.Controls.AddRange(new Control[] { title, preview, choose, reset, opacityLabel, opacity });
        dialog.ShowDialog(this);
    }

    private async Task RunScript()
    {
        if (Bot is not { Connected: true } bot) { Hint("Script çalıştırmak için bot bağlı olmalı."); return; }
        _scriptToken?.Cancel();
        _scriptToken = new CancellationTokenSource();
        string[] lines = _script.Text.Replace("\r", "").Split('\n');
        try
        {
            for (int i = 0; i < lines.Length; i++)
            {
                _scriptToken.Token.ThrowIfCancellationRequested();
                string line = lines[i].Trim();
                if (line.Length == 0 || line.StartsWith('#')) continue;
                string[] parts = line.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries);
                string command = parts[0].ToLowerInvariant();
                string arg = parts.Length > 1 ? parts[1] : "";
                switch (command)
                {
                    case "say": await bot.SendChatAsync(arg); break;
                    case "wait":
                        if (!double.TryParse(arg, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out double seconds) || seconds < 0 || seconds > 3600) throw new FormatException($"Satır {i + 1}: wait 0-3600 saniye olmalı.");
                        await Task.Delay(TimeSpan.FromSeconds(seconds), _scriptToken.Token); break;
                    case "walk":
                        if (arg is not ("forward" or "back" or "left" or "right" or "stop")) throw new FormatException($"Satır {i + 1}: walk forward/back/left/right/stop");
                        bot.SetMovement(arg); break;
                    case "jump": bot.Jump(); break;
                    case "stop": bot.SetMovement("stop"); break;
                    default: throw new FormatException($"Satır {i + 1}: bilinmeyen komut {command}");
                }
                AppendLog(bot.Profile.Id, $"Script: {line}");
            }
            bot.SetMovement("stop"); AppendLog(bot.Profile.Id, "Script tamamlandı.");
        }
        catch (OperationCanceledException) { bot.SetMovement("stop"); AppendLog(bot.Profile.Id, "Script durduruldu."); }
        catch (Exception ex) { bot.SetMovement("stop"); Hint("Script hatası: " + ex.Message); }
    }

    private async void ClosingForm(object? sender, FormClosingEventArgs e)
    {
        if (_closing) return;
        _closing = true; _timer.Stop(); _scriptToken?.Cancel();
        foreach (var bot in _bots.Values) { try { bot.SetMovement("stop"); await bot.DisposeAsync(); } catch { } }
        Storage.SaveProfiles(_profiles);
    }

    private void Hint(string message) => MessageBox.Show(this, message, "DUKOR AFK Client", MessageBoxButtons.OK, MessageBoxIcon.Information);
    private Button PrimaryButton(string text) { var b = new Button { Text = text, Height = 36, Width = 170, FlatStyle = FlatStyle.Flat, BackColor = Purple, ForeColor = Color.White, Font = new Font("Segoe UI Semibold", 8.5F, FontStyle.Bold), Cursor = Cursors.Hand, UseVisualStyleBackColor = false }; b.FlatAppearance.BorderSize = 0; b.FlatAppearance.MouseOverBackColor = PurpleHot; return b; }
    private Button SecondaryButton(string text) { var b = new Button { Text = text, Height = 36, Width = 125, FlatStyle = FlatStyle.Flat, BackColor = Card2, ForeColor = White, Font = new Font("Segoe UI Semibold", 8.5F, FontStyle.Bold), Cursor = Cursors.Hand, UseVisualStyleBackColor = false }; b.FlatAppearance.BorderSize = 0; return b; }
    private Button SmallButton(string text, Color color, int size) { var b = new Button { Text = text, Size = new Size(size, size), FlatStyle = FlatStyle.Flat, BackColor = color, ForeColor = White, Font = new Font("Segoe UI", 12F, FontStyle.Bold), UseVisualStyleBackColor = false }; b.FlatAppearance.BorderSize = 0; return b; }
    private Button QuickButton(string text, int x, int width) { var b = SecondaryButton(text); b.Location = new Point(x, 7); b.Size = new Size(width, 32); return b; }
    private static string Initials(string s) => s.Length > 1 ? s[..2].ToUpperInvariant() : s.ToUpperInvariant();
    private static string FormatBytes(long value) => value switch { < 1024 => $"{value} B", < 1048576 => $"{value / 1024d:0.0} KB", _ => $"{value / 1048576d:0.00} MB" };
}

internal sealed class LogoMark : Control
{
    public LogoMark() { DoubleBuffered = true; }
    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
        float scale = Math.Min((Width - 8) / 52f, (Height - 8) / 46f);
        float ox = (Width - 52 * scale) / 2, oy = (Height - 46 * scale) / 2;
        PointF[] points = { new(ox + 3 * scale, oy + 1 * scale), new(ox + 50 * scale, oy + 38 * scale), new(ox + 10 * scale, oy + 45 * scale) };
        using var pen = new Pen(Color.FromArgb(248, 245, 255), Math.Max(1.5F, 2.1F * scale)) { LineJoin = LineJoin.Round };
        e.Graphics.DrawPolygon(pen, points);
    }
}

internal sealed class BackgroundPanel : Panel
{
    private Image? _image;
    private int _overlay = 180;
    public BackgroundPanel() { DoubleBuffered = true; ResizeRedraw = true; }
    public void SetImage(string? path, int overlay)
    {
        _overlay = Math.Clamp(overlay, 0, 245);
        _image?.Dispose(); _image = null;
        if (!string.IsNullOrWhiteSpace(path) && File.Exists(path)) { try { using var im = Image.FromFile(path); _image = new Bitmap(im); } catch { } }
        Invalidate();
    }
    protected override void OnPaintBackground(PaintEventArgs e)
    {
        var r = ClientRectangle;
        if (_image is null)
        {
            using var b = new LinearGradientBrush(r, Color.FromArgb(34, 23, 53), Color.FromArgb(8, 8, 12), 25);
            e.Graphics.FillRectangle(b, r);
        }
        else
        {
            float scale = Math.Max((float)r.Width / _image.Width, (float)r.Height / _image.Height);
            int w = (int)(_image.Width * scale), h = (int)(_image.Height * scale);
            e.Graphics.DrawImage(_image, new Rectangle((r.Width - w) / 2, (r.Height - h) / 2, w, h));
        }
        using var overlay = new SolidBrush(Color.FromArgb(_overlay, 7, 6, 11));
        e.Graphics.FillRectangle(overlay, r);
    }
}
