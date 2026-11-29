using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

namespace MountainTide
{
    internal sealed partial class Game : Form
    {
        const int W=1280,H=720;
        readonly FarmState state;
        readonly SaveFile save;
        readonly FarmAudio audio;
        readonly GameArt art=new GameArt();
        readonly GamePointer harvestHand=new GamePointer(false),pluck=new GamePointer(true);
        readonly GamePointer shovelPointer;
        readonly GamePointer[] seedPointers=new GamePointer[Crop.All.Length];
        readonly Bitmap farm,port,house;
        readonly Bitmap soilTile;
        FrameSurface sceneFrame;
        Rectangle viewport;
        bool resizedSincePaint;
        readonly FarmEntrances entrances;
        readonly SceneryMotion farmMotion,houseMotion,harborMotion;
        readonly PaintedPart windmill;
        readonly Region flightWindow;
        readonly WindPoses windowFlowers,leftCurtain,rightCurtain,shelfVine;
        readonly Timer timer=new Timer();
        readonly Stopwatch clock=Stopwatch.StartNew();
        readonly Dictionary<string,Font> fonts=new Dictionary<string,Font>();
        readonly List<Hit> hits=new List<Hit>();
        readonly Dictionary<int,SolidBrush> brushes=new Dictionary<int,SolidBrush>();
        readonly Color cream=Color.FromArgb(255,243,210),gold=Color.FromArgb(255,214,129),ink=Color.FromArgb(56,62,44);
        enum Scene { Farm, House, Harbor }
        Scene scene=Scene.Farm;
        internal bool Sea {get{return scene==Scene.Harbor;}}
        bool InField {get{return scene==Scene.Farm;}}
        string panel="",tool="hand",message="",floatText="",hover="";
        int selectedSeed=0,activePlot=-1;
        double last,travelAt=-5,msgEnd,floatEnd;
        double paintedTime;
        bool sowingStroke;
        PointF previousSeedPoint;
        static readonly PointF FarmStart=new PointF(1040,493);
        static readonly PointF HomeEntry=new PointF(303,236),SeedEntry=new PointF(542,280),GrainEntry=new PointF(865,287);
        static readonly PointF Threshold=new PointF(262,204);
        const double StepInsideAt=.78, EnterHouseAt=1.34, EntranceEnd=1.56;
        double doorAt=-1, thresholdStep;
        static readonly PointF InsideDoor=new PointF(880,402),BesideBed=new PointF(943,481);
        PointF player=FarmStart,destination=FarmStart,mouse=new PointF(-20,-20),floatPoint;
        float scale=1,offsetX,offsetY;
        const float WalkSpeed=328f;
        bool flip=true,facingAway,travelSwitched,fullscreen,saveFailed,walking;
        double stride,ringStart=-10,ringArrival=-10,pickTime=-10;
        string queuedAction="",heldCrop="";
        int queuedCrop=-1;
        long queuedPlanted;
        Rectangle windowed; FormWindowState previousState;
        struct Hit{public RectangleF Area;public string Action;public bool Enabled;}
        public Game(FarmState data,SaveFile file)
        {
            state=data;save=file;
            CreateToolPointers();completionShown=state.AutomationComplete;
            using(Bitmap cursorImage=new Bitmap(art.Spade,new Size(48,48))){
                shovelPointer=new GamePointer(cursorImage,6,47);
            }
            for(int i=0;i<seedPointers.Length;i++)
                using(Bitmap packet=new Bitmap(art.SeedPackets[i],new Size(43,43)))seedPointers[i]=new GamePointer(packet,6,36);
            farm=Map("farm.png");port=Map("port.png");house=Map("house.png");
            using(Stream view=Assembly.GetExecutingAssembly().GetManifestResourceStream("window-valley.png"))
            using(Bitmap clearWindow=new Bitmap(view))
            using(Graphics g=Graphics.FromImage(house))g.DrawImageUnscaled(clearWindow,181,188);
            entrances=new FarmEntrances(farm,house);
            DrawGrassPlots(farm);
            soilTile=CreateSoilTile();
            using(Stream sky=Assembly.GetExecutingAssembly().GetManifestResourceStream("clear-sky.png"))
            using(Bitmap cleared=new Bitmap(sky))
            using(Graphics g=Graphics.FromImage(farm))g.DrawImageUnscaled(cleared,0,0);
            flightWindow=ReadFlightWindow();
            windowFlowers=new WindPoses("window-flowers.png",63,219);
            leftCurtain=new WindPoses("curtain-left.png",9,89);
            rightCurtain=new WindPoses("curtain-right.png",322,121);
            shelfVine=new WindPoses("trailing-vine.png",392,94);
            windmill=new PaintedPart(port,"mill-blades.png",764,56);
            farmMotion=new SceneryMotion(farm,"farm-motion.png");
            houseMotion=new SceneryMotion(house,"house-motion.png");
            harborMotion=new SceneryMotion(port,"harbor-motion.png");
            Text="沧海桑田";KeyPreview=true;BackColor=Color.FromArgb(28,42,37);
            Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            Rectangle work=Screen.PrimaryScreen.WorkingArea;
            int width=Math.Min(1280,Math.Min(work.Width-42,(work.Height-76)*16/9));ClientSize=new Size(width,width*9/16);
            MinimumSize=new Size(740,450);StartPosition=FormStartPosition.CenterScreen;
            SetStyle(ControlStyles.ResizeRedraw|ControlStyles.Opaque|ControlStyles.AllPaintingInWmPaint|ControlStyles.UserPaint,true);
            SetStyle(ControlStyles.OptimizedDoubleBuffer,false);
            audio=new FarmAudio(Path.Combine(save.DirectoryPath,AudioPreferences.FileName));
            audio.StartMusic();
            last=T;timer.Interval=15;timer.Tick+=Tick;timer.Start();
        }
        static Bitmap Map(string name)
        {
            using(Stream s=Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            using(Image im=Image.FromStream(s)){
                Bitmap b=new Bitmap(W,H,PixelFormat.Format32bppPArgb);
                using(Graphics g=Graphics.FromImage(b)){g.InterpolationMode=InterpolationMode.HighQualityBicubic;g.DrawImage(im,0,0,W,H);}
                return b;
            }
        }
        double T{get{return clock.Elapsed.TotalSeconds;}}
        void Store(){try{save.Write(state);saveFailed=false;}catch(IOException){saveFailed=true;}catch(UnauthorizedAccessException){saveFailed=true;}}
        void Tick(object sender,EventArgs e)
        {
            double t=T,elapsed=Math.Min(.20,Math.Max(0,t-last));last=t;
            if(t-travelAt<.9 && t-travelAt>=.4 && !travelSwitched)SwitchWorld();
            if(t-travelAt>=.9&&!travelSwitched&&travelAt>=0)SwitchWorld();
            // Keep flight, care and walking on one clock. Split a delayed tick into short movement steps.
            int steps=Math.Max(1,(int)Math.Ceiling(elapsed*30));
            double dt=elapsed/steps;
            long now=state.Now;
            for(int i=0;i<steps;i++)AdvanceMovement(dt,t-elapsed+(i+1)*dt,now);
            AdvanceFishing(elapsed);
            CheckAutomationMilestone();
            if(WindowState!=FormWindowState.Minimized){UpdatePointer();resizedSincePaint=false;Invalidate();}
        }
        void AdvanceMovement(double dt,double t,long now)
        {
            float dx=destination.X-player.X,dy=destination.Y-player.Y;
            double distance=Math.Sqrt(dx*dx+dy*dy);
            if(walking){
                double step=Math.Min(distance,dt*WalkSpeed);
                if(distance>.001){player.X+=(float)(dx*step/distance);player.Y+=(float)(dy*step/distance);stride+=step/124;}
                if(distance-step<.01){player=destination;walking=false;ringArrival=t;OnArrival();}
            }
            if(doorAt>=0)AdvanceEntrance(t);
            TickFieldCare(dt);
            UpdateHarvestFleet(dt,now);
        }
        void SwitchWorld()
        {
            scene=Sea?Scene.Farm:Scene.Harbor;travelSwitched=true;state.HasTraveled=true;Store();
            destination=player=Sea?new PointF(626,455):FarmStart;tool="hand";hover="";mouse=new PointF(-99,-99);
            flip=!Sea;facingAway=false;
            Tell(Sea?"百年以后，昔日的山谷成了大海。":"潮声远去，你回到了自己的农场。");
        }
        internal void Travel(){if(CareInputLocked||T-travelAt<.9)return;StopWalking();CloseDrawer();panel="";hover="";floatEnd=0;msgEnd=0;travelAt=T;travelSwitched=false;}
        void StopWalking(){if(CareInputLocked)return;CancelManualCare();walking=false;queuedAction="";heldCrop="";Capture=false;destination=player;ringStart=-10;ringArrival=-10;}
        void AdvanceEntrance(double now)
        {
            double elapsed=now-doorAt;
            if(InField && elapsed>=EnterHouseAt){
                scene=Scene.House;destination=player=InsideDoor;
                facingAway=false;flip=true;thresholdStep=0;hits.Clear();
            }else if(InField && elapsed>StepInsideAt){
                double step=Math.Min(1,(elapsed-StepInsideAt)/.48);
                stride+=(step-thresholdStep)*.64;thresholdStep=step;
                player.X=HomeEntry.X+(Threshold.X-HomeEntry.X)*(float)step;
                player.Y=HomeEntry.Y+(Threshold.Y-HomeEntry.Y)*(float)step;
            }
            if(elapsed>=EntranceEnd)doorAt=-1;
        }
        void WalkTo(PointF point,string action)
        {
            if(CareInputLocked)return;
            CancelManualCare();panel="";destination=point;queuedAction=action;walking=true;ringStart=T;ringArrival=-10;
            float dx=point.X-player.X,dy=point.Y-player.Y;
            if(Math.Abs(dx)>3)flip=dx<0;
            facingAway=dy< -Math.Abs(dx)*.3f;
            if(action.StartsWith("plot")){
                Plot p=state.Plots[int.Parse(action.Substring(4))];queuedCrop=p.CropId;queuedPlanted=p.Planted;
            }
        }
        void OnArrival()
        {
            string action=queuedAction;queuedAction="";
            if(ArriveFieldCare(action))return;
            if(action=="")return;
            if(action=="home"||action=="leaveHouse"){
                StopWalking();CloseDrawer();tool="hand";panel="";msgEnd=0;floatEnd=0;hover="";
                hits.Clear();
                if(action=="home"){
                    doorAt=T;thresholdStep=0;facingAway=true;flip=true;
                }else{
                    scene=Scene.Farm;destination=player=HomeEntry;facingAway=false;flip=false;
                }
                return;
            }
            if(action.StartsWith("plot")){
                int i=int.Parse(action.Substring(4));Plot p=state.Plots[i];
                if(tool=="feed"&&p.CropId==queuedCrop&&p.Fertilized){Tell(AlreadyFertilized);return;}
                if(p.CropId!=queuedCrop||p.Planted!=queuedPlanted){if(tool!="harvest")tool="hand";Tell("这格作物已变化，请重新选择。");return;}
                Tend(i);return;
            }
            panel=action;activePlot=-1;
            if(InTradeCatalog){tradeItem=-1;tradeNoticeUntil=-1;ResetTradeCatalog();}
        }
        void Tell(string s){message=s;msgEnd=T+3.4;}
        void Float(string s,PointF p){floatText=s;floatPoint=p;floatEnd=T+1.4;}
        Font F(int size,bool bold)
        {
            string k=size+(bold?"b":"n");Font f;if(!fonts.TryGetValue(k,out f)){f=new Font("Microsoft YaHei UI",size,bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel);fonts[k]=f;}return f;
        }
        SolidBrush B(Color c){SolidBrush b;if(!brushes.TryGetValue(c.ToArgb(),out b)){b=new SolidBrush(c);brushes[c.ToArgb()]=b;}return b;}
        static Color Col(string c){return ColorTranslator.FromHtml("#"+c);}
        static GraphicsPath Round(float x,float y,float w,float h,float radius)
        {
            float d=radius*2;GraphicsPath p=new GraphicsPath();p.AddArc(x,y,d,d,180,90);p.AddArc(x+w-d,y,d,d,270,90);p.AddArc(x+w-d,y+h-d,d,d,0,90);p.AddArc(x,y+h-d,d,d,90,90);p.CloseFigure();return p;
        }
        void Plate(Graphics g,float x,float y,float w,float h,Color bg,Color edge,float radius=7)
        {
            using(GraphicsPath p=Round(x,y,w,h,radius))using(Pen pen=new Pen(edge,1.5f)){g.FillPath(B(bg),p);g.DrawPath(pen,p);}
        }
        void TextAt(Graphics g,string s,int size,Color color,float x,float y,float w,float h,bool bold=false,bool center=false)
        {
            using(StringFormat fmt=new StringFormat()){
                fmt.Alignment=center?StringAlignment.Center:StringAlignment.Near;fmt.LineAlignment=StringAlignment.Center;fmt.FormatFlags=StringFormatFlags.NoWrap;
                g.DrawString(s,F(size,bold),B(color),new RectangleF(x,y,w,h),fmt);
            }
        }
        void HitBox(float x,float y,float w,float h,string action,bool enabled=true){hits.Add(new Hit{Area=new RectangleF(x,y,w,h),Action=action,Enabled=enabled});}
        void Sprite(Graphics g,Image bm,float x,float y,float w,float h)
        {
            g.InterpolationMode=InterpolationMode.Bilinear;g.PixelOffsetMode=PixelOffsetMode.Half;g.DrawImage(bm,new RectangleF(x,y,w,h));g.PixelOffsetMode=PixelOffsetMode.Default;
        }
        const int FieldColumns = FarmState.Columns, FieldRows = FarmState.Rows;
        const int FieldX = 152, FieldY = 309, ColumnWidth = 84, RowShift = -30, RowHeight = 51;

        static PointF FieldPoint(float column, float row)
        {
            return new PointF(FieldX + column * ColumnWidth + row * RowShift, FieldY + row * RowHeight);
        }

        static int PlotIndex(int column, int row)
        {
            return row * FieldColumns + column;
        }
        internal static PointF Bed(int i)
        {
            return FieldPoint(i % FieldColumns + .5f, i / FieldColumns + .5f);
        }
        static int GroundAt(PointF point)
        {
            float row = (point.Y - FieldY) / RowHeight;
            float column = (point.X - FieldX - row * RowShift) / ColumnWidth;
            if (row < 0 || row > FieldRows || column < 0 || column > FieldColumns) return -1;
            return PlotIndex(Math.Min((int)column, FieldColumns - 1), Math.Min((int)row, FieldRows - 1));
        }
        static PointF[] Corners(PointF center)
        {
            float x = center.X - (ColumnWidth + RowShift) / 2f, y = center.Y - RowHeight / 2f;
            return new[]{new PointF(x,y),new PointF(x+ColumnWidth,y),
                new PointF(x+ColumnWidth+RowShift,y+RowHeight),new PointF(x+RowShift,y+RowHeight)};
        }
        static void DrawGrassPlots(Bitmap map)
        {
            using(Stream stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("turf.png"))
            using(Bitmap seams=new Bitmap(stream))
            using(Graphics g=Graphics.FromImage(map)){
                g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode=PixelOffsetMode.Half;
                for(int row=0;row<=FieldRows;row++)
                    for(int col=0;col<FieldColumns;col++)
                        DrawGrassEdge(g,seams,FieldPoint(col,row),FieldPoint(col+1,row),(row+col)%2);
                for(int col=0;col<=FieldColumns;col++)
                    for(int row=0;row<FieldRows;row++)
                        DrawGrassEdge(g,seams,FieldPoint(col,row+1),FieldPoint(col,row),2+(row+col)%2);
            }
        }
        static void DrawGrassEdge(Graphics g, Bitmap atlas, PointF from, PointF to, int sample)
        {
            // The painted tufts run diagonally between y=20 and y=160 in each atlas frame.
            // Map that centreline exactly onto the two grid vertices, preserving its grassy fringe.
            int width=atlas.Width/4;
            float start=sample<2?20:160, end=atlas.Height-start;
            float dx=to.X-from.X, dy=to.Y-from.Y;
            float grassScale=.115f/(float)Math.Sqrt(dx*dx+dy*dy);
            float nx=-dy*grassScale, ny=dx*grassScale;
            PointF[] dest={new PointF(from.X-nx*start,from.Y-ny*start),
                new PointF(to.X-nx*end,to.Y-ny*end),
                new PointF(from.X+nx*(atlas.Height-start),from.Y+ny*(atlas.Height-start))};
            g.DrawImage(atlas,dest,new Rectangle(sample*width,0,width,atlas.Height),GraphicsUnit.Pixel);
        }
        Bitmap CreateSoilTile()
        {
            var tile=new Bitmap(2*ColumnWidth+4,2*RowHeight+4,PixelFormat.Format32bppPArgb);
            PointF p=new PointF(tile.Width/2,tile.Height/2+.5f);
            using(Graphics g=Graphics.FromImage(tile)){
                g.InterpolationMode=InterpolationMode.Bilinear;
                const float inset=.94f;
                PointF[] dest={new PointF(p.X-ColumnWidth*inset,p.Y),
                    new PointF(p.X-RowShift*inset,p.Y-RowHeight*inset),
                    new PointF(p.X+RowShift*inset,p.Y+RowHeight*inset)};
                g.DrawImage(art.Soil,dest,new Rectangle(0,0,art.Soil.Width,art.Soil.Height),GraphicsUnit.Pixel);
            }
            return tile;
        }
        void DrawSoil(Graphics g,int i)
        {
            PointF p=Bed(i);
            if(state.Plots[i].Opened)g.DrawImageUnscaled(soilTile,(int)p.X-soilTile.Width/2,(int)p.Y-soilTile.Height/2);
            bool aiming=drawer==""&&(tool=="seed"||tool=="shovel")&&hover=="plot"+i;
            if(panel!=""||!(aiming||(drawer!=""&&i==activePlot)))return;
            PointF[] edge=Corners(p);
            g.FillPolygon(B(Color.FromArgb(68,255,212,81)),edge);
            using(Pen pen=new Pen(Col("ffdf63"),3.5f))g.DrawPolygon(pen,edge);
        }
        int Stage(int i){long left=state.Left(i,state.Now);return left==0?2:left<state.GrowthSeconds(state.Plots[i])*.7?1:0;}
        struct PlantSite
        {
            public int Plot, Tuft;
            public PointF Root;
        }
        static readonly PlantSite[] PlantSites = CreatePlantSites();
        static PlantSite[] CreatePlantSites()
        {
            PlantSite[] sites=new PlantSite[FarmState.CellCount*3];
            for(int i=0;i<FarmState.CellCount;i++){
                for(int tuft=0;tuft<3;tuft++){
                    float across=tuft==0?.24f:tuft==1?.74f:.49f, down=tuft==2?.74f:.43f;
                    PointF root=FieldPoint(i%FieldColumns+across,i/FieldColumns+down);
                    sites[i*3+tuft]=new PlantSite{Plot=i,Tuft=tuft,Root=root};
                }
            }
            Array.Sort(sites,delegate(PlantSite a,PlantSite b){
                int depth=a.Root.Y.CompareTo(b.Root.Y);
                return depth!=0?depth:a.Root.X.CompareTo(b.Root.X);
            });
            return sites;
        }
        RectangleF PlantBounds(PlantSite site,int stage){
            Bitmap image=art.Plants[state.Plots[site.Plot].CropId,stage];
            float h=stage==2?45:stage==1?32:19;
            float w=Math.Min(42,h*image.Width/image.Height);
            return new RectangleF(site.Root.X-w/2,site.Root.Y-h,w,h);
        }
        float PlantBend(int i,int stage,int tuft){
            PointF p=Bed(i);double phase=paintedTime*1.23-p.X*.013+p.Y*.021+tuft*.23;
            return (float)((Math.Sin(phase)+.28*Math.Sin(phase*1.67+tuft))*(1+stage*1.15))+HarvestPlantBend(i,tuft);
        }
        void DrawPlant(Graphics g,PlantSite site){
            int i=site.Plot,tuft=site.Tuft;
            int id=state.Plots[i].CropId;if(id<0)return;int stage=Stage(i);
            Bitmap image=art.Plants[id,stage];g.PixelOffsetMode=PixelOffsetMode.Half;
            RectangleF r=PlantBounds(site,stage);float bend=PlantBend(i,stage,tuft);
            g.DrawImage(image,new[]{new PointF(r.Left+bend,r.Top),new PointF(r.Right+bend,r.Top),new PointF(r.Left,r.Bottom)},
                new RectangleF(0,0,image.Width,image.Height),GraphicsUnit.Pixel);
            g.PixelOffsetMode=PixelOffsetMode.Default;
            if(tuft==2&&stage==2){PointF p=Bed(i);Spark(g,p.X+19,p.Y-49+(float)Math.Sin(T*2+i)*3,3.8f,gold);}
        }
        void Spark(Graphics g,float x,float y,float r,Color color)
        {
            g.FillPolygon(B(color),new[]{new PointF(x,y-r*1.6f),new PointF(x+r*.32f,y-r*.25f),new PointF(x+r,y),new PointF(x+r*.32f,y+r*.25f),new PointF(x,y+r*1.6f),new PointF(x-r*.32f,y+r*.25f),new PointF(x-r,y),new PointF(x-r*.32f,y-r*.25f)});
        }
        struct FarmerPose{
            public Bitmap Image;
            public float Width,Height,Y,Rotation;
        }
        FarmerPose GetFarmerPose(){
            float y=player.Y;double beat=stride*Math.PI*2;
            bool stepping=walking||thresholdStep>0&&thresholdStep<1;
            float bob=stepping?(float)Math.Abs(Math.Sin(beat))*3.7f:(float)Math.Sin(T*2.2)*.65f;
            int stepFrame=(int)(stride*4)%4;
            int pose=!stepping?0:stepFrame==0?1:stepFrame==2?2:0;
            float lean=(float)Math.Sin(Math.PI*Math.Min(1,Math.Max(0,(T-pickTime)/.38)));
            Bitmap frame=art.FarmerFrames[facingAway?1:0,pose];
            float height=scene==Scene.House?162+(y-InsideDoor.Y)*.16f:106-lean*8-(float)thresholdStep*47;
            return new FarmerPose{Image=frame,Width=height*frame.Width/frame.Height,Height=height,Y=y-bob,
                Rotation=stepping?(float)Math.Sin(beat)*2:-lean*8};
        }
        bool FarmerCovers(PointF p){
            if(Math.Abs(p.X-player.X)>64||p.Y<player.Y-114||p.Y>player.Y+5)return false;
            FarmerPose pose=GetFarmerPose();
            double dx=(p.X-player.X)*(flip?-1:1),dy=p.Y-pose.Y,r=pose.Rotation*Math.PI/180;
            double u=(dx*Math.Cos(r)+dy*Math.Sin(r))/pose.Width+.5;
            double v=(-dx*Math.Sin(r)+dy*Math.Cos(r))/pose.Height+1;
            return u>=0&&u<1&&v>=0&&v<1&&pose.Image.GetPixel((int)(u*pose.Image.Width),(int)(v*pose.Image.Height)).A>96;
        }
        void DrawFarmer(Graphics g){
            FarmerPose pose=GetFarmerPose();
            float shadow=1-(float)thresholdStep*.48f;
            g.FillEllipse(B(Color.FromArgb(68,74,61,29)),player.X-22*shadow,player.Y-6*shadow,44*shadow,12*shadow);
            if(DrawCareFarmer(g))return;
            GraphicsState sc=g.Save();g.TranslateTransform(player.X,pose.Y);if(flip)g.ScaleTransform(-1,1);
            g.RotateTransform(pose.Rotation);
            Sprite(g,pose.Image,-pose.Width/2,-pose.Height,pose.Width,pose.Height);g.Restore(sc);
        }
        void DrawMarker(Graphics g){
            double t=T-ringStart,fade=walking?1:1-(T-ringArrival)/.38;
            if(ringStart<0||fade<=0)return;
            for(int i=0;i<2;i++){double phase=(t*1.3+i*.5)%1;float r=(float)(9+20*phase);
                using(Pen rim=new Pen(Color.FromArgb((int)(165*fade*(1-phase)),133,80,13),4))
                using(Pen light=new Pen(Color.FromArgb((int)(255*fade*(1-phase)),255,219,92),2.5f)){
                    g.DrawEllipse(rim,destination.X-r,destination.Y-r*.45f,r*2,r*.9f);g.DrawEllipse(light,destination.X-r,destination.Y-r*.45f,r*2,r*.9f);
                }}
        }
        void DrawWorld(Graphics g)
        {
            double sceneTime=paintedTime=T;
            (Sea?harborMotion:InField?farmMotion:houseMotion).Update(sceneTime);
            g.InterpolationMode=InterpolationMode.Bilinear;g.DrawImageUnscaled(Sea?port:InField?farm:house,0,0);
            if(scene==Scene.House){
                DrawWindowFlock(g,sceneTime);
                DrawRoomBreeze(g,sceneTime);
                DrawHearthAir(g,sceneTime);

                DrawMarker(g);DrawFarmer(g);
                HitBox(836,154,123,236,"leaveHouse");
                HitBox(802,378,143,32,"leaveHouse");
                HitBox(1013,316,261,143,"bed");
                HitBox(1090,252,182,71,"bed");
            }else if(InField){
                DrawFlock(g,sceneTime);
                DrawButterflies(g,sceneTime);
                if(doorAt>=0)entrances.DrawDoor(g,T-doorAt);
                for(int i=0;i<state.Plots.Length;i++)DrawSoil(g,i);
                DrawHarvestShadows(g);
                DrawSeedStation(g);
                DrawSeedDepot(g);
                DrawMarker(g);bool farmerDrawn=false;
                foreach(PlantSite site in PlantSites){
                    if(!farmerDrawn&&player.Y<site.Root.Y){DrawHarvestFleet(g);DrawFarmer(g);farmerDrawn=true;}
                    DrawPlant(g,site);
                }
                if(!farmerDrawn){DrawHarvestFleet(g);DrawFarmer(g);}
                DrawFieldCare(g);
            }else{
                windmill.Draw(g,789.5f,85.5f,(float)(sceneTime*29%360),1,1,25.5f,29.5f);
                DrawMarker(g);DrawFarmer(g);HitBox(98,90,420,224,"harbor");HitBox(852,57,402,254,"tech");
                DrawBoatPrompt(g);
            }
            DrawBuildingLabels(g);
            if(floatEnd>T){double elapsed=1.4-(floatEnd-T);float y=floatPoint.Y-52-(float)elapsed*21;
                Plate(g,floatPoint.X-81,y,162,32,Color.FromArgb(222,43,65,43),gold);
                TextAt(g,floatText,15,gold,floatPoint.X-81,y,162,32,true,true);}
        }
        protected override void OnPaintBackground(PaintEventArgs e){}
        public override void Refresh(){resizedSincePaint=false;base.Refresh();}
        protected override void OnClientSizeChanged(EventArgs e)
        {
            base.OnClientSizeChanged(e);
            Size size=ClientSize;
            if(size.Width<1||size.Height<1){viewport=Rectangle.Empty;return;}
            scale=Math.Min(size.Width/(float)W,size.Height/(float)H);
            int width=Math.Max(1,(int)Math.Round(W*scale)),height=Math.Max(1,(int)Math.Round(H*scale));
            viewport=new Rectangle((size.Width-width)/2,(size.Height-height)/2,width,height);
            offsetX=viewport.X;offsetY=viewport.Y;
            resizedSincePaint=true;
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            if(viewport.IsEmpty)return;
            if(sceneFrame==null){sceneFrame=new FrameSurface(W,H);resizedSincePaint=false;}
            if(!resizedSincePaint){
                Graphics g=sceneFrame.Graphics;
                GraphicsState saved=g.Save();
                try{DrawFrame(g);}finally{g.Restore(saved);}
            }
            resizedSincePaint=false;
            if(viewport.Size!=ClientSize){
                Brush bar=B(BackColor);
                e.Graphics.FillRectangle(bar,0,0,ClientSize.Width,viewport.Top);
                e.Graphics.FillRectangle(bar,0,viewport.Bottom,ClientSize.Width,ClientSize.Height-viewport.Bottom);
                e.Graphics.FillRectangle(bar,0,viewport.Top,viewport.Left,viewport.Height);
                e.Graphics.FillRectangle(bar,viewport.Right,viewport.Top,ClientSize.Width-viewport.Right,viewport.Height);
            }
            sceneFrame.Present(e.Graphics,viewport);
        }
        void DrawFrame(Graphics g)
        {
            hits.Clear();
            if(panel=="fishing"||(panel=="settings"&&settingsReturnPanel=="fishing"))
                DrawFishing(g);
            else {DrawWorld(g);DrawHud(g);}
            if(panel!=""&&panel!="fishing"){hits.Clear();DrawPanel(g);}
            DrawSettingsButton(g);
            DrawTouchTool(g);
            if(doorAt>=0){
                double elapsed=T-doorAt;
                double shade=InField?(elapsed-1.10)/(EnterHouseAt-1.10):(EntranceEnd-elapsed)/(EntranceEnd-EnterHouseAt);
                if(shade>0)using(Brush veil=new SolidBrush(Color.FromArgb((int)(255*Math.Min(1,shade)),39,28,19)))g.FillRectangle(veil,0,0,W,H);
            }
            if(T-travelAt<.9){double p=(T-travelAt)/.9;int a=(int)(250*(1-Math.Min(1,Math.Abs(p-.46)/.54)));
                using(Brush b=new SolidBrush(Color.FromArgb(Math.Max(0,a),247,232,179)))g.FillRectangle(b,0,0,W,H);
                using(Pen pen=new Pen(Color.FromArgb(Math.Max(0,a),255,250,214),4))g.DrawEllipse(pen,640-(float)p*760,360-(float)p*760,(float)p*1520,(float)p*1520);}
        }
        protected override void Dispose(bool disposing){if(disposing){timer.Stop();timer.Dispose();if(sceneFrame!=null)sceneFrame.Dispose();soilTile.Dispose();if(audio!=null)audio.Dispose();Cursor=Cursors.Default;pluck.Dispose();shovelPointer.Dispose();DisposeToolPointers();DisposeSeedDepotArt();boatHull.Dispose();DisposeFishingArt();foreach(GamePointer p in seedPointers)p.Dispose();entrances.Dispose();flightWindow.Dispose();windmill.Dispose();windowFlowers.Dispose();leftCurtain.Dispose();rightCurtain.Dispose();shelfVine.Dispose();farm.Dispose();port.Dispose();house.Dispose();art.Dispose();foreach(Font f in fonts.Values)f.Dispose();foreach(Brush b in brushes.Values)b.Dispose();}base.Dispose(disposing);}
        protected override void OnFormClosing(FormClosingEventArgs e){Store();base.OnFormClosing(e);}
        string FindAction(PointF p)
        {
            if(CareInputLocked)return "";
            for(int i=hits.Count-1;i>=0;i--)if(hits[i].Area.Contains(p)){
                if(hits[i].Action=="seed-depot-field"&&!SeedDepotContains(p))continue;
                if((hits[i].Action=="cultivator-field"||hits[i].Action=="seed-depot-field")&&FarmerCovers(p))continue;
                return hits[i].Enabled?hits[i].Action:"";
            }
            if(Sea&&panel==""&&drawer==""&&FishingBoatAt(p))return "fishing-boat";
            if(panel==""&&InField){
                string entry=entrances.At(p);
                if(entry!="")return FarmerCovers(p)?"":entry;
                int ground=GroundAt(p);
                bool behindFarmer=FarmerCovers(p);
                int plant=VisiblePlantAt(p,behindFarmer);
                if(ground>=0&&drawer!="")return "plot"+(IsMature(plant)?plant:ground);
                bool groundTool=drawer==""&&(tool=="seed"||tool=="shovel");
                if(plant>=0&&(!groundTool||IsMature(plant)||IsMature(ground)))return "plot"+plant;
                if(ground>=0&&(!behindFarmer||groundTool&&!IsMature(ground)))return "plot"+ground;
            }
            return "";
        }
        int VisiblePlantAt(PointF p,bool behindFarmer)
        {
            for(int layer=PlantSites.Length-1;layer>=0;layer--){
                PlantSite site=PlantSites[layer];
                if(behindFarmer&&site.Root.Y<=player.Y)break;
                int i=site.Plot,id=state.Plots[i].CropId;if(id<0)continue;
                int stage=Stage(i);Bitmap img=art.Plants[id,stage];
                RectangleF b=PlantBounds(site,stage);if(p.Y<b.Top||p.Y>=b.Bottom)continue;
                float localX=p.X-PlantBend(i,stage,site.Tuft)*(b.Bottom-p.Y)/b.Height;
                if(localX<b.Left||localX>=b.Right)continue;
                int px=Math.Min(img.Width-1,(int)((localX-b.X)*img.Width/b.Width)),py=Math.Min(img.Height-1,(int)((p.Y-b.Y)*img.Height/b.Height));
                if(img.GetPixel(px,py).A>60)return i;
            }
            return -1;
        }
        PointF WorldPoint(int x,int y){return viewport.IsEmpty?new PointF(-1,-1):new PointF((x-offsetX)*W/viewport.Width,(y-offsetY)*H/viewport.Height);}
        PointF WorldPoint(MouseEventArgs e){return WorldPoint(e.X,e.Y);}
        static bool InsideWorld(PointF p){return p.X>=0 && p.X<W && p.Y>=0 && p.Y<H;}
        bool IsMature(int i){return i>=0&&state.Plots[i].CropId>=0&&state.Left(i,state.Now)==0;}
        bool Ripe(string action){return InField&&panel==""&&action.StartsWith("plot")&&IsMature(int.Parse(action.Substring(4)));}
        void UpdatePointer(){
            if(CareInputLocked || !InsideWorld(mouse)){hover="";Cursor=Cursors.Default;return;}
            hover=T-travelAt<.9||doorAt>=0?"":FindAction(mouse);
            Cursor desired=hover==""||hover.StartsWith("plot")?Cursors.Default:Cursors.Hand;
            if(InField&&panel==""&&T-travelAt>=.9&&doorAt<0){
                Cursor selected=heldCrop!=""&&hover==heldCrop?pluck.Value:drawer==""?SelectedToolPointer():null;
                if(selected!=null)desired=selected;
            }
            if(Cursor!=desired)Cursor=desired;
        }
        protected override void OnMouseMove(MouseEventArgs e){
            base.OnMouseMove(e);mouse=WorldPoint(e);if(CareInputLocked)return;TrackContact(mouse,false);
            if(draggedVolume!=null){SetVolumeAt(mouse.X);Invalidate();return;}
            if(tradeSliderHeld){SetTradeAt(mouse.X);Invalidate();return;}
            if(InTradeCatalog&&tradeItem<0&&CatalogPointerMove(mouse)){Invalidate();return;}
            if(sowingStroke&&tool=="seed"&&InField&&panel==""&&drawer=="")SowAlong(mouse);
            UpdatePointer();
        }
        protected override void OnMouseLeave(EventArgs e){base.OnMouseLeave(e);mouse=new PointF(-500,-500);hover="";Cursor=Cursors.Default;}
        protected override void OnMouseCaptureChanged(EventArgs e){
            base.OnMouseCaptureChanged(e);
            if(!Capture){heldCrop="";sowingStroke=false;tradeSliderHeld=false;CancelCatalogDrag();FinishVolumeDrag(false);}
        }
        protected override void OnMouseUp(MouseEventArgs e){
            base.OnMouseUp(e);if(e.Button!=MouseButtons.Left)return;
            if(touching){touchPoint=WorldPoint(e);touchUntil=T+.85;touching=false;}
            if(CareInputLocked)return;
            if(draggedVolume!=null){SetVolumeAt(WorldPoint(e).X);FinishVolumeDrag(true);UpdatePointer();Refresh();return;}
            if(tradeSliderHeld){SetTradeAt(WorldPoint(e).X);EndTradeSlider();UpdatePointer();Refresh();return;}
            if(InTradeCatalog&&tradeItem<0&&CatalogPointerUp(WorldPoint(e))){UpdatePointer();Refresh();return;}
            if(sowingStroke){SowAlong(WorldPoint(e));sowingStroke=false;Capture=false;Refresh();return;}
            if(heldCrop=="")return;
            string target=heldCrop;heldCrop="";Capture=false;mouse=WorldPoint(e);
            if(FindAction(mouse)==target&&Ripe(target))Action(target);UpdatePointer();Refresh();
        }
        protected override void OnMouseDown(MouseEventArgs e){
            base.OnMouseDown(e);if(CareInputLocked||!viewport.Contains(e.Location))return;TrackContact(WorldPoint(e),true);if(T-travelAt<.9||doorAt>=0)return;
            if(e.Button==MouseButtons.Right&&panel=="settings"){CloseSoundSettings();Refresh();return;}
            if(e.Button==MouseButtons.Right&&panel=="fishing"){LeaveFishing();Refresh();return;}
            if(e.Button==MouseButtons.Right&&panel=="catch-bag"){Action("back-catch-bag");Refresh();return;}
            if(e.Button==MouseButtons.Right&&InTradeCatalog&&tradeItem>=0){CloseTradeDetail();Refresh();return;}
            if(e.Button==MouseButtons.Right){mouse=WorldPoint(e);StopWalking();CloseDrawer();panel="";tool="hand";UpdatePointer();Refresh();return;}
            if(e.Button!=MouseButtons.Left)return;mouse=WorldPoint(e);
            if(InTradeCatalog&&tradeItem<0&&CatalogPointerDown(mouse)){Refresh();return;}
            string a=FindAction(mouse);
            if(Ripe(a)){StopWalking();heldCrop=a;Capture=true;UpdatePointer();}
            else if(InField&&panel==""&&drawer==""&&tool=="seed"&&a.StartsWith("plot")&&state.Plots[int.Parse(a.Substring(4))].CropId<0){
                Action(a);previousSeedPoint=mouse;sowingStroke=true;Capture=true;
            }
            else if(a!="")Action(a);
            else if(panel==""&&Walkable(mouse)){CloseDrawer();WalkTo(mouse,"");}
            else if(panel==""){CloseDrawer();if(queuedAction=="home"||queuedAction=="supply"||queuedAction=="grain")StopWalking();}
            Refresh();
        }
        protected override void OnMouseWheel(MouseEventArgs e){
            base.OnMouseWheel(e);
            if(CareInputLocked||!viewport.Contains(e.Location))return;
            if(panel=="seed-depot"&&ScrollSeedDepot(WorldPoint(e),e.Delta)){UpdatePointer();Refresh();return;}
            if(InTradeCatalog&&tradeItem<0&&ScrollTradeCatalog(WorldPoint(e),e.Delta)){UpdatePointer();Refresh();}
        }
        bool Walkable(PointF p){
            PointF[] path=scene==Scene.House?new[]{new PointF(455,451),new PointF(596,408),new PointF(890,393),new PointF(944,414),new PointF(997,565),new PointF(984,686),new PointF(411,686),new PointF(409,551)}:
                Sea?new[]{new PointF(227,354),new PointF(566,306),new PointF(932,321),new PointF(1075,373),new PointF(1180,487),new PointF(945,535),new PointF(467,563),new PointF(81,502)}:
                new[]{new PointF(10,310),new PointF(272,242),new PointF(420,267),new PointF(630,268),new PointF(750,271),new PointF(916,276),new PointF(978,307),new PointF(943,365),new PointF(1022,408),new PointF(1170,454),new PointF(1165,568),new PointF(1002,643),new PointF(350,657),new PointF(40,543)};
            using(GraphicsPath gp=new GraphicsPath()){gp.AddPolygon(path);return gp.IsVisible(p);}
        }
        protected override void OnKeyDown(KeyEventArgs e){
            base.OnKeyDown(e);if(CareInputLocked)return;
            if(e.KeyCode==Keys.F11){ToggleFullScreen();return;}
            if(doorAt>=0)return;
            if(e.KeyCode==Keys.Escape&&panel=="settings"){CloseSoundSettings();Refresh();return;}
            if(FishingKeyDown(e)){Refresh();return;}
            if(e.KeyCode==Keys.Escape&&panel=="catch-bag"){Action("back-catch-bag");Refresh();return;}
            if(InTradeCatalog&&tradeItem>=0&&TradeDetailKey(e.KeyCode)){e.Handled=true;e.SuppressKeyPress=true;Refresh();return;}
            if(e.KeyCode==Keys.Escape){StopWalking();if(panel!="")panel="";else if(drawer!="")CloseDrawer();else if(fullscreen)ToggleFullScreen();else tool="hand";Refresh();return;}
            if(panel!=""||T-travelAt<.9)return;
            switch(e.KeyCode){
                case Keys.D1:case Keys.NumPad1:if(InField)Action("tools");break;
                case Keys.D2:case Keys.NumPad2:if(InField)Action("seeds");break;
                case Keys.D3:case Keys.NumPad3:if(InField)Action("use-feed");break;
                case Keys.W:if(InField)Action("use-water");break;
                case Keys.B:case Keys.D4:Action("bag");break;
                case Keys.T:case Keys.Space:Travel();break;
                case Keys.F1:Action("help");break;
            }Refresh();
        }
        void ToggleFullScreen(){
            if(!fullscreen){windowed=Bounds;previousState=WindowState;WindowState=FormWindowState.Normal;FormBorderStyle=FormBorderStyle.None;Bounds=Screen.FromControl(this).Bounds;fullscreen=true;}
            else{FormBorderStyle=FormBorderStyle.Sizable;Bounds=windowed;WindowState=previousState;fullscreen=false;}
        }
    }
}
