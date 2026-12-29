using System.IO.Compression;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using System.Buffers.Binary;

namespace DukorAfkClient;

/// <summary>Minimal offline-mode Minecraft Java 1.8.9 client for a private test server.</summary>
internal sealed class MinecraftBot : IAsyncDisposable
{
    public const int Protocol = 47;
    public const string Version = "Java 1.8.9";
    private readonly CancellationTokenSource _life = new();
    private readonly SemaphoreSlim _writeGate = new(1, 1);
    private readonly object _sync = new();
    private TcpClient? _tcp;
    private NetworkStream? _stream;
    private Task? _worker;
    private int _compression = -1;
    private bool _connected, _stopping, _hasPosition, _jump;
    private double _x, _y, _z;
    private float _yaw, _pitch;
    private string _movement = "stop";
    private readonly List<InventoryEntry> _inventory = Enumerable.Range(0, 45).Select(_ => new InventoryEntry()).ToList();

    public BotProfile Profile { get; }
    public string Status { get; private set; } = "Bekliyor";
    public string LastError { get; private set; } = "";
    public bool Connected => _connected;
    public long Packets { get; private set; }
    public long Bytes { get; private set; }
    public DateTime? ConnectedAt { get; private set; }
    public string Position { get { lock (_sync) return _hasPosition ? $"{_x:0.0}, {_y:0.0}, {_z:0.0}" : "—"; } }
    public IReadOnlyList<InventoryEntry> Inventory { get { lock (_sync) return _inventory.Select(x => new InventoryEntry { Id = x.Id, Count = x.Count }).ToArray(); } }
    public event Action<string>? LogReceived;
    public event Action? Changed;

    public MinecraftBot(BotProfile profile) => Profile = profile;

    public void Start()
    {
        if (_worker is null) _worker = Task.Run(() => RunLoopAsync(_life.Token));
    }

    public async Task StopAsync()
    {
        if (_stopping) return;
        _stopping = true;
        _life.Cancel();
        try { _tcp?.Close(); } catch { }
        if (_worker is not null) try { await _worker.WaitAsync(TimeSpan.FromSeconds(3)); } catch { }
        SetStatus("Durduruldu");
    }

    public async ValueTask DisposeAsync()
    {
        await StopAsync();
        _life.Dispose();
        _writeGate.Dispose();
    }

    public async Task SendChatAsync(string text)
    {
        if (!_connected) throw new InvalidOperationException("Bot sunucuya bağlı değil.");
        text = text.Trim();
        if (text.Length == 0) return;
        if (text.Length > 100) text = text[..100];
        await SendPacketAsync(0x01, p => p.String(text), _life.Token);
        Log("[SEN] " + text);
    }

    public void SetMovement(string direction)
    {
        lock (_sync) _movement = direction;
    }

    public void Jump()
    {
        lock (_sync) _jump = true;
    }

    private async Task RunLoopAsync(CancellationToken token)
    {
        do
        {
            try
            {
                LastError = "";
                await ConnectOnceAsync(token);
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { break; }
            catch (Exception ex)
            {
                LastError = ex.Message;
                Log("Bağlantı hatası: " + ex.Message);
            }
            finally
            {
                _connected = false;
                ConnectedAt = null;
                try { _tcp?.Close(); } catch { }
                _tcp = null;
                _stream = null;
                Changed?.Invoke();
            }

            if (token.IsCancellationRequested || _stopping || !Profile.AutoReconnect) break;
            SetStatus("Yeniden bağlanıyor");
            Log("5 saniye sonra tekrar bağlanılacak.");
            try { await Task.Delay(5000, token); } catch (OperationCanceledException) { break; }
        } while (!token.IsCancellationRequested);

        if (!_stopping && !_connected) SetStatus("Bağlantı kesildi");
    }

    private async Task ConnectOnceAsync(CancellationToken token)
    {
        SetStatus("Bağlanıyor");
        Log($"{Profile.Address} adresine bağlanılıyor • {Version} • offline test.");
        _tcp = new TcpClient { NoDelay = true };
        await _tcp.ConnectAsync(Profile.Host, Profile.Port, token);
        _stream = _tcp.GetStream();
        _compression = -1;

        await SendPacketAsync(0x00, p =>
        {
            p.VarInt(Protocol);
            p.String(Profile.Host);
            p.UInt16((ushort)Profile.Port);
            p.VarInt(2);
        }, token);
        await SendPacketAsync(0x00, p => p.String(Profile.Username), token);

        bool loggedIn = false;
        Task? movement = null;
        while (!token.IsCancellationRequested && _stream is not null)
        {
            byte[] frame = await ReadFrameAsync(_stream, token);
            var r = new PacketReader(frame);
            int id = r.VarInt();
            Packets++;
            Bytes += frame.Length;

            if (!loggedIn)
            {
                switch (id)
                {
                    case 0x00:
                        throw new IOException("Sunucu reddetti: " + ChatText(r.String()));
                    case 0x01:
                        throw new IOException("Sunucu Microsoft doğrulaması istedi. Bu sürüm yalnızca offline-mode özel test sunucusunu destekler.");
                    case 0x02:
                        loggedIn = true;
                        _connected = true;
                        ConnectedAt = DateTime.UtcNow;
                        SetStatus("Bağlandı");
                        Log("Minecraft sunucusuna giriş başarılı.");
                        movement = Task.Run(() => MovementLoopAsync(token), token);
                        break;
                    case 0x03:
                        _compression = r.VarInt();
                        Log("Paket sıkıştırması etkin.");
                        break;
                }
                continue;
            }

            switch (id)
            {
                case 0x00:
                    int keepAlive = r.Int32();
                    _ = SendPacketAsync(0x00, p => p.Int32(keepAlive), token);
                    break;
                case 0x02:
                    try { Log(ChatText(r.String())); } catch { }
                    break;
                case 0x08:
                    double px = r.Double(), py = r.Double(), pz = r.Double();
                    float yaw = r.Single(), pitch = r.Single();
                    byte flags = r.Byte();
                    lock (_sync)
                    {
                        _x = (flags & 1) != 0 ? _x + px : px;
                        _y = (flags & 2) != 0 ? _y + py : py;
                        _z = (flags & 4) != 0 ? _z + pz : pz;
                        _yaw = (flags & 8) != 0 ? _yaw + yaw : yaw;
                        _pitch = (flags & 16) != 0 ? _pitch + pitch : pitch;
                        _hasPosition = true;
                        px = _x; py = _y; pz = _z; yaw = _yaw; pitch = _pitch;
                    }
                    await SendPacketAsync(0x06, p => { p.Double(px); p.Double(py); p.Double(pz); p.Single(yaw); p.Single(pitch); p.Byte(1); }, token);
                    Changed?.Invoke();
                    break;
                case 0x30:
                    ReadWindowItems(r);
                    break;
                case 0x2F:
                    ReadSetSlot(r);
                    break;
                case 0x40:
                    throw new IOException("Sunucu bağlantıyı kapattı: " + ChatText(r.String()));
            }
        }
        if (movement is not null) try { await movement; } catch { }
    }

    private void ReadWindowItems(PacketReader r)
    {
        sbyte window = r.SByte();
        short count = r.Int16();
        var items = new List<InventoryEntry>();
        for (int i = 0; i < count; i++) items.Add(ReadSlot(r));
        if (window == 0)
        {
            lock (_sync)
                for (int i = 0; i < Math.Min(items.Count, _inventory.Count); i++) _inventory[i] = items[i];
            Changed?.Invoke();
        }
    }

    private void ReadSetSlot(PacketReader r)
    {
        sbyte window = r.SByte();
        short slot = r.Int16();
        InventoryEntry item = ReadSlot(r);
        if (window == 0 && slot >= 0 && slot < _inventory.Count)
        {
            lock (_sync) _inventory[slot] = item;
            Changed?.Invoke();
        }
    }

    private static InventoryEntry ReadSlot(PacketReader r)
    {
        short id = r.Int16();
        if (id < 0) return new InventoryEntry();
        byte count = r.Byte();
        _ = r.Int16(); // damage
        byte nbt = r.Byte();
        if (nbt != 0)
        {
            _ = r.String16();
            SkipNbt(r, nbt, 0);
        }
        return new InventoryEntry { Id = id, Count = count };
    }

    private static void SkipNbt(PacketReader r, byte type, int depth)
    {
        if (depth > 32) throw new InvalidDataException("NBT iç içe geçme sınırı aşıldı.");
        switch (type)
        {
            case 1: r.Skip(1); break;
            case 2: r.Skip(2); break;
            case 3: case 5: r.Skip(4); break;
            case 4: case 6: r.Skip(8); break;
            case 7: r.Skip(CheckedSize(r.Int32(), 1_000_000)); break;
            case 8: r.Skip(r.UInt16()); break;
            case 9:
                byte element = r.Byte();
                int n = CheckedSize(r.Int32(), 100_000);
                for (int i = 0; i < n; i++) SkipNbt(r, element, depth + 1);
                break;
            case 10:
                while (true)
                {
                    byte child = r.Byte();
                    if (child == 0) break;
                    _ = r.String16();
                    SkipNbt(r, child, depth + 1);
                }
                break;
            case 11: r.Skip(checked(CheckedSize(r.Int32(), 100_000) * 4)); break;
            case 12: r.Skip(checked(CheckedSize(r.Int32(), 100_000) * 8)); break;
            default: throw new InvalidDataException("Bilinmeyen NBT tipi.");
        }
    }

    private static int CheckedSize(int n, int max) => n < 0 || n > max ? throw new InvalidDataException("Geçersiz paket uzunluğu.") : n;

    private async Task MovementLoopAsync(CancellationToken token)
    {
        while (!token.IsCancellationRequested && _connected)
        {
            await Task.Delay(100, token);
            double x, y, z;
            float yaw, pitch;
            string move;
            bool jump;
            lock (_sync)
            {
                if (!_hasPosition) continue;
                x = _x; y = _y; z = _z; yaw = _yaw; pitch = _pitch;
                move = _movement; jump = _jump; _jump = false;
            }

            const double speed = 0.12;
            double rad = yaw * Math.PI / 180.0;
            double fx = -Math.Sin(rad), fz = Math.Cos(rad);
            double rx = Math.Cos(rad), rz = Math.Sin(rad);
            switch (move)
            {
                case "forward": x += fx * speed; z += fz * speed; break;
                case "back": x -= fx * speed; z -= fz * speed; break;
                case "left": x -= rx * speed; z -= rz * speed; break;
                case "right": x += rx * speed; z += rz * speed; break;
            }
            if (jump) y += 0.42;
            if (move == "stop" && !jump) continue;
            lock (_sync) { _x = x; _y = y; _z = z; }
            await SendPacketAsync(0x04, p => { p.Double(x); p.Double(y); p.Double(z); p.Byte(jump ? (byte)0 : (byte)1); }, token);
            if (jump)
            {
                await Task.Delay(180, token);
                y = Math.Max(0, y - 0.42);
                lock (_sync) _y = y;
                await SendPacketAsync(0x04, p => { p.Double(x); p.Double(y); p.Double(z); p.Byte(1); }, token);
            }
            Changed?.Invoke();
        }
    }

    private async Task SendPacketAsync(int id, Action<PacketWriter> payload, CancellationToken token)
    {
        var p = new PacketWriter();
        p.VarInt(id);
        payload(p);
        byte[] body = p.ToArray();
        byte[] packetBody = body;
        if (_compression >= 0)
        {
            var c = new PacketWriter();
            if (body.Length >= _compression)
            {
                using var ms = new MemoryStream();
                using (var z = new ZLibStream(ms, CompressionLevel.Fastest, true)) await z.WriteAsync(body, token);
                c.VarInt(body.Length);
                c.Bytes(ms.ToArray());
            }
            else { c.VarInt(0); c.Bytes(body); }
            packetBody = c.ToArray();
        }
        var frame = new PacketWriter();
        frame.VarInt(packetBody.Length);
        frame.Bytes(packetBody);
        await _writeGate.WaitAsync(token);
        try
        {
            if (_stream is null) throw new IOException("Bağlantı akışı kapalı.");
            await _stream.WriteAsync(frame.ToArray(), token);
            await _stream.FlushAsync(token);
        }
        finally { _writeGate.Release(); }
    }

    private async Task<byte[]> ReadFrameAsync(Stream stream, CancellationToken token)
    {
        int size = await ReadVarIntAsync(stream, token);
        if (size is < 1 or > 2_097_152) throw new InvalidDataException("Minecraft paket boyutu geçersiz.");
        byte[] data = await ReadExactAsync(stream, size, token);
        if (_compression < 0) return data;
        int offset = 0;
        int expected = ReadVarInt(data, ref offset);
        if (expected == 0) return data[offset..];
        if (expected > 2_097_152) throw new InvalidDataException("Sıkıştırılmış paket çok büyük.");
        using var input = new MemoryStream(data, offset, data.Length - offset);
        using var z = new ZLibStream(input, CompressionMode.Decompress);
        using var output = new MemoryStream(expected);
        z.CopyTo(output);
        byte[] result = output.ToArray();
        if (result.Length != expected) throw new InvalidDataException("Paket uzunluğu uyuşmuyor.");
        return result;
    }

    private static async Task<int> ReadVarIntAsync(Stream stream, CancellationToken token)
    {
        int result = 0;
        for (int i = 0; i < 5; i++)
        {
            byte b = (await ReadExactAsync(stream, 1, token))[0];
            result |= (b & 0x7f) << (7 * i);
            if ((b & 0x80) == 0) return result;
        }
        throw new InvalidDataException("VarInt çok uzun.");
    }

    private static int ReadVarInt(byte[] data, ref int offset)
    {
        int result = 0;
        for (int i = 0; i < 5; i++)
        {
            if (offset >= data.Length) throw new EndOfStreamException();
            byte b = data[offset++];
            result |= (b & 0x7f) << (7 * i);
            if ((b & 0x80) == 0) return result;
        }
        throw new InvalidDataException("VarInt çok uzun.");
    }

    private static async Task<byte[]> ReadExactAsync(Stream stream, int length, CancellationToken token)
    {
        byte[] data = new byte[length];
        int offset = 0;
        while (offset < length)
        {
            int n = await stream.ReadAsync(data.AsMemory(offset), token);
            if (n == 0) throw new EndOfStreamException("Sunucu bağlantıyı kapattı.");
            offset += n;
        }
        return data;
    }

    private static string ChatText(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var parts = new List<string>();
            void Walk(JsonElement e)
            {
                if (e.ValueKind == JsonValueKind.Object)
                {
                    if (e.TryGetProperty("text", out var t) && t.ValueKind == JsonValueKind.String) parts.Add(t.GetString()!);
                    if (e.TryGetProperty("extra", out var x) && x.ValueKind == JsonValueKind.Array) foreach (var c in x.EnumerateArray()) Walk(c);
                }
                else if (e.ValueKind == JsonValueKind.Array) foreach (var c in e.EnumerateArray()) Walk(c);
                else if (e.ValueKind == JsonValueKind.String) parts.Add(e.GetString()!);
            }
            Walk(doc.RootElement);
            return string.Concat(parts);
        }
        catch { return json; }
    }

    private void SetStatus(string status)
    {
        Status = status;
        Changed?.Invoke();
    }

    private void Log(string line) => LogReceived?.Invoke($"[{DateTime.Now:HH:mm:ss}] {line}");

    private sealed class PacketWriter
    {
        private readonly MemoryStream _s = new();
        public void Byte(byte v) => _s.WriteByte(v);
        public void Bytes(byte[] v) => _s.Write(v);
        public void VarInt(int value) { uint v = unchecked((uint)value); while ((v & 0xffffff80) != 0) { Byte((byte)((v & 0x7f) | 0x80)); v >>= 7; } Byte((byte)v); }
        public void String(string v) { byte[] b = Encoding.UTF8.GetBytes(v); VarInt(b.Length); Bytes(b); }
        public void UInt16(ushort v) { Span<byte> b = stackalloc byte[2]; BinaryPrimitives.WriteUInt16BigEndian(b, v); _s.Write(b); }
        public void Int32(int v) { Span<byte> b = stackalloc byte[4]; BinaryPrimitives.WriteInt32BigEndian(b, v); _s.Write(b); }
        public void Double(double v) { Span<byte> b = stackalloc byte[8]; BinaryPrimitives.WriteInt64BigEndian(b, BitConverter.DoubleToInt64Bits(v)); _s.Write(b); }
        public void Single(float v) { Span<byte> b = stackalloc byte[4]; BinaryPrimitives.WriteInt32BigEndian(b, BitConverter.SingleToInt32Bits(v)); _s.Write(b); }
        public byte[] ToArray() => _s.ToArray();
    }

    private sealed class PacketReader
    {
        private readonly byte[] _data;
        private int _offset;
        public PacketReader(byte[] data) => _data = data;
        private void Ensure(int n) { if (n < 0 || _offset + n > _data.Length) throw new EndOfStreamException("Paket beklenenden kısa."); }
        public byte Byte() { Ensure(1); return _data[_offset++]; }
        public sbyte SByte() => unchecked((sbyte)Byte());
        public short Int16() { Ensure(2); short v = BinaryPrimitives.ReadInt16BigEndian(_data.AsSpan(_offset, 2)); _offset += 2; return v; }
        public ushort UInt16() { Ensure(2); ushort v = BinaryPrimitives.ReadUInt16BigEndian(_data.AsSpan(_offset, 2)); _offset += 2; return v; }
        public int Int32() { Ensure(4); int v = BinaryPrimitives.ReadInt32BigEndian(_data.AsSpan(_offset, 4)); _offset += 4; return v; }
        public float Single() { Ensure(4); float v = BitConverter.Int32BitsToSingle(BinaryPrimitives.ReadInt32BigEndian(_data.AsSpan(_offset, 4))); _offset += 4; return v; }
        public double Double() { Ensure(8); double v = BitConverter.Int64BitsToDouble(BinaryPrimitives.ReadInt64BigEndian(_data.AsSpan(_offset, 8))); _offset += 8; return v; }
        public int VarInt() { int v = 0; for (int i = 0; i < 5; i++) { byte b = Byte(); v |= (b & 0x7f) << (7 * i); if ((b & 0x80) == 0) return v; } throw new InvalidDataException("VarInt çok uzun."); }
        public string String() { int n = VarInt(); if (n < 0 || n > 32767) throw new InvalidDataException("Metin uzunluğu geçersiz."); Ensure(n); string s = Encoding.UTF8.GetString(_data, _offset, n); _offset += n; return s; }
        public string String16() { int n = UInt16(); Ensure(n); string s = Encoding.UTF8.GetString(_data, _offset, n); _offset += n; return s; }
        public void Skip(int n) { Ensure(n); _offset += n; }
    }
}
