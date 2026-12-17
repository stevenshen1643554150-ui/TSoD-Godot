using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace DimensionSummon
{
    internal static class AssetSealBuilder
    {
        private static void Main(string[] args)
        {
            var manifest = args[0];
            var output = args[1];
            var keySource = args[2];
            var version = args[3];
            if (!Regex.IsMatch(version, @"^[0-9]{14}$")) throw new ArgumentException("Expected a 14 digit build version.");
            var encryption = new byte[32];
            var authentication = new byte[32];
            using (var random = RandomNumberGenerator.Create())
            {
                random.GetBytes(encryption);
                random.GetBytes(authentication);
            }
            foreach (var source in File.ReadLines(manifest, Encoding.UTF8))
                SealedAssets.Package(source, output, encryption, authentication);
            File.WriteAllText(keySource, "[assembly: System.Reflection.AssemblyInformationalVersion(\"" + version + "\")]\n" +
                "namespace DimensionSummon { internal static class AssetKeys { " +
                "internal static readonly byte[] Encryption = System.Convert.FromBase64String(\"" + Convert.ToBase64String(encryption) + "\"); " +
                "internal static readonly byte[] Authentication = System.Convert.FromBase64String(\"" + Convert.ToBase64String(authentication) + "\"); } }",
                new UTF8Encoding(false));
        }
    }
}
