import type { LucideIcon } from 'lucide-react-native'
import type { CategoryIconName } from '../../../core/src/lib/constants'
import { CATEGORY_ICON_NAMES } from '../../../core/src/lib/constants'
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

/** A drawing for every icon name a category can store (core's `CATEGORY_ICON_NAMES`); the type requires all of them. */
export const CATEGORY_ICONS: Record<CategoryIconName, LucideIcon> = {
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

export { CATEGORY_ICON_NAMES }

export const categoryIconOf = (icon: string): LucideIcon | undefined => (Object.hasOwn(CATEGORY_ICONS, icon) ? CATEGORY_ICONS[icon as CategoryIconName] : undefined)

/** A category as plain text, where no icon can be drawn (a sentence, a detail line): the emoji of an older one, then the name. */
export const categoryText = (category: { icon: string; name: string }) =>
  categoryIconOf(category.icon) ? category.name : `${category.icon} ${category.name}`
