import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore'
import { db } from '@/config/firebase'
import { Recipe } from '@/types'
// @ts-ignore
import { RECIPES_DATA } from '@shared/recipes'

// Blog yazısındaki tarif kartı/bağlantılarının güncel tarifini sunucuda çözer.
// Kartlar eskiden yalnızca statik listeye bakıyordu: admin panelinden eklenen
// (Firestore id'li) tarifler adsız ve fotoğrafsız, override edilmiş statik
// tarifler ise eski stok fotoğrafla görünüyordu.
export type BlogRecipe = Pick<Recipe, 'name' | 'country' | 'emoji' | 'photo' | 'photoThumb'> & {
  // Tarif yok ya da pasif: sayfası 404 döner, bağlantı verilmemeli
  hidden?: boolean
}
export type BlogRecipeMap = Map<string, BlogRecipe>

const PUBLIC_STATUSES = ['published', 'approved']
const TIMEOUT_MS = 3000

const staticRecipes: Recipe[] = (RECIPES_DATA as any).tr || []
const staticById = new Map(staticRecipes.map((r) => [String(r.id), r]))

function collectRecipeIds(content: unknown): string[] {
  const ids = new Set<string>()
  const walk = (node: any) => {
    if ((node?.type === 'recipeCard' || node?.type === 'recipeLink') && node.attrs?.recipeId) {
      ids.add(String(node.attrs.recipeId))
    }
    ;(node?.content || []).forEach(walk)
  }
  walk(content)
  return Array.from(ids)
}

async function readFirestore(id: string, isStatic: boolean): Promise<any | null> {
  if (isStatic) {
    const snap = await getDocs(query(collection(db, 'recipes'), where('overridesStaticId', '==', id), limit(1)))
    return snap.empty ? null : snap.docs[0].data()
  }
  const snap = await getDoc(doc(db, 'recipes', id))
  return snap.exists() ? snap.data() : null
}

async function resolveRecipe(id: string): Promise<BlogRecipe | undefined> {
  const local = staticById.get(id)
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS)
    })
    const data = await Promise.race([readFirestore(id, !!local), timeout])
    if (!data) return local ?? ({ name: '', hidden: true } as BlogRecipe)
    return { ...data, hidden: data.status != null && !PUBLIC_STATUSES.includes(data.status) } as BlogRecipe
  } catch {
    // Firestore'a ulaşılamadı: tarifi yok sayma, bilinen statik veriyle devam et
    return local
  } finally {
    clearTimeout(timer)
  }
}

export async function resolveBlogRecipes(content: unknown): Promise<BlogRecipeMap> {
  const entries = await Promise.all(
    collectRecipeIds(content).map(async (id) => [id, await resolveRecipe(id)] as const)
  )
  return new Map(entries.filter((e): e is readonly [string, BlogRecipe] => e[1] !== undefined))
}
