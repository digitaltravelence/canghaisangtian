using System;
using System.Linq;

namespace MountainTide
{
    public sealed class FishingCatch
    {
        public readonly string Name, Rarity, Caption;
        public readonly bool IsFish;
        public readonly int Price, Weight;
        FishingCatch(string name,string rarity,bool fish,int price,int weight,string caption="")
        {
            Name=name; Rarity=rarity; IsFish=fish; Price=price; Weight=weight; Caption=caption;
        }
        public static readonly FishingCatch[] All={
            new FishingCatch("银鳞沙丁鱼","常见",true,4,46),
            new FishingCatch("珊瑚鲈","少见",true,8,28),
            new FishingCatch("灯笼鮟鱇","稀有",true,16,10),
            new FishingCatch("海水过滤器","稀有",false,2,10,"保留海盐风味"),
            new FishingCatch("电鳗发电机","珍稀",false,5,5,"电鳗今日调休"),
            new FishingCatch("潮汐八音盒","传说",false,15,1,"只唱退潮曲")
        };
        static readonly int totalWeight=All.Sum(item=>item.Weight);
        public static int Roll(Random random)
        {
            if(random==null)throw new ArgumentNullException("random");
            int roll=random.Next(totalWeight);
            for(int i=0;i<All.Length-1;i++){
                if(roll<All[i].Weight)return i;
                roll-=All[i].Weight;
            }
            return All.Length-1;
        }
    }
}
