import { Recipe } from '@/types'
// @ts-ignore
import { RECIPES_DATA } from '@shared/recipes'

const staticIds = new Set<string>(((RECIPES_DATA as any).tr || []).map((r: Recipe) => String(r.id)))

// Override edilmiş statik tarif iki adreste açılıyor: statik id
// ("konya-arabasi-corbasi") ve Firestore doküman id'si. İkisi de kendini asıl
// sayfa gösterince Google bunları kopya içerik sayabilir; asıl adres her zaman
// site haritasındaki statik id'dir. Yalnızca sunucu tarafında kullanın
// (tüm tarif kataloğunu içe aktarıyor).
export function canonicalRecipeId(recipe: { id: string | number; overridesStaticId?: unknown }): string {
  const staticId = recipe.overridesStaticId == null ? '' : String(recipe.overridesStaticId)
  return staticIds.has(staticId) ? staticId : String(recipe.id)
}

export function canonicalRecipePath(recipe: { id: string | number; overridesStaticId?: unknown }): string {
  return `/recipes/${encodeURIComponent(canonicalRecipeId(recipe))}`
}
