using System;
using System.Collections.Generic;
using System.Drawing;

namespace MountainTide
{
    internal sealed partial class Game
    {
        const float SeedParkHeight = 11;
        const double SeedDockSeconds = .65, SeedTransferSeconds = .95;
        static PointF SeedDockPoint(int unit)
        {
            switch(unit){
                case 0:return new PointF(891,565);
                case 1:return new PointF(958,565);
                case 2:return new PointF(856,529);
                case 3:return new PointF(991,529);
            }
            int pod=(unit-4)/4, bay=(unit-4)%4;
            int x=1047+62*(pod/2), y=514+63*(pod%2);
            return new PointF(x+(bay%2==0?-14:14),y+(bay<2?-10:10));
        }

        static float SeedDistance(PointF a, PointF b)
        {
            float dx = a.X - b.X, dy = a.Y - b.Y;
            return dx * dx + dy * dy;
        }

        static float SeederAirFraction(FieldDrone d)
        {
            return Math.Max(0, Math.Min(1, (d.Height - SeedParkHeight) / (d.WorkHeight - SeedParkHeight)));
        }

        static bool SeederResting(FieldDrone d)
        {
            return d.Phase == FlightPhase.Parked || d.Phase == FlightPhase.Transfer;
        }

        void RestoreSeeder(FieldDrone d)
        {
            SeedFlight flight = state.GetSeederFlight(d.Number);
            d.Ground = d.Home = SeedDockPoint(d.Number);
            d.Phase = FlightPhase.Parked;
            d.Height = SeedParkHeight;
            if (flight == null) return;
            if (flight.HasPosition)
            {
                d.Ground = new PointF(flight.GroundX, flight.GroundY);
                d.Height = flight.Height;
            }
            if (flight.Count > 0)
            {
                d.Plot = flight.TargetPlot;
                d.SeedReturning = flight.Returning;
                d.Phase = flight.Returning ? FlightPhase.Return : d.Plot < 0 ? FlightPhase.Staged : FlightPhase.Approach;
            }
            else if (SeedDistance(d.Ground, d.Home) > 1 || Math.Abs(d.Height - SeedParkHeight) > 1)
            {
                d.SeedReturning = true;
                d.Phase = FlightPhase.Return;
            }
            else
            {
                d.Ground=d.Home;d.Height=SeedParkHeight;
            }
        }

        static void SeedPhase(FieldDrone d, FlightPhase phase)
        {
            d.Phase = phase; d.Age = 0;
        }

        int EmptySeedPlots(int manual)
        {
            int count = 0;
            for (int i = 0; i < state.Plots.Length; i++)
                if (i != manual && state.Plots[i].Opened && state.Plots[i].CropId < 0) count++;
            return count;
        }

        readonly List<FieldDrone> availableSeeders=new List<FieldDrone>();
        readonly HashSet<long> reservedSeedOrders=new HashSet<long>();

        void PrepareSeedTransfers(int manual)
        {
            if(!state.SeedWarehouseUnlocked)return;
            int beds=state.AutoSowEnabled?EmptySeedPlots(manual):0;
            long sown=state.LastSownOrder;
            availableSeeders.Clear();
            reservedSeedOrders.Clear();
            bool dispatch=false;
            foreach(FieldDrone d in fleet){
                if(d.Model!=FarmState.SeederDrone)continue;
                if(d.LoadingSeeds!=null){
                    // A farmer can use up a destination during the loading animation.
                    for(int j=d.LoadingSeeds.Count-1;j>=0;j--){
                        long order=d.LoadingSeeds[j];
                        if(order<=sown || order-sown>beds || state.WarehouseBag(order)==null)d.LoadingSeeds.RemoveAt(j);
                        else reservedSeedOrders.Add(order);
                    }
                    if(d.LoadingSeeds.Count==0){d.LoadingSeeds=null;ParkSeeder(d);}
                }
                if(d.Phase!=FlightPhase.Parked || d.SeedReturning || state.GetSeederFlight(d.Number).Count!=0)continue;
                availableSeeders.Add(d);
                if(d.SearchIn<=0)dispatch=true;
            }
            if(!dispatch || state.WarehouseSeedsForBeds(beds)<=reservedSeedOrders.Count)return;

            // Seeder numbers are appended in berth order by SyncFleet. One pass across all
            // bays keeps consecutive bags on different aircraft, even across variety changes.
            int turn=-1;
            foreach(WarehouseLot lot in state.SeedWarehouse){
                long first=lot.FirstOrder-sown;
                if(first>beds)break;
                int count=(int)Math.Min(lot.Quantity,beds-first+1);
                for(int j=0;j<count;j++){
                    long order=lot.FirstOrder+j;
                    if(reservedSeedOrders.Contains(order))continue;
                    if(turn<0)turn=(int)((order-1)%availableSeeders.Count);
                    FieldDrone d=availableSeeders[turn];
                    if(d.LoadingSeeds==null){
                        d.LoadingSeeds=new List<long>();
                        SeedPhase(d,FlightPhase.Transfer);
                    }
                    d.LoadingSeeds.Add(order);
                    turn=(turn+1)%availableSeeders.Count;
                }
            }
        }

        int ClosestSeedPlot(FieldDrone d, SeedFlight flight, int manual)
        {
            // A later carrier may fly ahead, but cannot reserve the last plot needed by an older shipment.
            if(flight.Cargo[0].FirstOrder-state.LastSownOrder>EmptySeedPlots(manual))return -1;

            int best = -1;
            float closest = float.MaxValue;
            for (int i = 0; i < state.Plots.Length; i++)
            {
                if (i == manual || !state.Plots[i].Opened || state.Plots[i].CropId >= 0) continue;
                if (flightClaims[i] != null && flightClaims[i] != d) continue;
                float distance = SeedDistance(d.Ground, Bed(i));
                if (distance < closest) { closest = distance; best = i; }
            }
            return best;
        }

        void SeedTarget(FieldDrone d, SeedFlight flight, int plot)
        {
            ReleaseFlight(d);
            d.Plot = flight.TargetPlot = plot;
            if (plot >= 0) flightClaims[plot] = d;
        }

        void StartSeedReturn(FieldDrone d, SeedFlight flight)
        {
            SeedTarget(d, flight, -1);
            d.SeedReturning = true;
            state.BeginSeederReturn(d.Number);
            d.Result = "";
            SeedPhase(d, FlightPhase.Return);
        }
        static void ParkSeeder(FieldDrone d)
        {
            d.SeedReturning=false;d.Height=SeedParkHeight;d.Bank=0;d.SearchIn=.35;
            SeedPhase(d,FlightPhase.Parked);
        }

        static void AscendSeeder(FieldDrone d, double dt)
        {
            d.Height = Math.Min(CruiseHeight, d.Height + (float)(dt * 72));
        }

        bool UpdateSeeder(FieldDrone d, double dt, long now, int manual)
        {
            SeedFlight flight = state.GetSeederFlight(d.Number);
            bool changed = false;

            if (flight.Count > 0)
            {
                bool atTarget = d.Plot >= 0 && (!state.Plots[d.Plot].Opened || state.Plots[d.Plot].CropId >= 0);
                bool departing = d.Phase != FlightPhase.Return && d.Phase != FlightPhase.Docking && d.Phase != FlightPhase.Transfer;
                if (departing && (flight.Returning || !state.AutoSowEnabled || atTarget ||
                    flight.Cargo[0].FirstOrder-state.LastSownOrder>EmptySeedPlots(-1)))
                {
                    // A manually filled target cancels this whole sortie, even when another bed is free.
                    StartSeedReturn(d, flight);
                    changed = true;
                }
                else if(departing && d.Plot>=0 && flightClaims[d.Plot]!=d)
                {
                    // A legacy save can contain overlapping approaches. Recover the
                    // displaced aircraft's cargo and choose a new physical destination.
                    SeedTarget(d,flight,-1);SeedPhase(d,FlightPhase.Staged);changed=true;
                }
            }

            switch (d.Phase)
            {
                case FlightPhase.Parked:
                    d.SearchIn = Math.Max(0, d.SearchIn - dt);
                    break;

                case FlightPhase.Return:
                    if (FlyToward(d, d.Home, dt, d.Airspeed))
                    {
                        d.LiftFrom = d.Height;
                        SeedPhase(d, FlightPhase.Docking);
                    }
                    else AscendSeeder(d,dt);
                    break;

                case FlightPhase.Docking:
                    d.Bank *= (float)Math.Max(0, 1 - dt * 5);
                    d.Height = d.LiftFrom + (SeedParkHeight - d.LiftFrom) * SmoothFlight(d.Age / SeedDockSeconds);
                    if (d.Age >= SeedDockSeconds){
                        if(flight.Count>0)SeedPhase(d,FlightPhase.Transfer);
                        else ParkSeeder(d);
                    }
                    break;

                case FlightPhase.Transfer:
                    if (d.Age < SeedTransferSeconds) break;
                    if (d.SeedReturning || flight.Returning)
                    {
                        if (flight.Returning && state.UnloadSeeder(d.Number) > 0) changed = true;
                        ParkSeeder(d);
                    }
                    else {
                        if(state.LoadSeedOrders(d.Number,d.LoadingSeeds)){
                            SeedPhase(d,FlightPhase.Staged);
                            changed=true;
                        }else ParkSeeder(d);
                        d.LoadingSeeds=null;
                    }
                    break;

                case FlightPhase.Staged:
                case FlightPhase.Approach:
                {
                    if (flight.Count == 0) { StartSeedReturn(d, flight); break; }
                    bool farmerChoosing = d.Plot >= 0 && d.Plot == manual;
                    int next = farmerChoosing ? d.Plot : ClosestSeedPlot(d, flight, manual);
                    if (d.Plot != next) { SeedTarget(d, flight, next); changed = true; }
                    AscendSeeder(d, dt);
                    if (next < 0)
                    {
                        SeedPhase(d, FlightPhase.Staged);
                        FlyToward(d, d.Home, dt, d.Airspeed);
                    }
                    else
                    {
                        if (d.Phase != FlightPhase.Approach) SeedPhase(d, FlightPhase.Approach);
                        if (FlyToward(d, Bed(next), dt, d.Airspeed))
                        {
                            d.LiftFrom = d.Height;
                            SeedPhase(d, FlightPhase.Lower);
                        }
                    }
                    break;
                }

                case FlightPhase.Lower:
                case FlightPhase.AwaitOrder:
                case FlightPhase.Work:
                    if (d.Plot == manual && d.Phase != FlightPhase.Lower)
                    {
                        // Keep the reservation visible to hand sowing until the farmer finishes choosing.
                        if (d.Phase == FlightPhase.Work) SeedPhase(d, FlightPhase.AwaitOrder);
                        break;
                    }
                    if (d.Plot != manual && !state.IsNextSeeder(d.Number) && ClosestSeedPlot(d, flight, manual) < 0)
                    {
                        SeedTarget(d, flight, -1);
                        SeedPhase(d, FlightPhase.Staged);
                        changed = true;
                    }
                    else if (d.Phase == FlightPhase.Lower)
                    {
                        d.Bank *= (float)Math.Max(0, 1 - dt * 4);
                        d.Height = d.LiftFrom + (d.WorkHeight - d.LiftFrom) * SmoothFlight(d.Age / LowerSeconds);
                        if (d.Age >= LowerSeconds) SeedPhase(d, FlightPhase.AwaitOrder);
                    }
                    else if (d.Phase == FlightPhase.AwaitOrder)
                    {
                        if (state.CanPlantSeeder(d.Number, d.Plot)) StartDroneWork(d);
                    }
                    else if (d.Age >= d.WorkSeconds)
                    {
                        int crop = flight.Cargo[0].CropId;
                        if (state.PlantSeeder(d.Number, d.Plot, now))
                        {
                            SeedTarget(d, flight, -1);
                            state.RecordMachineWork(d.Model);
                            LiftDrone(d, "已播" + Crop.All[crop].Name);
                            changed = true;
                        }
                        else if (!state.IsNextSeeder(d.Number)) SeedPhase(d, FlightPhase.AwaitOrder);
                        else { StartSeedReturn(d, flight); changed = true; }
                    }
                    break;

                case FlightPhase.Lift:
                    d.Height = d.LiftFrom + (CruiseHeight - d.LiftFrom) * SmoothFlight(d.Age / LiftSeconds);
                    if (d.Age >= LiftSeconds)
                    {
                        d.Result = "";
                        if (flight.Count > 0) SeedPhase(d, FlightPhase.Staged);
                        else StartSeedReturn(d, flight);
                    }
                    break;

            }

            flight.GroundX = d.Ground.X; flight.GroundY = d.Ground.Y;
            flight.Height = d.Height; flight.HasPosition = true;
            return changed;
        }

        static float SeedDockContact(FieldDrone d, out PointF at, out bool transfer)
        {
            at=d.Home;transfer=d.Phase==FlightPhase.Transfer;
            float distance=SeedDistance(d.Ground,at);
            return SmoothFlight(1-distance/100) * SmoothFlight(1-(d.Height-SeedParkHeight)/11);
        }

        static float SeedBodyScale(float lift,bool main,float contact)
        {
            return .60f+.40f*lift+(main?.27f*contact:0);
        }

        static float SeedSeatOffset(bool main,float contact)
        {
            return contact*(main?0:3);
        }

        bool DockedSeederContains(PointF point)
        {
            Bitmap body=art.MachineIcon(FarmState.SeederDrone);
            foreach(FieldDrone d in fleet)
            {
                if(d.Model!=FarmState.SeederDrone || !SeederResting(d))continue;
                float dx=point.X-d.Ground.X;
                bool main=d.Number<4;
                float dy=point.Y-(d.Ground.Y-d.Height+SeedSeatOffset(main,1));
                float width=d.Width*SeedBodyScale(0,main,1),height=width*body.Height/body.Width;
                if(Math.Abs(dx)>width || Math.Abs(dy)>height)continue;
                double angle=d.Bank*Math.PI/180;
                double u=(dx*Math.Cos(angle)+dy*Math.Sin(angle))/width+.5;
                double v=(-dx*Math.Sin(angle)+dy*Math.Cos(angle))/height+.5;
                if(u>=0&&u<1&&v>=0&&v<1&&body.GetPixel((int)(u*body.Width),(int)(v*body.Height)).A>80)return true;
            }
            return false;
        }

        void DrawSeederIdleLight(Graphics g, FieldDrone d, float h)
        {
            // Vary the radius of a fixed-colour indicator so a resting machine never drifts.
            float radius = 2.5f + .9f * (float)Math.Sin(fleetTime * 2.15 + d.Number);
            float x = d.Width * .16f, y = h * .10f;
            g.FillEllipse(B(Color.FromArgb(173, 118, 174, 100)), x-radius, y-radius, radius*2, radius*2);
            g.FillEllipse(B(Color.FromArgb(246, 250, 195)), x-1.3f, y-1.3f, 2.6f, 2.6f);
        }

        void DrawSeedFreight(Graphics g, FieldDrone d, float h)
        {
            SeedFlight flight = state.GetSeederFlight(d.Number);
            if(d.Phase!=FlightPhase.Transfer){
                if(flight.Cargo.Count>0){
                    WarehouseLot next=flight.Cargo[0];
                    Bitmap packet=next.Premium?premiumPackets[next.CropId]:art.SeedPackets[next.CropId];
                    Sprite(g,packet,-7,h*.29f-3,14,14);
                }
                return;
            }
            int count=flight.Returning?flight.Count:d.LoadingSeeds==null?0:d.LoadingSeeds.Count;
            if(count==0)return;
            int steps=Math.Min(count,FarmState.CellCount);
            double duration=Math.Min(1,1.65/steps), progress=d.Age/SeedTransferSeconds;
            int hub=d.Number<4?0:4+(d.Number-4)/4*4;
            float middle=(SeedDockPoint(hub).X+SeedDockPoint(hub+1).X)/2;
            float side=middle>=d.Home.X?1:-1;
            for(int j=0;j<steps;j++){
                double start=steps==1?0:(1-duration)*j/(steps-1);
                if(progress<start || progress>start+duration)continue;
                int index=steps==1?0:(int)((long)j*(count-1)/(steps-1));
                WarehouseLot lot=null;
                if(flight.Returning){
                    foreach(WarehouseLot cargo in flight.Cargo){
                        if(index<cargo.Quantity){lot=cargo;break;}
                        index-=cargo.Quantity;
                    }
                }else lot=state.WarehouseBag(d.LoadingSeeds[index]);
                if(lot!=null){
                    float p=SmoothFlight((progress-start)/duration);
                    DrawMovingSeedBag(g,d,h,lot,side,flight.Returning?1-p:p,flight.Returning);
                }
            }
        }
        void DrawMovingSeedBag(Graphics g,FieldDrone d,float h,WarehouseLot lot,float side,float p,bool returning)
        {
            float arc=(float)Math.Sin(Math.PI*p);
            float x=side*(1-p)*d.Width*.67f,y=h*.07f-arc*25,size=17+arc*5;
            for(int k=1;k<=3;k++){
                float follow=p+(returning?1:-1)*k*.09f;
                if(follow<=0 || follow>=1)continue;
                float tx=side*(1-follow)*d.Width*.67f,ty=h*.07f-(float)Math.Sin(Math.PI*follow)*25;
                g.FillEllipse(B(Col("8d682e")),tx-1.7f,ty-.5f,3.8f,2.6f);
                g.FillEllipse(B(Col("f5d577")),tx-1.3f,ty-.4f,3,1.8f);
            }
            Bitmap packet=lot.Premium?premiumPackets[lot.CropId]:art.SeedPackets[lot.CropId];
            Sprite(g,packet,x-size/2,y-size/2,size,size);
        }
    }
}

