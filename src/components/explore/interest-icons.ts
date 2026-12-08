import {
  Camera,
  Compass,
  Flame,
  Landmark,
  MountainSnow,
  Music,
  PawPrint,
  ShoppingBag,
  Trees,
  UtensilsCrossed,
  Waves,
} from "lucide-react";
import type { InterestId } from "@/lib/explore";

export const INTEREST_ICONS: Record<InterestId, typeof Trees> = {
  nature: Trees,
  adventure: MountainSnow,
  heritage: Landmark,
  spiritual: Flame,
  food: UtensilsCrossed,
  wildlife: PawPrint,
  relax: Waves,
  nightlife: Music,
  shopping: ShoppingBag,
  photography: Camera,
  offbeat: Compass,
};
