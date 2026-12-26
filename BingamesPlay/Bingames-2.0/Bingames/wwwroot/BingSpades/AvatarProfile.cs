// Only known icon/color combinations or a small, square JPEG are accepted.
static class AvatarProfile
{
    private static readonly string[] Icons = ["initial", "spade", "crown", "diamond", "star", "heart", "fox", "cat", "lion", "butterfly", "sunglasses", "rose"];
    private static readonly string[] Colors = ["royal", "gold", "emerald", "sapphire", "ruby", "onyx"];
    public static string Validate(string? value)
    {
        if (string.IsNullOrEmpty(value) || value == "initial") return "initial";
        if (value.Length > 20000) throw new RoomError("Avatar image is too large.");
        var parts = value.Split(':', 3);
        if (parts.Length == 3 && parts[0] == "icon" && Icons.Contains(parts[1]) && Colors.Contains(parts[2])) return value;
        if (value.StartsWith("photo:", StringComparison.Ordinal))
        {
            try
            {
                var bytes = Convert.FromBase64String(value[6..]);
                if (bytes.Length <= 14000 && IsSmallJpeg(bytes))
                    return "photo:" + Convert.ToBase64String(bytes);
            }
            catch (FormatException) {}
        }
        throw new RoomError("Choose a valid icon or upload a small JPEG avatar.");
    }
    // Read marker segments before the scan; only an ordinary 128x128 JPEG is accepted.
    private static bool IsSmallJpeg(byte[] bytes)
    {
        if (bytes.Length < 12 || bytes[0] != 255 || bytes[1] != 216 || bytes[^2] != 255 || bytes[^1] != 217) return false;
        int pos = 2;
        bool validFrame = false;
        while (pos < bytes.Length - 2)
        {
            if (bytes[pos++] != 255) return false;
            while (pos < bytes.Length && bytes[pos] == 255) pos++;
            if (pos >= bytes.Length) return false;
            int type = bytes[pos++];
            if (type == 218) return validFrame;
            if (type == 0 || type == 216 || type == 217 || type == 1 || (type >= 208 && type <= 215)) return false;
            if (pos + 2 > bytes.Length) return false;
            int length = (bytes[pos] << 8) | bytes[pos + 1];
            if (length < 2 || pos + length > bytes.Length) return false;
            bool frame = type >= 192 && type <= 207 && type != 196 && type != 200 && type != 204;
            if (frame)
            {
                if (validFrame || (type != 192 && type != 194) || length < 8 || bytes[pos + 2] != 8) return false;
                int height = (bytes[pos + 3] << 8) | bytes[pos + 4];
                int width = (bytes[pos + 5] << 8) | bytes[pos + 6];
                if (height != 128 || width != 128) return false;
                validFrame = true;
            }
            pos += length;
        }
        return false;
    }
}
