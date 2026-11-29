using System.Drawing;

namespace MountainTide
{
    internal sealed partial class Game
    {
        void DrawCatchBagTab(Graphics g,int x,int top)
        {
            Plate(g,x,top-4,101,35,hover=="open-catch-bag"?Col("ead099"):Col("d9ac72"),Col("73502e"),7);
            DrawCatchIcon(g,0,new RectangleF(x+9,top,27,24));
            TextAt(g,"钓获",16,Col("513e2c"),x+38,top-3,61,31,true);
            HitBox(x,top-4,101,35,"open-catch-bag");
        }

        bool HandleCatchBagAction(string action)
        {
            if(action=="open-catch-bag" && panel=="" && drawer!=""){
                panel="catch-bag";
                return true;
            }
            if(action=="back-catch-bag" && panel=="catch-bag"){
                panel="";
                return true;
            }
            return false;
        }

        void DrawCatchBag(Graphics g)
        {
            int found=0;
            foreach(bool seen in state.CatchDiscovered)if(seen)found++;
            Plate(g,212,101,864,522,Color.FromArgb(138,38,45,34),Color.FromArgb(110,38,45,34),14);
            Plate(g,208,96,864,522,Col("f8f0d9"),Col("927c55"),14);
            TextAt(g,"钓获收藏",27,ink,239,109,354,49,true);
            TextAt(g,"已发现  "+found+" / "+FishingCatch.All.Length+" 种",17,Col("50685b"),670,117,204,35,true);
            ModalButton(g,905,117,136,"返回背包","back-catch-bag",true,false);
            g.FillRectangle(B(Col("d0bf9b")),238,173,804,1);
            DrawCatchShelf(g,187,true);
            DrawCatchShelf(g,394,false);
        }

        void DrawCatchShelf(Graphics g,int y,bool fish)
        {
            Color accent=fish?Col("35645e"):Col("795a3e");
            TextAt(g,fish?"鱼类":"科技藏品",21,accent,240,y,174,38,true);
            TextAt(g,fish?"带到现代粮站换现钱":"可以收藏，也可以带到未来码头换星元",15,accent,419,y+3,615,31);
            int column=0;
            for(int i=0;i<FishingCatch.All.Length;i++){
                var item=FishingCatch.All[i];
                if(item.IsFish!=fish)continue;
                int x=238+column++*271,top=y+44;
                bool known=state.CatchDiscovered[i];
                Plate(g,x,top,261,147,known?Col("fff9e9"):Col("efe8d7"),known?Col("bfac83"):Col("d4c8ad"),8);
                var icon=new RectangleF(x+12,top+12,72,71);
                if(known)DrawCatchIcon(g,i,icon);
                else TextAt(g,"？",31,Col("a19880"),icon.X,icon.Y,icon.Width,icon.Height,true,true);
                TextAt(g,known?item.Name:"尚未发现",20,known?ink:Col("79735e"),x+89,top+17,164,36,true);
                string caption=known&&item.Caption.Length>0?item.Rarity+" · "+item.Caption:item.Rarity;
                TextAt(g,caption,14,accent,x+91,top+54,156,25);
                g.FillRectangle(B(Col("d9cdae")),x+13,top+91,235,1);
                int held=state.CatchStock[i];
                TextAt(g,"持有 "+held+(fish?" 条":" 件"),held>=10000000?13:16,ink,x+15,top+99,143,33,true);
                TextAt(g,"单价 "+item.Price+(fish?" 现钱":" 星元"),14,accent,x+157,top+99,98,33);
            }
        }
    }
}
