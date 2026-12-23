import type { Metadata } from 'next'
import { cache } from 'react'
import { notFound } from 'next/navigation'
import { doc, getDoc, Timestamp } from 'firebase/firestore'
import { db } from '@/config/firebase'
import { Recipe } from '@/types'
import { getOverrideRecipe } from '@/lib/overridePhoto'
import { canonicalRecipePath } from '@/lib/recipePath'
import { buildRecipeJsonLd } from '@/lib/recipeJsonLd'
import { jsonLdHtml } from '@/lib/jsonLd'
import RecipeDetailClient from './RecipeDetailClient'
// @ts-ignore
import { getRecipeIntro } from '@shared/recipeIntros'
// @ts-ignore
import { RECIPES_DATA } from '@shared/recipes'

// Firestore'dan gelen `createdAt`/`updatedAt` ham `Timestamp` nesnesi olarak
// geliyor — Server Component'ten Client Component'e prop olarak geçerken
// React dev modunda "Only plain objects..." uyarısı basıyor (bkz.
// web/src/app/page.tsx'teki aynı düzeltme, kök neden orada tespit edildi).
function toPlainRecipe(recipe: Recipe): Recipe {
  const plain = { ...recipe } as Record<string, unknown>
  if (plain.createdAt instanceof Timestamp) plain.createdAt = plain.createdAt.toDate().toISOString()
  if (plain.updatedAt instanceof Timestamp) plain.updatedAt = plain.updatedAt.toDate().toISOString()
  return plain as unknown as Recipe
}

const localRecipes: Recipe[] = (RECIPES_DATA as any).tr || []

// Admin panelinden pasife alınmış tarif (ör. status 'inactive' bir override)
// listelerde ve site haritasında gizli; doğrudan linkle de açılmamalı.
const PUBLIC_STATUSES = ['published', 'approved']
function isHidden(recipe: Recipe): boolean {
  const status = (recipe as any).status
  return status != null && !PUBLIC_STATUSES.includes(status)
}

// 1 saat — anasayfadakiyle aynı gerekçe (bkz. web/src/app/page.tsx): sorgu
// trafikten bağımsız, en fazla saatte bir çalışır.
export const revalidate = 3600

// `generateMetadata` ve sayfa bileşeni aynı tarifi ayrı ayrı isteyecek --
// React'in `cache()`'i aynı istek içinde bu ikisini tek bir Firestore
// okumasına indirger (Next.js'in `fetch()` için yaptığı otomatik
// memoization'ın Firestore SDK'sı için elle yapılan karşılığı).
//
// Statik bir tarif id'siyse (ör. "adana-kebap") önce override var mı diye
// bakılıyor -- eskiden burada doğrudan statik veri döndürülüyordu, admin
// panelinden fotoğrafı/bilgisi güncellenmiş bir tarif için meta açıklaması
// ve (şimdi eklenen) JSON-LD hâlâ eski statik veriyi gösterirdi.
const fetchRecipe = cache(async (id: string): Promise<Recipe | undefined> => {
  const local = localRecipes.find((r) => r.id === id)
  if (local) {
    try {
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000))
      const override = await Promise.race([getOverrideRecipe(id), timeout])
      return override ? toPlainRecipe(override) : local
    } catch {
      return local
    }
  }

  try {
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000))
    const snap = await Promise.race([getDoc(doc(db, 'recipes', id)), timeout])
    if (snap.exists()) return toPlainRecipe({ id: snap.id, ...snap.data() } as Recipe)
  } catch {
    // Firestore'a ulaşılamadı / zaman aşımı — genel metadata'ya düş
  }
  return undefined
})

// Giriş metni statik tarif id'sine göre tutuluyor; override edilmiş tarifin
// Firestore doküman id'si farklı olduğundan overridesStaticId'ye de bakılır.
function introFor(recipe: Recipe): string | null {
  return getRecipeIntro(String(recipe.id)) || getRecipeIntro(String((recipe as any).overridesStaticId ?? ''))
}

// Next.js Türkçe karakterli segmenti kodlanmış verebiliyor ("edirne-gulla%C3%A7");
// statik id'lerle eşleşmesi için çözülür. Zaten çözülmüşse değişmez.
function decodeId(raw: string): string {
  try { return decodeURIComponent(raw) } catch { return raw }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = decodeId((await params).id)
  const recipe = await fetchRecipe(id)

  if (!recipe || isHidden(recipe)) {
    return { title: 'Tarif Bulunamadı — Yöresel Tarif' }
  }

  const intro = introFor(recipe)
  const description = intro
    ? intro.split('\n\n')[0].slice(0, 155).replace(/\s+\S*$/, '') + '…'
    : `${recipe.name} tarifi — ${recipe.country}${recipe.city ? `, ${recipe.city}` : ''}. ${recipe.prepTime} dakikada hazırlanır. Malzemeler, yapılış adımları ve daha fazlası Yöresel Tarif'te.`

  return {
    title: `${recipe.name} Tarifi — Yöresel Tarif`,
    description,
    alternates: { canonical: canonicalRecipePath(recipe) },
    // Tanıtım yazısı olmayan tarif sayfası yalnızca malzeme+adım (~150-250
    // kelime); AdSense "düşük değerli içerik" reddinde (2026-11) bu ince
    // sayfaların çokluğu sebep görüldü. Sayfa ziyaretçiye açık kalır, Google
    // dizine almaz; intro eklenince otomatik indekslenir (sitemap.ts aynı kural).
    robots: intro ? undefined : { index: false, follow: true },
    openGraph: {
      title: `${recipe.name} Tarifi`,
      description,
      images: recipe.photo ? [{ url: recipe.photo }] : undefined,
      type: 'article',
    },
  }
}

export default async function RecipeDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const id = decodeId((await params).id)
  const recipe = await fetchRecipe(id)
  if (recipe && isHidden(recipe)) notFound()

  return (
    <>
      {recipe && (
        <script
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: jsonLdHtml(buildRecipeJsonLd(recipe)) }}
        />
      )}
      <RecipeDetailClient initialRecipe={recipe ?? null} intro={recipe ? introFor(recipe) : null} />
    </>
  )
}
