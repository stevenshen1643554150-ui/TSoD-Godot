using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace DimensionSummon
{
    internal static class SealedAssets
    {
        private static readonly byte[] Magic = { 0x54, 0x53, 0x41, 0x31 };
        private const int HeaderSize = 20;
        private const int TagSize = 32;
        private const int MaximumFileSize = 128 * 1024 * 1024;

        private static string StoredName(string name)
        {
            using (var digest = SHA256.Create())
                return BitConverter.ToString(digest.ComputeHash(Encoding.UTF8.GetBytes(name))).Replace("-", "").ToLowerInvariant() + ".tsodasset";
        }

        private static byte[] Tag(byte[] body, int length, string name, byte[] key)
        {
            using (var mac = new HMACSHA256(key))
            {
                var associatedName = Encoding.UTF8.GetBytes(name + "\0");
                mac.TransformBlock(associatedName, 0, associatedName.Length, null, 0);
                mac.TransformFinalBlock(body, 0, length);
                return mac.Hash;
            }
        }

        internal static void Package(string source, string destination, byte[] encryptionKey, byte[] authenticationKey)
        {
            var name = Path.GetFileName(source);
            if (new FileInfo(source).Length > MaximumFileSize - HeaderSize - TagSize - 16)
                throw new IOException("Bundled asset is too large: " + name);
            var raw = File.ReadAllBytes(source);
            using (var cipher = Aes.Create())
            {
                cipher.Key = encryptionKey;
                cipher.GenerateIV();
                using (var encrypt = cipher.CreateEncryptor())
                {
                    var ciphertext = encrypt.TransformFinalBlock(raw, 0, raw.Length);
                    var payload = new byte[HeaderSize + ciphertext.Length];
                    Buffer.BlockCopy(Magic, 0, payload, 0, Magic.Length);
                    Buffer.BlockCopy(cipher.IV, 0, payload, Magic.Length, 16);
                    Buffer.BlockCopy(ciphertext, 0, payload, HeaderSize, ciphertext.Length);
                    using (var output = File.Create(Path.Combine(destination, StoredName(name))))
                    {
                        output.Write(payload, 0, payload.Length);
                        var tag = Tag(payload, payload.Length, name, authenticationKey);
                        output.Write(tag, 0, tag.Length);
                    }
                }
            }
        }

        internal static Stream Open(string folder, string name, byte[] encryptionKey, byte[] authenticationKey)
        {
            var file = new FileInfo(Path.Combine(folder, StoredName(name)));
            if (!file.Exists || file.Length < HeaderSize + 16 + TagSize || file.Length > MaximumFileSize) return null;
            var payload = File.ReadAllBytes(file.FullName);
            var length = payload.Length - TagSize;
            if (length < HeaderSize + 16 || (length - HeaderSize) % 16 != 0) return null;
            for (var index = 0; index < Magic.Length; index++) if (payload[index] != Magic[index]) return null;
            var tag = Tag(payload, length, name, authenticationKey);
            var difference = 0;
            for (var index = 0; index < TagSize; index++) difference |= tag[index] ^ payload[length + index];
            if (difference != 0) return null;
            try
            {
                using (var cipher = Aes.Create())
                {
                    var iv = new byte[16];
                    Buffer.BlockCopy(payload, Magic.Length, iv, 0, iv.Length);
                    using (var decrypt = cipher.CreateDecryptor(encryptionKey, iv))
                        return new MemoryStream(decrypt.TransformFinalBlock(payload, HeaderSize, length - HeaderSize), false);
                }
            }
            catch (CryptographicException) { return null; }
        }
    }
}
