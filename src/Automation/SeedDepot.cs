using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;

namespace MountainTide
{
    internal sealed partial class Game
    {
        static readonly PointF SeedDepotDoor=new PointF(977,604);
        static readonly Rectangle DepotFrame=Rectangle.FromLTRB(820,457,1272,629);
        static readonly RectangleF DepotCore=new RectangleF(890,469,68,94);
        static readonly RectangleF DepotDeck=new RectangleF(825,506,198,85);
        static readonly RectangleF DepotLabel=new RectangleF(883,594,80,29);
        const int DepotPageSize=4, MainBays=4;
        Bitmap depotArt, depotCradle, depotDeckArt, depotAssembly, depotDisplay;
        int depotCapacity;
        int depotCrop, depotQuantity=1, depotPage;
        bool depotPremium;
        string depotNotice="";
        double depotNoticeUntil=-1,depotLedgerAt=-1;
        readonly List<DepotBatch> depotLedger=new List<DepotBatch>();
        long depotStored,depotAirborne;

        sealed class DepotBatch
        {
            public int Crop,Stored,Airborne;
            public bool Premium;
        }

        static Bitmap ReadDepotArt(string name)
        {
            using(Stream source=Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            using(Bitmap original=new Bitmap(source))
                return original.Clone(new Rectangle(0,0,original.Width,original.Height),PixelFormat.Format32bppPArgb);
        }

        Bitmap DepotImage()
        {
            if(depotArt==null)depotArt=ReadDepotArt("seed-depot.png");
            return depotArt;
        }

        void DisposeSeedDepotArt()
        {
            if(depotArt!=null)depotArt.Dispose();
            if(depotCradle!=null)depotCradle.Dispose();
            if(depotDeckArt!=null)depotDeckArt.Dispose();
            if(depotAssembly!=null)depotAssembly.Dispose();
            if(depotDisplay!=null)depotDisplay.Dispose();
        }

        static int InstalledBays(int owned)
        {
            return Math.Max(MainBays,((owned+3)/4)*4);
        }

        static RectangleF CradleBounds(int unit,PointF at)
        {
            float width=unit<MainBays?51:29;
            float height=width*.56f;
            return new RectangleF(at.X-width/2,at.Y-height*.51f,width,height);
        }

        static RectangleF ExpansionDeck(int first)
        {
            PointF backLeft=SeedDockPoint(first),frontRight=SeedDockPoint(first+3);
            return RectangleF.FromLTRB(backLeft.X-17,backLeft.Y-12,frontRight.X+17,frontRight.Y+16);
        }

        void DrawSeedDepot(Graphics g)
        {
            if(!InField || !state.SeedWarehouseUnlocked)return;
            int owned=state.MachineCount(FarmState.SeederDrone),capacity=InstalledBays(owned);
            if(depotAssembly==null || capacity!=depotCapacity)BuildDepotAssembly(capacity);
            g.DrawImage(depotDisplay,DepotFrame,0,0,depotDisplay.Width,depotDisplay.Height,GraphicsUnit.Pixel);
            if(panel!="")return;

            DrawBuildingSign(g,"种子仓",923,594,FarmSignFace);
            HitBox(DepotCore.X,DepotCore.Y,DepotCore.Width,DepotCore.Height,"seed-depot-field");
            HitBox(DepotLabel.X,DepotLabel.Y,DepotLabel.Width,DepotLabel.Height,"seed-depot-field");
            HitBox(DepotDeck.X,DepotDeck.Y,DepotDeck.Width,DepotDeck.Height,"seed-depot-field");
            for(int first=MainBays;first<capacity;first+=4)
            {
                RectangleF pod=ExpansionDeck(first);
                HitBox(pod.X-10,pod.Y-8,pod.Width+12,pod.Height+9,"seed-depot-field");
            }
            if(capacity>MainBays)
            {
                RectangleF tip=ExpansionDeck(capacity-4);
                HitBox(990,537,tip.Left+tip.Width*.5f-985,23,"seed-depot-field");
            }
            for(int unit=0;unit<MainBays;unit++)
            {
                PointF at=SeedDockPoint(unit);
                HitBox(at.X-26,at.Y-31,52,45,"seed-depot-field");
            }
        }

        bool SeedDepotContains(PointF point)
        {
            if(DepotLabel.Contains(point))return true;
            if(depotAssembly==null || point.X<DepotFrame.Left || point.X>=DepotFrame.Right ||
               point.Y<DepotFrame.Top || point.Y>=DepotFrame.Bottom)return false;
            int x=(int)((point.X-DepotFrame.X)*2),y=(int)((point.Y-DepotFrame.Y)*2);
            return depotAssembly.GetPixel(x,y).A>=150 || DockedSeederContains(point);
        }

        // All pads stay installed and visible when their assigned aircraft are away. A rack only
        // needs repainting on crossing a four-berth expansion boundary, never during flight.
        void BuildDepotAssembly(int capacity)
        {
            if(depotCradle==null)depotCradle=ReadDepotArt("seed-cradle.png");
            if(depotDeckArt==null)depotDeckArt=ReadDepotArt("seed-bay-deck.png");
            Bitmap assembly=new Bitmap(DepotFrame.Width*2,DepotFrame.Height*2,PixelFormat.Format32bppPArgb);
            using(Graphics g=Graphics.FromImage(assembly))
            {
                g.ScaleTransform(2,2);
                g.TranslateTransform(-DepotFrame.X,-DepotFrame.Y);
                g.SmoothingMode=SmoothingMode.AntiAlias;
                g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                if(capacity>MainBays)DrawDepotManifold(g,capacity);
                DrawMainDepot(g);
                for(int first=MainBays;first<capacity;first+=4)DrawExpansionDepot(g,first);
            }
            // Retain the fine alpha for hit testing, and resample the static colour surface only once.
            Bitmap display=new Bitmap(DepotFrame.Width,DepotFrame.Height,PixelFormat.Format32bppPArgb);
            using(Graphics g=Graphics.FromImage(display))
            {
                g.CompositingMode=CompositingMode.SourceCopy;
                g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                g.PixelOffsetMode=PixelOffsetMode.Half;
                g.DrawImage(assembly,new Rectangle(0,0,display.Width,display.Height),
                    0,0,assembly.Width,assembly.Height,GraphicsUnit.Pixel);
            }
            if(depotAssembly!=null)depotAssembly.Dispose();
            if(depotDisplay!=null)depotDisplay.Dispose();
            depotAssembly=assembly;
            depotDisplay=display;
            depotCapacity=capacity;
        }

        void DrawMainDepot(Graphics g)
        {
            g.FillEllipse(B(Color.FromArgb(63,56,54,30)),830,559,187,33);
            g.DrawImage(depotDeckArt,DepotDeck);
            PointF hub=new PointF(925,542);
            for(int unit=0;unit<MainBays;unit++)
            {
                PointF at=SeedDockPoint(unit);
                float side=at.X<hub.X?-1:1;
                PointF elbow=new PointF((at.X+hub.X)/2+side*5,at.Y-5);
                DrawDepotPipe(g,hub,elbow,new PointF(at.X,at.Y+1),5);
            }
            DrawEmptyBay(g,2); DrawEmptyBay(g,3);
            g.DrawImage(DepotImage(),DepotCore);
            DrawEmptyBay(g,0); DrawEmptyBay(g,1);
        }

        void DrawExpansionDepot(Graphics g,int first)
        {
            RectangleF pad=ExpansionDeck(first);
            g.FillEllipse(B(Color.FromArgb(48,49,48,24)),pad.X+1,pad.Y+pad.Height*.55f,pad.Width,pad.Height*.55f);
            g.DrawImage(depotDeckArt,pad);
            // A four-way distribution block feeds this deck's own pair of port banks.
            float cx=pad.X+pad.Width*.5f,cy=pad.Y+pad.Height*.48f;
            g.FillEllipse(B(Col("71572f")),cx-4,cy-4,8,8);
            g.FillEllipse(B(Col("dfb75e")),cx-3,cy-3.5f,6,6);
            g.FillEllipse(B(Col("77c6ab")),cx-1.4f,cy-2.1f,2.8f,2.8f);
            for(int unit=first;unit<first+4;unit++)DrawEmptyBay(g,unit);
        }

        void DrawDepotManifold(Graphics g,int capacity)
        {
            // The exposed supply trunk runs in the aisle between the paired four-port modules.
            RectangleF last=ExpansionDeck(capacity-4);
            float end=last.X+last.Width*.5f;
            DrawDepotPipe(g,new PointF(986,549),new PointF(1002,549),new PointF(end+3,549),7);
            for(int first=MainBays;first<capacity;first+=8)
            {
                RectangleF back=ExpansionDeck(first);
                float cx=back.X+back.Width*.5f;
                PointF joint=new PointF(cx,549);
                DrawDepotPipe(g,joint,new PointF(cx,back.Bottom),new PointF(cx,back.Bottom-6),5);
                if(first+4<capacity)
                {
                    RectangleF front=ExpansionDeck(first+4);
                    DrawDepotPipe(g,joint,new PointF(cx,front.Top),new PointF(cx,front.Top+6),5);
                }
                g.FillEllipse(B(Col("72572d")),cx-5,544,10,10);
                g.FillEllipse(B(Col("e8bc68")),cx-4,545,8,7);
                g.FillEllipse(B(Col("629b79")),cx-2,546.5f,4,3.5f);
            }
        }

        void DrawDepotPipe(Graphics g,PointF source,PointF middle,PointF end,float width)
        {
            using(GraphicsPath line=new GraphicsPath())
            using(Pen edge=new Pen(Col("60482d"),width+2))
            using(Pen brass=new Pen(Col("d7a74e"),width))
            using(Pen enamel=new Pen(Col("739451"),width*.49f))
            {
                line.AddBezier(source,new PointF(middle.X,source.Y),new PointF(middle.X,middle.Y),end);
                edge.StartCap=edge.EndCap=LineCap.Round;
                brass.StartCap=brass.EndCap=LineCap.Round;
                g.DrawPath(edge,line);g.DrawPath(brass,line);g.DrawPath(enamel,line);
            }
        }

        void DrawEmptyBay(Graphics g,int unit)
        {
            PointF at=SeedDockPoint(unit);
            RectangleF socket=CradleBounds(unit,at);
            g.DrawImage(depotCradle,socket);
            if(unit<MainBays)DrawBayNumber(g,unit,socket);
        }

        void DrawBayNumber(Graphics g,int unit,RectangleF socket)
        {
            float x=socket.X+socket.Width*.50f-6, y=socket.Bottom-8.5f;
            using(GraphicsPath tag=Round(x,y,12,8.6f,2))
            {
                g.FillPath(B(Col("56653d")),tag);
            }
            TextAt(g,(unit+1).ToString(),8,cream,x,y-1,12,10,true,true);
        }

        void DrawCradleLip(Graphics g,int unit,PointF at,float contact)
        {
            RectangleF slot=CradleBounds(unit,at);
            const float front=.58f;
            RectangleF lip=new RectangleF(slot.X,slot.Y+slot.Height*front,slot.Width,slot.Height*(1-front));
            RectangleF material=new RectangleF(0,depotCradle.Height*front,depotCradle.Width,depotCradle.Height*(1-front));
            g.DrawImage(depotCradle,lip,material,GraphicsUnit.Pixel);
            float reach=slot.Width*(.30f-.12f*contact),y=at.Y-.5f;
            for(int side=-1;side<=1;side+=2)
            {
                float x=at.X+side*reach;
                g.FillEllipse(B(Col("78532b")),x-2.2f,y,4.4f,3);
                g.FillEllipse(B(Col("f8ce79")),x-1.6f,y-.5f,3.2f,1.8f);
            }
            if(unit<MainBays)DrawBayNumber(g,unit,slot);
        }

        int DepotBackpack(int id){return depotPremium?state.PremiumSeeds[id]:state.Seeds[id];}
        static void CountDepotLot(SortedDictionary<long,DepotBatch> rows,WarehouseLot lot,bool airborne)
        {
            DepotBatch row;
            if(!rows.TryGetValue(lot.BatchOrder,out row)){
                row=new DepotBatch{Crop=lot.CropId,Premium=lot.Premium};
                rows.Add(lot.BatchOrder,row);
            }
            if(airborne)row.Airborne+=lot.Quantity;else row.Stored+=lot.Quantity;
        }
        void RefreshDepotLedger()
        {
            if(T<depotLedgerAt)return;
            depotLedgerAt=T+.25;
            var rows=new SortedDictionary<long,DepotBatch>();
            foreach(WarehouseLot lot in state.SeedWarehouse)CountDepotLot(rows,lot,false);
            foreach(SeedFlight flight in state.SeederFlights)
                foreach(WarehouseLot lot in flight.Cargo)CountDepotLot(rows,lot,true);
            depotLedger.Clear();depotStored=0;depotAirborne=0;
            foreach(DepotBatch batch in rows.Values){
                depotLedger.Add(batch);
                depotStored+=batch.Stored;depotAirborne+=batch.Airborne;
            }
            depotPage=Math.Min(depotPage,DepotLastPage);
        }
        int DepotLastPage {get{return Math.Max(0,(depotLedger.Count-1)/DepotPageSize);}}
        void ChangeDepotPage(int step)
        {
            RefreshDepotLedger();
            depotPage=(int)Math.Min(DepotLastPage,Math.Max(0L,(long)depotPage+step));
        }
        bool ScrollSeedDepot(PointF p,int delta)
        {
            if(panel!="seed-depot" || !new RectangleF(615,170,432,426).Contains(p))return false;
            if(delta!=0)ChangeDepotPage(delta<0?1:-1);
            return true;
        }
        void DrawSeedDepotPanel(Graphics g)
        {
            RefreshDepotLedger();
            Plate(g,208,77,869,568,Color.FromArgb(141,43,44,30),Color.FromArgb(100,43,44,30),14);
            Plate(g,204,71,870,570,Col("faf2dc"),Col("8e7750"),14);
            Plate(g,205,72,868,84,Col("52664a"),Col("52664a"),13);
            g.FillRectangle(B(Col("52664a")),205,135,868,21);
            g.FillRectangle(B(Col("d4ba7d")),205,155,868,3);
            Plate(g,228,87,60,56,Col("f5e6c3"),Col("cfbb8e"),9);
            FitSprite(g,DepotImage(),232,90,52,48);
            TextAt(g,"田边种子仓",27,cream,301,81,345,43,true);
            TextAt(g,"多架轮流领种，按投仓顺序逐袋播下。",14,Col("e1e7ce"),303,122,440,24);
            ModalButton(g,830,97,153,state.AutoSowEnabled?"自动播种  开":"自动播种  暂停","depot-toggle",true,false);
            ModalButton(g,1006,97,40,"×","close",true,false);
            Plate(g,226,172,375,422,Col("f4ebd2"),Col("cfc19d"),10);
            Plate(g,615,172,436,422,Col("f9f3e0"),Col("cfc19d"),10);
            DrawDepotBackpack(g);
            DrawDepotLedger(g);
            string footer=T<depotNoticeUntil?depotNotice:
                state.AutoSowEnabled?"已启用自动播种，空田和仓内种子齐备后，播种无人机将到仓领取。":
                "自动播种已暂停，尚未播下的种子会由无人机送回种子仓。";
            TextAt(g,footer,14,Col("56694e"),232,600,805,33,T<depotNoticeUntil);
        }
        static string DepotShortCount(int n)
        {
            if(n>=100000000)return (n/100000000.0).ToString("0.#")+"亿";
            if(n>=100000)return (n/10000.0).ToString("0.#")+"万";
            return n.ToString();
        }
        void DrawDepotBackpack(Graphics g)
        {
            TextAt(g,"从背包投种",21,ink,243,184,245,35,true);
            ModalButton(g,244,229,163,"普通种子","depot-normal",true,!depotPremium);
            ModalButton(g,416,229,165,"优质种子","depot-premium",true,depotPremium);
            for(int slot=0;slot<FarmState.CropOrder.Length;slot++){
                int id=FarmState.CropOrder[slot],x=244+slot%3*114,y=277+slot/3*66;
                string action="depot-crop-"+id;bool chosen=id==depotCrop;
                Plate(g,x,y,107,58,chosen?Col("e3e9c9"):Col("fbf5e1"),
                    chosen?Col("63835d"):hover==action?Col("a69870"):Col("cfc3a3"),7);
                FitSprite(g,depotPremium?premiumPackets[id]:art.SeedPackets[id],x+5,y+7,34,42);
                TextAt(g,Crop.All[id].Name,15,ink,x+41,y+4,64,24,true);
                TextAt(g,"× "+DepotShortCount(DepotBackpack(id)),12,Col("64715c"),x+41,y+29,65,21);
                HitBox(x,y,107,58,action);
            }
            g.FillRectangle(B(Col("d1c6a8")),244,415,338,1);
            int held=DepotBackpack(depotCrop);
            depotQuantity=Math.Max(1,Math.Min(depotQuantity,held));
            string name=Crop.All[depotCrop].Name+(depotPremium?"优种":"普通种");
            TextAt(g,name+"  ·  背包 "+held+" 袋",15,ink,244,421,341,28,true);
            ModalButton(g,244,460,41,"−","depot-less",depotQuantity>1,false);
            TextAt(g,held==0?"0 袋":depotQuantity+" 袋",depotQuantity>999999?14:19,ink,288,455,111,46,true,true);
            ModalButton(g,400,460,42,"+","depot-more",depotQuantity<held,false);
            ModalButton(g,449,460,60,"+10","depot-ten",depotQuantity<held,false);
            ModalButton(g,516,460,66,"全部","depot-all",depotQuantity<held,false);
            ModalButton(g,244,532,338,"按此数量投仓","depot-send",held>=depotQuantity);
        }
        void DrawDepotLedger(Graphics g)
        {
            TextAt(g,"投放队列",21,ink,633,184,299,35,true);
            TextAt(g,"在仓 "+depotStored+" 袋     ·     在途 "+depotAirborne+" 袋",16,Col("536843"),634,221,394,31,true);
            g.FillRectangle(B(Col("d5c9ab")),633,259,398,1);
            TextAt(g,"先后",13,Col("6c745f"),635,265,48,23);
            TextAt(g,"种子批次",13,Col("6c745f"),688,265,123,23);
            TextAt(g,"在仓 / 袋",13,Col("6c745f"),829,265,90,23,false,true);
            TextAt(g,"在途 / 袋",13,Col("6c745f"),928,265,90,23,false,true);
            if(depotLedger.Count==0){
                FitSprite(g,art.SeedPackets[0],793,323,60,67);
                TextAt(g,"尚无待播种的批次",17,Col("59704f"),643,399,380,30,true,true);
                TextAt(g,"从左侧选择种子并投仓。",14,Col("707961"),643,431,380,26,false,true);
            }
            for(int slot=0;slot<DepotPageSize;slot++){
                int index=depotPage*DepotPageSize+slot;
                if(index>=depotLedger.Count)break;
                DepotBatch b=depotLedger[index];int y=293+slot*52;
                Plate(g,633,y,399,46,index%2==0?Col("f2e9ce"):Col("f7efda"),Col("e2d6b6"),6);
                TextAt(g,(index+1).ToString(),14,Col("707962"),636,y,39,46,true,true);
                FitSprite(g,b.Premium?premiumPackets[b.Crop]:art.SeedPackets[b.Crop],678,y+4,29,38);
                TextAt(g,Crop.All[b.Crop].Name,16,ink,713,y+2,109,24,true);
                TextAt(g,b.Premium?"优质种子":"普通种子",12,b.Premium?Col("8a612e"):Col("647359"),714,y+24,105,17);
                TextAt(g,b.Stored.ToString(),b.Stored>999999?13:16,ink,829,y,90,46,true,true);
                TextAt(g,b.Airborne.ToString(),b.Airborne>999999?13:16,b.Airborne>0?Col("48716d"):Col("777b68"),928,y,90,46,true,true);
            }
            ModalButton(g,633,532,91,"上一页","depot-prev",depotPage>0,false);
            TextAt(g,(depotPage+1)+" / "+(DepotLastPage+1)+" 页",15,ink,734,532,194,36,false,true);
            ModalButton(g,939,532,93,"下一页","depot-next",depotPage<DepotLastPage,false);
        }
        bool HandleSeedDepotAction(string action)
        {
            if(action=="seed-depot-field" || action=="open-seed-depot"){
                if(!state.SeedWarehouseUnlocked)return true;
                if(action=="seed-depot-field" && (!InField || panel!=""))return true;
                depotPage=0;depotLedgerAt=-1;depotNoticeUntil=-1;
                CloseDrawer();tool="hand";
                if(action=="seed-depot-field")WalkTo(SeedDepotDoor,"seed-depot");
                else {StopWalking();panel="seed-depot";}
                return true;
            }
            if(panel!="seed-depot" || !action.StartsWith("depot-"))return false;
            if(!state.SeedWarehouseUnlocked)return true;
            if(action.StartsWith("depot-crop-")){
                int id;
                if(int.TryParse(action.Substring(11),out id) && id>=0 && id<Crop.All.Length){
                    depotCrop=id;depotQuantity=1;
                }
                return true;
            }
            int available=DepotBackpack(depotCrop);
            switch(action){
                case "depot-normal":case "depot-premium":
                    depotPremium=action=="depot-premium";depotQuantity=1;break;
                case "depot-less":depotQuantity=Math.Max(1,depotQuantity-1);break;
                case "depot-more":case "depot-ten":
                    depotQuantity=(int)Math.Max(1,Math.Min((long)available,(long)depotQuantity+(action=="depot-ten"?10:1)));break;
                case "depot-all":depotQuantity=Math.Max(1,available);break;
                case "depot-send":
                    if(state.DepositSeeds(depotCrop,depotPremium,depotQuantity)){
                        depotNotice="已投仓  "+Crop.All[depotCrop].Name+(depotPremium?"优种":"普通种")+" × "+depotQuantity+" 袋";
                        depotNoticeUntil=T+4;depotQuantity=1;
                        depotLedgerAt=-1;RefreshDepotLedger();depotPage=DepotLastPage;Store();
                    }
                    break;
                case "depot-toggle":state.AutoSowEnabled=!state.AutoSowEnabled;depotNoticeUntil=-1;depotLedgerAt=-1;Store();break;
                case "depot-prev":ChangeDepotPage(-1);break;
                case "depot-next":ChangeDepotPage(1);break;
            }
            return true;
        }
    }
}
