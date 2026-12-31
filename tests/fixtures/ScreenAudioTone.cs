using System;
using System.IO;
using System.Media;
using System.Windows.Forms;

internal static class ScreenAudioTone
{
    [STAThread]
    public static void Main(string[] args)
    {
        int hz = int.Parse(args[0]);
        const int rate = 44100;
        using (var stream = new MemoryStream())
        using (var writer = new BinaryWriter(stream))
        using (var window = new Form { Text = "Resenhax audio test " + hz })
        {
            writer.Write(0x46464952);
            writer.Write(36 + rate * 2);
            writer.Write(0x45564157);
            writer.Write(0x20746D66);
            writer.Write(16);
            writer.Write((short)1);
            writer.Write((short)1);
            writer.Write(rate);
            writer.Write(rate * 2);
            writer.Write((short)2);
            writer.Write((short)16);
            writer.Write(0x61746164);
            writer.Write(rate * 2);
            for (int i = 0; i < rate; i++)
                writer.Write((short)(Math.Sin(2 * Math.PI * hz * i / rate) * 7500));
            stream.Position = 0;
            using (var player = new SoundPlayer(stream))
            {
                window.Shown += (sender, eventArgs) =>
                {
                    if (args.Length == 2) window.WindowState = FormWindowState.Minimized;
                    if (hz != 0) player.PlayLooping();
                    Console.WriteLine("ready");
                };
                Application.Run(window);
            }
        }
    }
}
