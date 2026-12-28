# Yerel PDF incelemesi

**Hedef** Öğretmen dijital PDF’deki notaları dinlerken çalan notayı ve ölçüyü özgün sayfada izleyebilir. Yazılı akorlar varsa ayrıca dinleyebilir. Uygun belgelerde MusicXML indirebilir.

**Sınırlar** Yalnızca bu depo kullanılır. PDF yerel bellekte kalır. Üretim bağlantısı, otomatik eşlik ve melodiden akor tahmini yoktur. PDF'de ölçülen yatay mesafe vuruşa çevrilmez.

## Geliştirme sırası

- [ ] VPR-01. Önce akor ayrıştırma ve sayfa türü için bağımsız örnekler yaz. Sonra PDF.js metinlerinin koordinatlarını, bas sesini ve şüpheli küçük harfleri koruyan tarayıcı modüllerini ekle. Boş sayfa, tarama ve karışık içerikte güvenli kararı denetle.
- [ ] VPR-02. Copyist'i sabit kaynak sürümü ile ayrı bir Web Worker içinde çağır. Okunamayan ölçü, hatalı XML veya zaman aşımında dışa aktarmayı engelle. Derlenmiş motorun yokluğunu belirt.
- [ ] VPR-03. Sayfa gezinme, yazılı akor seçimi ve yerel rapor ekle. Masaüstü ile telefon genişliğinde gerçek Chromium ve sentetik PDF ile dene. Farklı belgeye geçişte eski rapor kalmadığını ve dışarı istek gitmediğini doğrula.
- [ ] VPR-04. Bağımsız referansı bulunan izinli 30 eserle iki motoru karşılaştır. Sentetik örnekleri bu sayıya ekleme.
- [ ] VPR-05. Gerçek cihaz ve öğretmen değerlendirmesinden sonra sonuçları ayrı kaydet. Uygulama entegrasyonu bu planın dışındadır.

## VPR-03B · Özgün sayfada nota takibi

Tek bir Copyist okuması hem MusicXML’i hem sayfa konumlarını verir. Çalma saati MusicXML sürelerinden ilerler. PDF’deki yatay sıra yalnızca konumları ayırt etmeye yarar. Aynı anda çalan notalar ayrı halkalarla gösterilir. Uzatma bağında tek ses sürerken işaret yeni nota başına geçer. Sus başladığında ilgili halka kalkar. Sayfa geçişi için akor adı gerekmez.

Nota başları kesin eşleşmiyorsa yalnız doğrulanmış ölçü çerçevelenir. Sayfa veya ölçü güvenilir değilse konum gösterilmez. Geç çizilen bir sayfada ses sürer ve sayfa hazır olunca yalnız o anki işaretler görünür. Çalmayı durdurmak veya başka PDF açmak bekleyen çizimi geçersiz kılar.

- `npm test` ile uzatma bağı, tekrarlanan perde, sus, eşzamanlı sesler ve belirsiz konumlar sınanır.
- Motor derlendikten sonra `node tests/wasm.mjs` sayfa numaralarını, döndürmeyi ve kırpmayı denetler.
- `node scripts/build.mjs --with-engine` sonrasında `npm run test:browser` iki genişlikte gerçek PDF çizimini, akor dokunuşunu ve akorsuz sayfa geçişini sınar. Dar ekrandaki test çizimi geciktirir.

Örnekler sentetiktir. Aynı akorun farklı yerlerde doğru ölçüye bağlanması VPR-03C’de, eser ve fiziksel cihaz doğrulaması VPR-04 ile VPR-05’te ele alınır.
