# VPR-04 · Aynı PDF ile iki okuyucuyu karşılaştırma

Bu deney çevrimdışı çalışan geliştirme aracıdır. Web uygulamasına eklenmez. Kaynakları, izin kaydını ve raporu depo dışında özel bir klasörde tutun. Araç dosya yüklemez. Yerel raporda dosyayı tanıtabilecek kaynak ve izin açıklamaları bulunduğu için bu raporu olduğu gibi yayımlamayın.

## Deneyden önce

1. Eserleri motorların sonuçlarına bakmadan belirleyin. Her eser için kullanım iznini, baskıyı ve kaynak MusicXML dosyasının nereden geldiğini doğrulayın. Önceden hazırlanmış bir nota dosyasından basılan PDF için kaynak dosyayı referans olarak kullanabilirsiniz. Görünür partilerin, ölçülerin ve akorların çıktıda korunduğunu kontrol edin.
2. İki okuyucunun ürettiği XML’leri ve bu çıktılara dayanan düzeltmeleri referans olarak kullanmayın. Uygulama bilinen üretici adlarını denetler. Bir dosyanın bağımsızlığını veya lisansını kendiliğinden ispatlayamaz.
3. Bağımsız bir eserin tarama kopyasını aynı satırdaki `scan` alanına ekleyin. Sayfa sayısı eşleşmelidir. Dijital sayfadan oluşturduğunuz görüntü kopyasını raporda açıkça belirtin. Aynı eserin bölümlerini, düzenlemelerini ve test için üretilen örnekleri yeni eser olarak saymayın.
4. Tek sesli, yazılı akorlu ve çok sesli gitar örneklerini ayrı gruplarda tutun. Her grubun büyüklüğünü ve varsa hedef dağılımdan sapmasını açıklayın.

Örnek bir kayıt aşağıdaki biçimdedir. Her alanı gerçek yerel bilgilerle doldurun. Dosya yolları listenin bulunduğu klasöre göredir. Liste, 1 ile 30 farklı eser içerir.

```json
[
  {
    "id": "E01",
    "group": "guitar",
    "kind": "real",
    "source": "Eser, baskı ve kaynak numarası",
    "permission": "Kullanım izninin dayanağı",
    "reference": "E01.mxl",
    "reference_source": "Bağımsız kaynak ve kontrol yöntemi",
    "independent": true,
    "pdf": "E01.pdf",
    "scan": "E01-scan.pdf"
  }
]
```

`scan` isteğe bağlıdır. Tekrarlanan kimlikler, kaynaklar, PDF baytları veya aynı müzik olaylarını içeren referanslar deneyi başlatmaz. Dosyalar tek tek belleğe alınır. Her iki motor aynı salt okunur geçici PDF'yi kullanır. Dosya özeti her çalıştırmadan sonra kontrol edilir. İşlem bittiğinde geçici çıktılar temizlenir.

## Kurulum ve çalıştırma

Linux, Python 3.11 veya üstü, Node.js 22.16 veya üstü, Poppler `pdfinfo`, Rust ve yerel Audiveris 5.11.0 gerekir. Python tarafı yalnızca standart kütüphaneyi kullanır. [Audiveris sürümü](https://github.com/Audiveris/audiveris/releases/tag/5.11.0) ve [komut satırı seçenekleri](https://audiveris.github.io/audiveris/_pages/guides/advanced/cli/) dağıtımına göre çalıştırılabilir dosyanın yolunu belirtin. Yazılı akorlar için Tesseract'ın eski tanıma motorunu da destekleyen yerel `eng.traineddata` gerekir.

İlk derlemede Git ve internet bağlantısı gerekir. Hazırlık komutu [Copyist’in sabit sürümünü](https://github.com/fermata-music/copyist/tree/8bac1eed9af40f34ad83620416a8b6e4ab33a801) (MIT veya Apache-2.0) `engine/.copyist` altında hazırlar. Sırayla [satır başı işaretleri](../engine/patches/opening-accidentals.patch), [uzatma bağları](../engine/patches/printed-ties.patch), [ortak saptaki ünison notalar](../engine/patches/beamed-unison.patch), [tek sesli ölçü süreleri](../engine/patches/solo-rhythm.patch), [çok partili eserlerde ses ayrımı](../engine/patches/ensemble-voices.patch), [nota başlarının takibi](../engine/patches/note-positions.patch), [kılavuz notalarla porteler arasındaki üçlemeler](../engine/patches/ensemble-timing.patch) ve [ölçü sınırlarıyla çok sesli piyano yazımı](../engine/patches/ensemble-boundaries.patch) için düzeltmeleri uygular ve kaynak ağacını doğrular. Cargo önbelleğindeki kaynakları değiştirmez. Sonraki çalıştırmalarda aynı kopyayı çevrimdışı denetler. Sürüm veya yama değiştiyse önce bu klasörü inceleyip başka bir yere taşıyın ve hazırlığı yeniden çalıştırın.

```sh
rustup target add wasm32-unknown-unknown
python3 -B scripts/prepare-copyist.py
cargo build --manifest-path engine/Cargo.toml --release --locked --target wasm32-unknown-unknown
node tests/wasm.mjs
python3 -B -m unittest discover -s bench -v
export AUDIVERIS=/opt/audiveris/bin/Audiveris
export TESSDATA_PREFIX=/yerel/tessdata
python3 -B bench/benchmark.py ../ozel/liste.json ../ozel/sonuc.json
```

Her motor ayrı süreçte çalışır. Varsayılan süre sınırı her işlem için 240 saniyedir. `--timeout` ile değişir. `--workers 1` tek çift çalıştırır. En fazla üç çift eşzamanlı çalışabilir. Zaman karşılaştırması için makine, yük, OCR verisi ve eşzamanlılık aynı kalmalıdır. `--variant digital` yalnız dijital dosyaları, `--variant scan` her eserin tarama kopyasını işler. Varsayılan durumda iki tür ayrı ayrı raporlanır.

Çıkış kodu 1 girdi veya ortam hatasını, 2 eksik kapsamı, eksik okumayı veya bir fark bulunduğunu gösterir. Kod 2 durumunda rapor yazılır. 0, 30 eserin istenen tüm kopyalarında karşılaştırılan olayların her iki motorla tam eşleştiğini gösterir. Eski raporun üzerine yazılmaz.

## Kesintiden sonra devam etme

Uzun bir ölçümde baştan itibaren `--resume` kullanın. İş kesilirse aynı komutu aynı özel klasörde yeniden çalıştırın.

```sh
python3 -B bench/benchmark.py ../ozel/liste.json ../ozel/sonuc.json --resume --workers 3 --timeout 360
```

İki motor bir PDF üzerinde işini bitirince sonuç hemen `sonuc.json.progress` klasörüne kaydedilir. Sırada daha önce gelen yavaş bir belge diğer sonuçların kaydını geciktirmez. Yeniden başlattığınızda yarım kalan çiftler iki motorla tekrar çalışır. Tamamlanmış ret ve zaman aşımı sonuçları da korunur. Yeni deneme için başka bir rapor adı seçin.

Kaynak listesi, seçilen PDF ve referansların içerikleri, motor sürümleri, karşılaştırma kodu, süre sınırı veya işçi sayısı değiştiğinde eski ölçümler kullanılmaz. OCR verisini de doğrulayabilmek için `TESSDATA_PREFIX` ile kullanılan `eng.traineddata` klasörünü açıkça belirtin. Bozuk kayıtla nihai rapor oluşturulmaz. Bu seçenek yerel Linux dosya sisteminde sabit bağlantı desteği gerektirir.

Ara kayıtlar özel raporla aynı gizlilikte saklanmalıdır. PDF ve MusicXML içerikleri ara kayıtlara girmez. Geçici işlem klasörünü (`TMPDIR`) de depo dışında tutun. Ölçüm yardımcı işlemi kesilirse yarım sonuç kaydedilmez. Nihai raporun üzerine yazılmaz. Seçenek kullanılmadığında ara kayıt oluşturulmaz.

## Raporu okuma

- `meta` motor sürümünü, Copyist kaynak revizyonunu, derlenmiş WebAssembly dosyasının özetini ve deney ayarlarını taşır. `rows` her belgedeki PDF ve referans özetlerini, iki motorun durumunu, ölçü farklarını ve sayaçlarını içerir.
- `summary.digital` ile `summary.scan` ayrı tutulur. `exact` bütün karşılaştırılan olayları eşleşen ve eksik okuma uyarısı bulunmayan belge sayısıdır. `read` yalnız çıktının okunabildiğini ve ölçü diziliminin karşılaştırılabilir olduğunu gösterir.
- `counts` içindeki her üçlü sırasıyla beklenen, üretilen ve eşleşen olay adetleridir. Eşleşen sayısını beklenene bölmek kapsama oranını, üretilene bölmek kesinliği verir. Payda sıfırsa oran tanımsızdır. Referanslı bir belge reddedilirse beklenen sayılar toplamda korunur. Kullanılabilir çıktı yoksa o belge için eşleşme yazılmaz. Bu sonuç motorun gerçekte hiçbir nota algılamadığı anlamına gelmez.
- `wrong_bars` birden başlayan parti ve ölçü sıra numaralarını verir. Sıralama kayarsa sonraki ölçüler de etkilenebilir. Otomatik yeniden hizalama yapılmaz. `measure` karşılıklı ölçü varlığını, `span` yazılı uzunluğu ölçer. Birden çok partide her partinin ölçüsü ayrı sayılır.
- `bar_differences` her farkı parti ve ölçü sırasına göre listeler. `missing` ve `extra` içindeki anahtarlar porte numaralarıdır. `bar` tüm ölçüye ait sayaçları içerir. `structure` eksik veya fazla parti ve ölçüleri ayırır. Bir yanlış nota birden çok sayacı etkileyebileceği için bu sayıları toplamayın.
- `cue` sessiz kılavuz notanın perdesini, başlangıcını ve süresini karşılaştırır. Sesli notaya dönüştürülen bir kılavuz nota, perde ve süre aynı kalsa da ölçü eşleşmesini bozar. `grace_bars` süre verilemeyen süslemelerin parti ve ölçü sıralarını gösterir. Bu durumda çıktı bütünüyle reddedilir.
- Copyist'in `unread_bars` alanı dışa aktarımda susla doldurulan yerleri de gösterir. Sayfa, porte, ölçü etiketi ve varsa işaret sınıfı kaydedilir. Motorun ölçü etiketi eksik ölçüyle başlayan bir eserde sıfır olabilir. Bu etiketi doğrudan XML sıra numarasıyla eşitlemeyin.
- `note` aynı parti, ölçü ve portede yazılı perde, başlangıç ve sürenin birlikte tutmasını gerektirir. `pitch`, `onset` ve `duration` bunları kendi başlarına sayar. `tie` uzatma bağını, `rest` sus başlangıcını ve uzunluğunu kaydeder. `voice` ölçüde ses veren farklı ses hatlarının sayısını, `line` numaradan bağımsız olarak aynı ses hattındaki notaların grubunu, `simultaneous` aynı portede beraber başlayan notaları karşılaştırır.
- `written_only.symbol` akorun kimliğini, `written_only.harmony` kimlik ile zamanı birlikte sayar. Bu iki sayaç yalnız yazılı akor içeren referansları kullanır. Akorsuz esere eklenen yanlış simgeler `spurious_symbols` alanındadır. N.C. ayrı sayılır.
- `failed_pages` kullanılabilir tam belge dışa aktarımı bulunmayan dosyaların sayfa toplamıdır. Motorun tek tek hangi sayfaları reddettiğini göstermez. `flagged_pages` okunabilen dosyalardaki belirli sayfa uyarılarını sayar. `partial`, `structure-mismatch`, motor hataları, birden çok çıktı ve geçersiz XML, tam eşleşme sayılmaz.
- `performance` süreç başlatma dahil duvar saati süresini (ms) ve Linux `wait4` tepe RSS değerini (KiB) ayrı verir. Bellek ölçümü tarayıcının veya telefonun toplam tüketimini göstermez. Süreye hatayla sonuçlanan işlemler dahildir.

## Sınırlar

[MusicXML 4.0](https://www.w3.org/2021/06/musicxml40/musicxml-reference/) içindeki yazılı olaylar karşılaştırılır. Karşılaştırma `score-partwise` yapısını ve UTF-8 XML veya standart sıkıştırmalı (DEFLATE veya sıkıştırmasız) MXL dosyalarını destekler. Süreler kesir olarak dörtlük cinsinden hesaplanır. Gizli notalar ve suslar zamanı ilerletir, basılı olay sayısına girmez. Tekrarlar açılmaz, duyulan perdeye aktarım yapılmaz. Bütün görsel işaretler, sözler ve çalgı nüansları denetlenmez. Desteklenmeyen çarpma notası, belirsiz akor türü, eksik süre ve boş ölçü için tahmin üretilmez. Referanstaki bu hatalar deneyi durdurur. Motor çıktısındaki bu hatalar yalnız ilgili sonucu kullanılamaz kılar ve nedeni kaydedilir.
