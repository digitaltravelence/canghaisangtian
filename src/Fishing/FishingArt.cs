using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;

namespace MountainTide
{
    internal sealed partial class Game
    {
        Bitmap fishingBay, fishingSkiff, catchSheet;

        static Bitmap ReadFishingBitmap(string resource)
        {
            using(Stream stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(resource))
            using(Bitmap original=new Bitmap(stream))
                return original.Clone(new Rectangle(0,0,original.Width,original.Height),PixelFormat.Format32bppPArgb);
        }

        void DisposeFishingArt()
        {
            if(fishingBay!=null)fishingBay.Dispose();
            if(fishingSkiff!=null)fishingSkiff.Dispose();
            if(catchSheet!=null)catchSheet.Dispose();
        }

        void DrawCatchIcon(Graphics g,int id,RectangleF box)
        {
            if(id<0||id>=6||box.Width<=0||box.Height<=0)return;
            if(catchSheet==null)catchSheet=ReadFishingBitmap("fishing-catches.png");
            float side=Math.Min(box.Width,box.Height);
            RectangleF dest=new RectangleF(box.X+(box.Width-side)/2,box.Y+(box.Height-side)/2,side,side);
            g.DrawImage(catchSheet,dest,new RectangleF((id%3)*160,(id/3)*160,160,160),GraphicsUnit.Pixel);
        }

        static float FishingSin(double phase){return (float)Math.Sin(phase);}
        static float FishingMix(float a,float b,float t){return a+(b-a)*t;}
        static float FishingUnit(double p){return (float)Math.Max(0,Math.Min(1,p));}
        static float FishingEase(float p){return p*p*(3-2*p);}

        static PointF RodPoint(PointF a,PointF b,PointF c,PointF d,float t)
        {
            float u=1-t;
            return new PointF(u*u*u*a.X+3*u*u*t*b.X+3*u*t*t*c.X+t*t*t*d.X,
                u*u*u*a.Y+3*u*u*t*b.Y+3*u*t*t*c.Y+t*t*t*d.Y);
        }

        void DrawFishingRod(Graphics g,PointF hand,PointF tip,float pull)
        {
            PointF a=new PointF(hand.X+23,hand.Y-56);
            PointF b=new PointF(tip.X-55,tip.Y-17-14*pull);
            using(Pen outline=new Pen(Color.FromArgb(100,66,32),5))
            using(Pen goldRod=new Pen(Color.FromArgb(255,204,104),2.6f))
            using(Pen fine=new Pen(Color.FromArgb(93,66,35),2)){
                outline.StartCap=outline.EndCap=goldRod.StartCap=goldRod.EndCap=LineCap.Round;
                PointF last=hand;
                for(int i=1;i<=12;i++){
                    float t=i/12f;
                    PointF p=RodPoint(hand,a,b,tip,t);
                    outline.Width=FishingMix(5,1.8f,t);goldRod.Width=FishingMix(2.8f,.9f,t);
                    g.DrawLine(outline,last,p);g.DrawLine(goldRod,last,p);
                    if(i==3||i==6||i==9)g.DrawEllipse(fine,p.X-1,p.Y,4,3);
                    last=p;
                }
            }
        }

        void DrawFishingWeather(Graphics g,double t)
        {
            // The small moving crests follow the painted water's perspective.
            using(Pen crest=new Pen(Color.White,1.5f))
            using(Pen gull=new Pen(Color.FromArgb(170,63,109,116),1.7f)){
                crest.StartCap=crest.EndCap=gull.StartCap=gull.EndCap=LineCap.Round;
                for(int i=0;i<17;i++){
                    float p=(float)((t*.19+i*.618)%1),rise=FishingSin(p*Math.PI);
                    float x=45+(i*263)%1180+p*(10+i%4*5),y=231+(i*61)%327;
                    float w=(5+i%6*2.1f)*rise;
                    crest.Color=Color.FromArgb((int)(90*rise),225,255,244);
                    if(w>1)g.DrawArc(crest,x-w,y,w*2,2+i%3,8,158);
                }
                for(int i=0;i<3;i++){
                    float x=(float)((t*(6+i)+385+i*37)%1430)-45,y=148+i*6+4*FishingSin(t*.5+i);
                    float s=5+i,wing=3+2*FishingSin(t*3+i);
                    g.DrawBezier(gull,x-s,y-wing,x-s*.48f,y-wing,x-1,y-1,x,y);
                    g.DrawBezier(gull,x,y,x+1,y-2,x+s*.6f,y-wing-1,x+s,y-wing);
                }
            }
        }

        static void FishingRing(Graphics g,float x,float y,float radius,int alpha,float width)
        {
            if(radius<1||alpha<1)return;
            using(Pen p=new Pen(Color.FromArgb(alpha,221,255,244),width)){
                p.StartCap=p.EndCap=LineCap.Round;
                g.DrawArc(p,x-radius,y-radius*.25f,radius*2,radius*.5f,10,151);
                g.DrawArc(p,x-radius,y-radius*.25f,radius*2,radius*.5f,187,137);
            }
        }

        void DrawSkiffWaterline(Graphics g,float x,float y,float w,float h,double t)
        {
            float roll=FishingSin(t*1.42),center=x+w*.49f,bottom=y+h-2;
            using(Pen reflection=new Pen(Color.FromArgb(117,112,218,196),2.5f))
            using(Pen foam=new Pen(Color.FromArgb(161,224,255,232),1.7f)){
                reflection.StartCap=reflection.EndCap=foam.StartCap=foam.EndCap=LineCap.Round;
                g.DrawBezier(reflection,x+w*.22f,y+h*.965f,x+w*.35f,bottom+4,
                    x+w*.6f,bottom+6+roll,x+w*.76f,y+h*.963f);
                g.DrawBezier(foam,x+w*.015f,y+h*.866f,x+w*.057f,y+h*.907f,
                    x+w*.108f,y+h*.933f,x+w*.157f,y+h*.943f);
                g.DrawBezier(foam,x+w*.745f,y+h*.968f,x+w*.84f,y+h*.952f,
                    x+w*.902f,y+h*.882f,x+w*.936f,y+h*.852f);
                float p=(float)((t*.34)%1),stretch=65+70*p;
                foam.Color=Color.FromArgb((int)(105*(1-p)),212,250,227);
                g.DrawBezier(foam,center-stretch,bottom+6+6*p,center-stretch*.4f,bottom+10+10*p,
                    center+stretch*.5f,bottom+10+10*p,center+stretch,bottom+5+6*p);
            }
        }

        // Anchor within each 160px cell: the lower jaw of a fish or a brass mounting point.
        static readonly Point[] catchHooks={new Point(10,84),new Point(12,88),new Point(28,103),
            new Point(85,8),new Point(110,50),new Point(96,12)};

        void DrawLandedCatch(Graphics g,int id,PointF bob,float size)
        {
            if(id<0||id>=catchHooks.Length||size<1)return;
            RectangleF box=new RectangleF(bob.X-size/2,bob.Y+2,size,size);
            Point hook=catchHooks[id];
            float x=box.X+size*hook.X/160,y=box.Y+size*hook.Y/160;
            using(Pen edge=new Pen(Color.FromArgb(175,49,89,90),2.15f))
            using(Pen thread=new Pen(Color.FromArgb(249,244,238,200),1.15f)){
                float midX=FishingMix(bob.X,x,.49f),midY=FishingMix(bob.Y,y,.62f);
                g.DrawBezier(edge,bob.X,bob.Y+5,bob.X,bob.Y+10,midX,midY,x,y);
                g.DrawBezier(thread,bob.X,bob.Y+5,bob.X,bob.Y+10,midX,midY,x,y);
            }
            DrawCatchIcon(g,id,box);
        }

        void DrawFishingSplash(Graphics g,PointF p,float age,float scale)
        {
            age=FishingUnit(age);
            float f=1-age;int alpha=(int)(215*f);
            if(alpha<=0)return;
            FishingRing(g,p.X,p.Y,scale*(9+51*age),alpha,2.5f);
            using(Brush drops=new SolidBrush(Color.FromArgb(alpha,231,255,243)))
            using(Pen glint=new Pen(Color.FromArgb(alpha,166,246,235),1.6f)){
                for(int i=0;i<8;i++){
                    double a=-2.85+i*.36;
                    float x=p.X+(float)Math.Cos(a)*(7+36*age)*scale;
                    float y=p.Y+(float)Math.Sin(a)*(7+47*age)*scale+28*age*age*scale;
                    float w=(2+i%3)*scale*f+.5f;
                    g.FillEllipse(drops,x-w,y-w*1.45f,w*2,w*2.9f);
                    if(i%2==0)g.DrawLine(glint,x,y+3,x+(float)Math.Cos(a)*2,y+6);
                }
            }
        }

        void DrawFishingFloat(Graphics g,PointF p,float tilt,float immersion)
        {
            GraphicsState saved=g.Save();
            try{
                g.TranslateTransform(p.X,p.Y);g.RotateTransform(tilt);
                if(immersion>0)g.SetClip(new RectangleF(-24,-58,48,58-immersion),CombineMode.Intersect);
                using(Pen edge=new Pen(Color.FromArgb(101,61,43),2)){
                    g.DrawLine(edge,0,-22,0,-5);
                    g.FillEllipse(B(Color.FromArgb(248,95,61)),-2,-23,4,5);
                    g.FillEllipse(B(Color.FromArgb(255,240,184)),-6,-12,12,18);
                    g.FillPie(B(Color.FromArgb(242,86,53)),-6,-12,12,17,180,180);
                    g.DrawEllipse(edge,-6,-12,12,18);
                    g.FillEllipse(B(Color.FromArgb(255,250,222)),-3,-10,2.7f,3.4f);
                }
            }finally{g.Restore(saved);}
        }

        void DrawFishingWater(Graphics g,double time,string phase,double age)
        {
            if(fishingBay==null)fishingBay=ReadFishingBitmap("fishing-bay.jpg");
            if(fishingSkiff==null)fishingSkiff=ReadFishingBitmap("fishing-skiff.png");
            g.DrawImageUnscaled(fishingBay,0,0);
            GraphicsState saved=g.Save();
            try{
                g.SmoothingMode=SmoothingMode.AntiAlias;
                g.InterpolationMode=InterpolationMode.Bilinear;
                DrawFishingWeather(g,time);
                float boatX=141+2.4f*FishingSin(time*.77),boatY=285+3.1f*FishingSin(time*1.42);
                const float width=474,height=272;
                g.FillEllipse(B(Color.FromArgb(43,9,79,85)),boatX+24,boatY+height-16,width-45,27);
                PointF hand=new PointF(boatX+width*346/572,boatY+height*120/328);
                PointF water=new PointF(811+3.4f*FishingSin(time*1.56),395+2.3f*FishingSin(time*2));
                bool cast=phase=="cast",wait=phase=="wait",bite=phase=="bite",haul=phase=="haul",miss=phase=="missed";
                float castTime=FishingUnit(age/.8),haulTime=FishingUnit(age/.85),missTime=FishingUnit(age/.67);
                float swing=0,pull=0,dip=0;
                if(cast)swing=FishingEase(castTime)-.8f*FishingSin(Math.Min(1,castTime/.52)*Math.PI);
                if(wait||bite)swing=1;
                if(bite){dip=2+8*Math.Abs(FishingSin(age*7.6));pull=dip*.4f;}
                if(haul){swing=1-FishingEase(haulTime);pull=12*FishingSin(haulTime*Math.PI);}
                if(miss)swing=1-FishingEase(missTime);
                PointF tip=new PointF(hand.X+119+66*swing,hand.Y-160+48*swing+pull);
                PointF resting=new PointF(tip.X+5+2*FishingSin(time*1.42),tip.Y+49);
                float away=wait||bite?1:cast?FishingEase(FishingUnit((castTime-.24)/.76)):
                    haul?1-FishingEase(haulTime):miss?1-FishingEase(missTime):0;
                float arc=cast?98*FishingSin(away*Math.PI):haul?120*FishingSin(away*Math.PI):miss?40*FishingSin(away*Math.PI):0;
                PointF bob=new PointF(FishingMix(resting.X,water.X,away),FishingMix(resting.Y,water.Y,away)-arc+dip);

                DrawFishingRod(g,hand,tip,pull/12);
                float sag=FishingMix(7,33,away);
                if(bite||haul)sag*=.22f;
                float middleX=FishingMix(tip.X,bob.X,.55f),middleY=FishingMix(tip.Y,bob.Y,.55f)+sag;
                using(Pen under=new Pen(Color.FromArgb(135,44,91,91),2.1f))
                using(Pen line=new Pen(Color.FromArgb(236,244,249,214),1.05f)){
                    g.DrawBezier(under,tip.X,tip.Y,tip.X+5,tip.Y+12,middleX,middleY,bob.X,bob.Y-18);
                    g.DrawBezier(line,tip.X,tip.Y,tip.X+5,tip.Y+12,middleX,middleY,bob.X,bob.Y-18);
                }
                g.DrawImage(fishingSkiff,new RectangleF(boatX,boatY,width,height));
                DrawSkiffWaterline(g,boatX,boatY,width,height,time);
                if(wait||bite){
                    float ripple=(float)((time*(bite?1.46:.61))%1);
                    FishingRing(g,water.X,water.Y+4,(bite?15:8)+(bite?41:26)*ripple,(int)(152*(1-ripple)),1.9f);
                    if(wait&&age<.68)DrawFishingSplash(g,water,FishingUnit(age/.68),.78f);
                    if(bite)DrawFishingSplash(g,water,(float)((age*1.25)%1),.61f);
                }
                if((haul||miss)&&age<.72)DrawFishingSplash(g,water,FishingUnit(age/.72),haul?1.23f:.82f);
                DrawFishingFloat(g,bob,bite?12*FishingSin(age*11):4*FishingSin(time*1.65),dip*.63f);
                if(bite){
                    float pulse=(1+FishingSin(age*8))*.5f;
                    using(Pen signal=new Pen(Color.FromArgb((int)(120+125*pulse),255,220,114),3.3f)){
                        signal.StartCap=signal.EndCap=LineCap.Round;
                        for(int i=0;i<3;i++){
                            double a=(-132+44*i)*Math.PI/180;
                            float dx=(float)Math.Cos(a),dy=(float)Math.Sin(a);
                            g.DrawLine(signal,water.X+dx*(18+pulse*3),water.Y-14+dy*(18+pulse*3),
                                water.X+dx*(24+pulse*6),water.Y-14+dy*(24+pulse*6));
                        }
                    }
                }
                if((haul||phase=="caught")&&lastCatch>=0){
                    float show=haul?FishingEase(FishingUnit((haulTime-.05)/.28)):1;
                    DrawLandedCatch(g,lastCatch,bob,70*show);
                }
            }finally{g.Restore(saved);}
        }
    }
}
