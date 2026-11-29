using System;
using System.ComponentModel;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

namespace MountainTide
{
    // The same pixels are the GDI+ drawing surface and the source of the final window blit.
    internal sealed class FrameSurface : IDisposable
    {
        [StructLayout(LayoutKind.Sequential)]
        struct BitmapHeader
        {
            public uint Size;
            public int Width, Height;
            public ushort Planes, BitsPerPixel;
            public uint Compression, DataSize;
            public int XPelsPerMeter, YPelsPerMeter;
            public uint Colours, ImportantColours;
        }
        [DllImport("gdi32.dll",SetLastError=true)] static extern IntPtr CreateCompatibleDC(IntPtr screen);
        [DllImport("gdi32.dll",SetLastError=true)] static extern IntPtr CreateDIBSection(IntPtr dc,ref BitmapHeader header,uint usage,out IntPtr pixels,IntPtr section,uint offset);
        [DllImport("gdi32.dll",SetLastError=true)] static extern IntPtr SelectObject(IntPtr dc,IntPtr image);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr image);
        [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr dc,int mode);
        [DllImport("gdi32.dll")] static extern bool StretchBlt(IntPtr dest,int x,int y,int w,int h,IntPtr src,int sx,int sy,int sw,int sh,uint op);
        [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr dest,int x,int y,int w,int h,IntPtr src,int sx,int sy,uint op);
        readonly int width,height;
        IntPtr dc,dib,previous;
        Bitmap bitmap;
        public Graphics Graphics {get;private set;}

        public FrameSurface(int width,int height)
        {
            this.width=width;this.height=height;
            try{
                dc=CreateCompatibleDC(IntPtr.Zero);
                if(dc==IntPtr.Zero)throw new Win32Exception();
                var header=new BitmapHeader{Size=(uint)Marshal.SizeOf(typeof(BitmapHeader)),Width=width,Height=-height,Planes=1,BitsPerPixel=32};
                IntPtr pixels;
                dib=CreateDIBSection(dc,ref header,0,out pixels,IntPtr.Zero,0);
                if(dib==IntPtr.Zero)throw new Win32Exception();
                previous=SelectObject(dc,dib);
                if(previous==IntPtr.Zero||previous==new IntPtr(-1))throw new Win32Exception();
                bitmap=new Bitmap(width,height,width*4,PixelFormat.Format32bppPArgb,pixels);
                Graphics=Graphics.FromImage(bitmap);
                Graphics.SmoothingMode=SmoothingMode.AntiAlias;
                Graphics.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
            }catch{Dispose();throw;}
        }
        public void Present(Graphics target,Rectangle viewport)
        {
            const uint CopyPixels=0x00CC0020;
            Graphics.Flush(FlushIntention.Sync);
            IntPtr dest=target.GetHdc();
            bool copied;
            try{
                if(viewport.Width==width && viewport.Height==height)
                    copied=BitBlt(dest,viewport.X,viewport.Y,width,height,dc,0,0,CopyPixels);
                else {
                    int previousMode=SetStretchBltMode(dest,3); // COLORONCOLOR keeps pixel-art edges sharp.
                    copied=StretchBlt(dest,viewport.X,viewport.Y,viewport.Width,viewport.Height,dc,0,0,width,height,CopyPixels);
                    if(previousMode!=0)SetStretchBltMode(dest,previousMode);
                }
            }finally{target.ReleaseHdc(dest);}
            // Some graphics devices cannot blit between device contexts.
            if(!copied)target.DrawImage(bitmap,viewport,0,0,width,height,GraphicsUnit.Pixel);
        }
        public void Dispose()
        {
            if(Graphics!=null){Graphics.Dispose();Graphics=null;}
            if(bitmap!=null){bitmap.Dispose();bitmap=null;}
            if(previous!=IntPtr.Zero && previous!=new IntPtr(-1)){SelectObject(dc,previous);previous=IntPtr.Zero;}
            if(dib!=IntPtr.Zero){DeleteObject(dib);dib=IntPtr.Zero;}
            if(dc!=IntPtr.Zero){DeleteDC(dc);dc=IntPtr.Zero;}
        }
    }
}
