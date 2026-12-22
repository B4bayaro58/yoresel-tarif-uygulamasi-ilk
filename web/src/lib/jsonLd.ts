// JSON-LD'yi bir <script> etiketinin içine güvenle basmak için serileştirir.
// JSON.stringify `<`, `>` ve `&` karakterlerini kaçışlamaz; tarif adı gibi
// kullanıcıdan gelebilen bir alandaki `</script><script>…` metni etiketi kapatıp
// sayfada kod çalıştırır (kalıcı XSS). Bu karakterler JSON içinde unicode kaçış
// biçiminde yazılınca anlamları değişmez ama HTML ayrıştırıcısı onları görmez.
// Not: değiştirme metninde ters eğik çizgi iki kez yazılmalı; tek yazılırsa
// derlemede yine `<` olur ve kaçış hiçbir şey yapmaz (blog sayfasındaki eski hata).
export function jsonLdHtml(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
}
