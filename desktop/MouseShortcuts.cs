using System;
using System.Runtime.InteropServices;

internal static class MouseShortcuts
{
    private delegate IntPtr MouseHook(int code, IntPtr message, IntPtr data);

    [StructLayout(LayoutKind.Sequential)]
    private struct Message
    {
        public IntPtr Window;
        public uint Id;
        public UIntPtr Word;
        public IntPtr Long;
        public uint Time;
        public int X, Y;
        public uint Private;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetWindowsHookEx(int type, MouseHook hook, IntPtr module, uint thread);

    [DllImport("user32.dll")]
    private static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr message, IntPtr data);

    [DllImport("user32.dll")]
    private static extern bool UnhookWindowsHookEx(IntPtr hook);

    [DllImport("user32.dll")]
    private static extern int GetMessage(out Message message, IntPtr window, uint min, uint max);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr GetModuleHandle(string module);

    public static int Run()
    {
        MouseHook callback = OnClick;
        var hook = SetWindowsHookEx(14, callback, GetModuleHandle(null), 0);
        if (hook == IntPtr.Zero) return 1;
        try
        {
            Console.WriteLine("ready");
            Message message;
            while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0) { }
            return 0;
        }
        finally
        {
            UnhookWindowsHookEx(hook);
            GC.KeepAlive(callback);
        }
    }

    private static IntPtr OnClick(int code, IntPtr message, IntPtr data)
    {
        if (code >= 0 && message.ToInt64() == 0x020B)
        {
            var sideButton = Marshal.ReadInt32(data, 8) >> 16;
            if (sideButton == 1 || sideButton == 2) Console.WriteLine(sideButton + 3);
        }
        return CallNextHookEx(IntPtr.Zero, code, message, data);
    }
}
