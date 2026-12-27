using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

internal static class ScreenAudio
{
    private const int FrameBytes = 4;
    private const uint Silence = 2;

    [DllImport("Mmdevapi.dll", CharSet = CharSet.Unicode)]
    private static extern int ActivateAudioInterfaceAsync(
        string device, ref Guid iid, ref BlobVariant options, ICompletion callback,
        [MarshalAs(UnmanagedType.Interface)] out IActivationOperation operation);

    [StructLayout(LayoutKind.Sequential)]
    private struct LoopbackParameters
    {
        public uint Type;
        public uint Process;
        public uint Mode;
    }

    // PROPVARIANT with VT_BLOB on Windows x64.
    [StructLayout(LayoutKind.Explicit, Size = 24)]
    private struct BlobVariant
    {
        [FieldOffset(0)] public ushort Type;
        [FieldOffset(8)] public uint Size;
        [FieldOffset(16)] public IntPtr Data;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 2)]
    private struct WaveFormat
    {
        public ushort Tag, Channels;
        public uint SampleRate, BytesPerSecond;
        public ushort BlockAlign, BitsPerSample, ExtraSize;
    }

    [ComImport, Guid("72a22d78-cde4-431d-b8cc-843a71199b6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IActivationOperation
    {
        void GetActivateResult([MarshalAs(UnmanagedType.Error)] out int result,
            [MarshalAs(UnmanagedType.IUnknown)] out object audioClient);
    }

    [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ICompletion
    {
        void ActivateCompleted(IActivationOperation operation);
    }

    [ComImport, Guid("94ea2b94-e9cc-49e0-c0ff-ee64ca8f5b90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAgileObject { }

    [ComVisible(true), ClassInterface(ClassInterfaceType.None)]
    private sealed class Activation : ICompletion, IAgileObject
    {
        public readonly ManualResetEvent Done = new ManualResetEvent(false);
        public IAudioClient Client;
        public Exception Error;

        public void ActivateCompleted(IActivationOperation operation)
        {
            try
            {
                int result;
                object client;
                operation.GetActivateResult(out result, out client);
                Marshal.ThrowExceptionForHR(result);
                Client = (IAudioClient)client;
            }
            catch (Exception error) { Error = error; }
            finally { Done.Set(); }
        }
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioClient
    {
        void Initialize(int shareMode, uint flags, long buffer, long period, ref WaveFormat format, IntPtr session);
        void GetBufferSize(out uint frames);
        void GetStreamLatency(out long latency);
        void GetCurrentPadding(out uint frames);
        void IsFormatSupported(int shareMode, IntPtr format, IntPtr closest);
        void GetMixFormat(out IntPtr format);
        void GetDevicePeriod(out long normal, out long minimum);
        void Start();
        void Stop();
        void Reset();
        void SetEventHandle(IntPtr handle);
        void GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ICapture
    {
        void GetBuffer(out IntPtr audio, out uint frames, out uint flags, IntPtr position, IntPtr clock);
        void ReleaseBuffer(uint frames);
        void GetNextPacketSize(out uint frames);
    }

    [MTAThread]
    public static int Main(string[] args)
    {
        uint pid;
        if (args.Length != 1 || !UInt32.TryParse(args[0], out pid) || pid == 0) return 2;
        try
        {
            var parent = Process.GetProcessById(checked((int)pid));
            var lifetime = new Thread(() => { parent.WaitForExit(); Environment.Exit(0); });
            lifetime.IsBackground = true;
            lifetime.Start();
            var client = Open(pid);
            using (var ready = new AutoResetEvent(false))
            using (var output = Console.OpenStandardOutput())
            {
                var format = new WaveFormat { Tag = 1, Channels = 2, SampleRate = 44100,
                    BytesPerSecond = 44100 * FrameBytes, BlockAlign = FrameBytes, BitsPerSample = 16 };
                client.Initialize(0, 0x60000, 0, 0, ref format, IntPtr.Zero);
                client.SetEventHandle(ready.SafeWaitHandle.DangerousGetHandle());
                var iid = typeof(ICapture).GUID;
                object service;
                client.GetService(ref iid, out service);
                client.Start();
                // Signal readiness only after the exclusion stream has started.
                output.WriteByte(1);
                output.Flush();
                Capture((ICapture)service, ready, output);
            }
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error);
            return 1;
        }
    }

    private static IAudioClient Open(uint pid)
    {
        var parameters = new LoopbackParameters { Type = 1, Process = pid, Mode = 1 };
        var callback = new Activation();
        var data = Marshal.AllocHGlobal(Marshal.SizeOf(parameters));
        try
        {
            Marshal.StructureToPtr(parameters, data, false);
            var variant = new BlobVariant { Type = 65, Size = (uint)Marshal.SizeOf(parameters), Data = data };
            var iid = typeof(IAudioClient).GUID;
            IActivationOperation operation;
            Marshal.ThrowExceptionForHR(ActivateAudioInterfaceAsync(
                "VAD\\Process_Loopback", ref iid, ref variant, callback, out operation));
            if (!callback.Done.WaitOne(4000)) throw new TimeoutException("A captura de áudio não respondeu.");
            GC.KeepAlive(operation);
            if (callback.Error != null) throw callback.Error;
            return callback.Client;
        }
        finally { Marshal.FreeHGlobal(data); }
    }

    private static void Capture(ICapture capture, AutoResetEvent ready, Stream output)
    {
        var buffer = new byte[16384];
        while (true)
        {
            ready.WaitOne();
            uint frames;
            capture.GetNextPacketSize(out frames);
            while (frames != 0)
            {
                IntPtr audio;
                uint flags;
                capture.GetBuffer(out audio, out frames, out flags, IntPtr.Zero, IntPtr.Zero);
                var bytes = checked((int)frames * FrameBytes);
                try
                {
                    if (bytes > buffer.Length) buffer = new byte[bytes];
                    if ((flags & Silence) != 0) Array.Clear(buffer, 0, bytes);
                    else Marshal.Copy(audio, buffer, 0, bytes);
                }
                finally { capture.ReleaseBuffer(frames); }
                output.Write(buffer, 0, bytes);
                capture.GetNextPacketSize(out frames);
            }
        }
    }
}
