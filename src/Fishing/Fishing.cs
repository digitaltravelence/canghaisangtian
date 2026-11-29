using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;

namespace MountainTide
{
    internal sealed partial class Game
    {
        const double FishingCastSeconds=.8, FishingBiteSeconds=3.5, FishingHaulSeconds=.85;
        readonly Random fishingRandom=new Random();
        readonly GraphicsPath boatHull=MakeBoatHull();
        string fishingPhase="idle", fishingMiss="";
        double fishingAge, fishingTime, fishingWait;
        int lastCatch=-1;
        bool fishingKeyHeld, fishingWindowPaused;

        static GraphicsPath MakeBoatHull()
        {
            // Coordinates follow the gunwale and keel of the orange dinghy in the harbor painting.
            var path=new GraphicsPath();
            path.AddLines(new[]{new PointF(1072,596),new PointF(1086,588),new PointF(1101,593)});
            path.AddBezier(1101,593,1140,575,1193,555,1227,565);
            path.AddLines(new[]{new PointF(1227,565),new PointF(1244,558),new PointF(1265,564),new PointF(1263,578),new PointF(1257,583)});
            path.AddBezier(1257,583,1250,627,1215,648,1175,657);
            path.AddBezier(1175,657,1149,665,1110,668,1088,661);
            path.AddBezier(1088,661,1080,645,1074,615,1072,596);
            path.CloseFigure();
            return path;
        }

        PointF BoatDrift()
        {
            PointF center=new PointF(1165,618);
            PointF pos=harborMotion.PaintedPosition(center);
            return new PointF(pos.X-center.X,pos.Y-center.Y);
        }
        bool FishingBoatAt(PointF p)
        {
            if(p.X<1060||p.X>1276||p.Y<548||p.Y>680)return false;
            PointF drift=BoatDrift();
            return boatHull.IsVisible(p.X-drift.X,p.Y-drift.Y);
        }
        void DrawBoatPrompt(Graphics g)
        {
            if(hover!="fishing-boat"||panel!=""||drawer!="")return;
            PointF drift=BoatDrift();
            GraphicsState saved=g.Save();
            g.TranslateTransform(drift.X,drift.Y);
            using(var glow=new Pen(Color.FromArgb(115,255,188,71),8))
            using(var edge=new Pen(Col("fff3a4"),2.5f)){
                glow.LineJoin=edge.LineJoin=LineJoin.Round;
                g.DrawPath(glow,boatHull);
                g.FillPath(B(Color.FromArgb(40,255,217,112)),boatHull);
                g.DrawPath(edge,boatHull);
            }
            DrawBuildingSign(g,"点击钓鱼",1163,531,HarborSignFace);
            g.Restore(saved);
        }

        void OpenFishing()
        {
            StopWalking();CloseDrawer();
            tool="hand";panel="fishing";hover="";hits.Clear();
            fishingPhase="idle";fishingMiss="";fishingTime=fishingAge=0;lastCatch=-1;
        }
        void LeaveFishing()
        {
            panel="";fishingPhase="idle";lastCatch=-1;hover="";hits.Clear();
        }
        void AdvanceFishing(double dt)
        {
            if(panel!="fishing"||fishingWindowPaused||WindowState==FormWindowState.Minimized||dt<=0)return;
            fishingTime+=dt;fishingAge+=dt;
            if(fishingPhase=="cast"&&fishingAge>=FishingCastSeconds){
                fishingAge-=FishingCastSeconds;fishingPhase="wait";audio.Play(FarmSound.FloatSplash);
            }
            if(fishingPhase=="wait"&&fishingAge>=fishingWait){
                fishingAge-=fishingWait;fishingPhase="bite";audio.Play(FarmSound.Bite);
            }
            if(fishingPhase=="bite"&&fishingAge>=FishingBiteSeconds){
                fishingPhase="missed";fishingAge=0;fishingMiss="鱼松口游走了";
            }
            if(fishingPhase=="haul"&&fishingAge>=FishingHaulSeconds){
                fishingPhase="caught";fishingAge-=FishingHaulSeconds;
            }
        }
        void UseFishingRod()
        {
            switch(fishingPhase){
                case "idle":case "caught":case "missed":
                    lastCatch=-1;fishingPhase="cast";fishingAge=0;
                    fishingWait=3.5+3.5*fishingRandom.NextDouble();
                    break;
                case "wait":
                    fishingPhase="missed";fishingAge=0;fishingMiss="提早了一点";
                    break;
                case "bite":
                    int item=FishingCatch.Roll(fishingRandom);
                    if(!state.AddCatch(item)){
                        fishingPhase="missed";fishingAge=0;fishingMiss="这种钓获的背包格已满";
                        break;
                    }
                    // Land the catch once at the successful input, even if the player exits mid-reel.
                    lastCatch=item;fishingPhase="haul";fishingAge=0;
                    Store();audio.Play(FarmSound.Pick);
                    break;
            }
        }
        bool HandleFishingAction(string action)
        {
            if(action=="fishing-boat"){
                if(Sea&&panel==""&&drawer=="")OpenFishing();
                return true;
            }
            if(panel!="fishing")return false;
            if(action=="fishing-exit"||action=="close")LeaveFishing();
            else if(action=="fishing-rod")UseFishingRod();
            return true;
        }
        bool FishingKeyDown(KeyEventArgs e)
        {
            bool rodKey=e.KeyCode==Keys.Space||e.KeyCode==Keys.Enter;
            if(panel!="fishing")return rodKey&&fishingKeyHeld;
            if(e.KeyCode==Keys.Escape)LeaveFishing();
            else if(rodKey&&!fishingKeyHeld){fishingKeyHeld=true;UseFishingRod();}
            e.Handled=true;e.SuppressKeyPress=true;
            return true;
        }
        protected override void OnKeyUp(KeyEventArgs e)
        {
            if(e.KeyCode==Keys.Space||e.KeyCode==Keys.Enter)fishingKeyHeld=false;
            base.OnKeyUp(e);
        }
        protected override void OnDeactivate(EventArgs e)
        {
            fishingWindowPaused=true;fishingKeyHeld=false;base.OnDeactivate(e);
        }
        protected override void OnActivated(EventArgs e)
        {
            fishingWindowPaused=false;base.OnActivated(e);
        }
        void DrawBobberMark(Graphics g,float x,float y)
        {
            using(var line=new Pen(Col("80634a"),2.2f)){
                g.DrawLine(line,x+1,y-8,x+4,y-19);
                g.DrawLine(line,x-2,y+8,x-4,y+17);
                g.FillEllipse(B(Col("fff1c3")),x-8,y-10,16,22);
                g.FillPie(B(Col("de684e")),x-8,y-10,16,20,180,180);
                g.DrawEllipse(line,x-8,y-10,16,22);
            }
        }
        void DrawFishing(Graphics g)
        {
            DrawFishingWater(g,fishingTime,fishingPhase,fishingAge);
            Color deep=Col("234f54"),brass=Col("c99754"),paper=Col("fff4da");
            Plate(g,24,19,221,61,deep,brass,16);
            DrawBobberMark(g,51,48);
            TextAt(g,"潮汐海钓",24,cream,74,22,157,36,true);
            TextAt(g,"海上避难所 · 外湾",12,Col("bde5dc"),76,55,156,20);

            string title,detail,button;
            switch(fishingPhase){
                case "cast":title="抛竿入海";detail="等浮漂落定。";button="抛竿中";break;
                case "wait":title="等鱼咬钩";detail="浮漂沉下、响起铃声时，点击水面提竿。";button="提竿";break;
                case "bite":title="咬钩了！";detail="现在点水面或按空格提竿。";button="立即提竿";break;
                case "haul":title="上钩了";detail="正在收线……";button="收线中";break;
                case "caught":
                    var item=FishingCatch.All[lastCatch];
                    title=item.Name+"  ×1";
                    detail=item.Rarity+" · 已入背包 · "+(item.IsFish?"粮站 "+item.Price+" 现钱":"码头收购摊 "+item.Price+" 星元");
                    if(saveFailed)detail="已入背包，存档写入失败，请检查磁盘。";
                    button="再抛一竿";break;
                case "missed":title=fishingMiss;detail="可以再试一竿，等浮漂下沉。";button="再抛一竿";break;
                default:title="准备抛竿";detail="点击水面或按空格抛竿，浮漂沉下时提竿。";button="抛竿";break;
            }
            bool ready=fishingPhase!="haul"&&fishingPhase!="cast";
            HitBox(0,89,W,494,"fishing-rod",ready);
            Plate(g,296,603,688,84,Color.FromArgb(100,25,48,48),Color.FromArgb(76,25,48,48),19);
            Plate(g,294,598,692,84,paper,brass,19);
            g.FillEllipse(B(Col("e0ecda")),313,610,57,57);
            if(fishingPhase=="caught")DrawCatchIcon(g,lastCatch,new RectangleF(315,612,53,53));
            else DrawBobberMark(g,341,638);
            TextAt(g,title,23,deep,385,605,399,35,true);
            TextAt(g,detail,15,Col("4c665f"),385,644,405,26);
            Color face=!ready?Col("ded7be"):fishingPhase=="bite"?Col("aa572d"):Col("347269");
            Plate(g,809,614,155,53,face,!ready?Col("c7bfa7"):brass,13);
            TextAt(g,button,20,ready?paper:Col("797766"),811,614,151,51,true,true);
            HitBox(809,614,155,53,"fishing-rod",ready);
            Plate(g,986,19,150,43,hover=="fishing-exit"?Col("396a68"):deep,brass,13);
            TextAt(g,"返回码头",17,cream,987,19,148,42,true,true);
            HitBox(986,19,150,43,"fishing-exit");
        }
    }
}
