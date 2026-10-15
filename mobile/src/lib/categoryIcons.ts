import type { LucideIcon } from 'lucide-react-native'
import {
  Baby,
  Banknote,
  BookOpen,
  Briefcase,
  Car,
  Clapperboard,
  Coffee,
  Dog,
  Dumbbell,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Lightbulb,
  Package,
  PartyPopper,
  PiggyBank,
  Pill,
  Plane,
  Receipt,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  TrendingUp,
  Utensils,
} from '@/components/icons'

/**
 * The icons a category can have, by the name stored in its `icon` (the same names as the
 * web app's). Anything else there is an emoji from before icons, and is shown as it is.
 */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  coffee: Coffee,
  'shopping-cart': ShoppingCart,
  car: Car,
  fuel: Fuel,
  house: House,
  lightbulb: Lightbulb,
  'shopping-bag': ShoppingBag,
  shirt: Shirt,
  pill: Pill,
  'heart-pulse': HeartPulse,
  'gamepad-2': Gamepad2,
  clapperboard: Clapperboard,
  plane: Plane,
  'book-open': BookOpen,
  'graduation-cap': GraduationCap,
  'piggy-bank': PiggyBank,
  'trending-up': TrendingUp,
  briefcase: Briefcase,
  gift: Gift,
  banknote: Banknote,
  dog: Dog,
  baby: Baby,
  dumbbell: Dumbbell,
  smartphone: Smartphone,
  receipt: Receipt,
  'party-popper': PartyPopper,
  package: Package,
}

export const CATEGORY_ICON_NAMES = Object.keys(CATEGORY_ICONS)

export const categoryIconOf = (icon: string): LucideIcon | undefined => (Object.hasOwn(CATEGORY_ICONS, icon) ? CATEGORY_ICONS[icon] : undefined)

/** A category as plain text, where no icon can be drawn (a sentence, a detail line): the emoji of an older one, then the name. */
export const categoryText = (category: { icon: string; name: string }) =>
  categoryIconOf(category.icon) ? category.name : `${category.icon} ${category.name}`
