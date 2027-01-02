# Yerel PDF incelemesi

**Hedef** Öğretmen dijital PDF’deki notaları dinlerken çalan notayı ve ölçüyü özgün sayfada izleyebilir. Yazılı akorlar varsa ayrıca dinleyebilir. Uygun belgelerde MusicXML indirebilir.

**Sınırlar** Yalnızca bu depo kullanılır. PDF yerel bellekte kalır. Üretim bağlantısı, otomatik eşlik ve melodiden akor tahmini yoktur. PDF'de ölçülen yatay mesafe vuruşa çevrilmez.

## Geliştirme sırası

- [ ] VPR-01. Önce akor ayrıştırma ve sayfa türü için bağımsız örnekler yaz. Sonra PDF.js metinlerinin koordinatlarını, bas sesini ve şüpheli küçük harfleri koruyan tarayıcı modüllerini ekle. Boş sayfa, tarama ve karışık içerikte güvenli kararı denetle.
- [ ] VPR-02. Copyist'i sabit kaynak sürümü ile ayrı bir Web Worker içinde çağır. Okunamayan ölçü, hatalı XML veya zaman aşımında dışa aktarmayı engelle. Derlenmiş motorun yokluğunu belirt.
- [ ] VPR-03. Sayfa gezinme, yazılı akor seçimi ve yerel rapor ekle. Masaüstü ile telefon genişliğinde gerçek Chromium ve sentetik PDF ile dene. Farklı belgeye geçişte eski rapor kalmadığını ve dışarı istek gitmediğini doğrula.
- [ ] VPR-04. Bağımsız referansı bulunan izinli 30 eserle [iki motoru yerel olarak karşılaştır](benchmark.md). Sentetik örnekleri bu sayıya ekleme.
- [ ] VPR-04A. Satır başındaki ilk akora ait diyez ve bemolleri koru. Aynı dosyalarda değişen ölçüleri denetle.
- [ ] VPR-04B. Çok sesli yazıda bas notasına ait uzatma bağlarını koru. Bağlı ses sürerken takibin sonraki nota başına geçtiğini denetle.
- [ ] VPR-04C. Ortak sapta aynı perdeyi gösteren iki nota başını, çevredeki ritim ve akorlar destekliyorsa tek ses hattında koru.
- [ ] VPR-05. Gerçek cihaz ve öğretmen değerlendirmesinden sonra sonuçları ayrı kaydet. Uygulama entegrasyonu bu planın dışındadır.

## VPR-03B · Özgün sayfada nota takibi

Tek bir Copyist okuması hem MusicXML’i hem sayfa konumlarını verir. Çalma saati MusicXML sürelerinden ilerler. PDF’deki yatay sıra yalnızca konumları ayırt etmeye yarar. Aynı anda çalan notalar ayrı halkalarla gösterilir. Uzatma bağında tek ses sürerken işaret yeni nota başına geçer. Sus başladığında ilgili halka kalkar. Sayfa geçişi için akor adı gerekmez.

Nota başları kesin eşleşmiyorsa yalnız doğrulanmış ölçü çerçevelenir. Sayfa veya ölçü güvenilir değilse konum gösterilmez. Geç çizilen bir sayfada ses sürer ve sayfa hazır olunca yalnız o anki işaretler görünür. Çalmayı durdurmak veya başka PDF açmak bekleyen çizimi geçersiz kılar.

- `npm test` ile uzatma bağı, tekrarlanan perde, sus, eşzamanlı sesler ve belirsiz konumlar sınanır.
- Motor derlendikten sonra `node tests/wasm.mjs` sayfa numaralarını, döndürmeyi ve kırpmayı denetler.
- `node scripts/build.mjs --with-engine` sonrasında `npm run test:browser` iki genişlikte gerçek PDF çizimini, akor dokunuşunu ve akorsuz sayfa geçişini sınar. Dar ekrandaki test çizimi geciktirir.

Örnekler sentetiktir. Aynı akorun farklı yerlerde doğru ölçüye bağlanması VPR-03C’de, eser ve fiziksel cihaz doğrulaması VPR-04 ile VPR-05’te ele alınır.

## VPR-03C · Yazılı akoru sessizce izle

Çalan notanın yeşil halkası ve yazılı akorun turuncu çerçevesi ayrı güncellenir. PDF’deki akor adı kendiliğinden ses üretmez. Dokunma önizlemesinde VPR-03D’deki duraklatma davranışı uygulanır.

- MusicXML’deki akorun başlangıcı, o andaki müzikal konum ve geçerli `divisions` değerine göre dörtlüğe çevrilen `offset` ile hesaplanır. Eksi değer ölçü içinde kalıyorsa kullanılabilir. Susun süresi de bu hesaba katılır.
- Yazı yalnız doğrulanmış sayfa, ölçü ve porteyle eşleştirilir. Kök, akor türü, varsa bas sesi ve aynı portedeki sıra denetlenir. İki aynı akor adı farklı başlangıçlara ve farklı kutulara bağlanabilir. Yatay mesafeden süre hesaplanmaz.
- N.C., doğrulanamayan ölçü, sayfa değişimi ve bitiş önceki vurguyu kaldırır. Yazının hangi ölçüye ait olduğu bilinmiyorsa o sayfanın takibi kapatılır. Tek PDF metin parçasından ayrılan yaklaşık kutular otomatik zaman almaz. Birden fazla eşzamanlı akor adında tek bir simge seçilmez.
- Akor uyuşmazlığında MusicXML indirme kapatılır. Güvenilir notalar çalar, güvenilir akor isimleri elle dinlenebilir. Nota zamanlaması geçersizse çalma da kapatılır.
- Rapor doğrulanmış akorun sayfasını, sistemini, partisini, portesini ve ölçüsünü gösterir. `quarter` eserin, `quarterInMeasure` ölçünün başlangıcından geçen dörtlük sayısıdır. Konumlar sıfırdan başlar. Sayfa, sistem, parti ve ölçü numaraları birden başlar. Tekrar işaretleri açılmaz.

Yeni sentetik sınamada ilk ölçüde Am iki kez yazılıdır. İkinci ölçü Dm ve iki vuruşluk sus ile başlar. N.C. geldiğinde çerçeve kalkar ve sonraki nota duyulur. Testler ayrıca aynı akor sırasının yanlış sayfa veya ölçüde olmasını, geçersiz süreleri ve belirsiz kutuları kapsar.

## VPR-03D · Akoru ayrı dinle ve kaldığın yerden sürdür

Öğretmen çalma sırasında PDF’deki akora veya listedeki karşılığına dokunursa notalar duraklar. Yeşil halka durulan yerde kalır. Turuncu çerçeve seçilen akoru gösterir. Yalnızca o akor 1,4 saniye duyulur. Başka bir akor seçilirse eski ses kesilir ve kayıtlı konum korunur. Klavyede Enter veya boşluk tuşu aynı işlemi başlatır. Yalnızca odaklanmak, sayfa açmak veya vurgunun ilerlemesi akor çalmaz.

- **Devam** önizleme bitince etkinleşir. Notalar ancak düğmeye basıldığında sürer. Uzatma bağıyla tutulan her sesin ve varsa susun kalan süresi korunur. Tekrarlanan akorlar zamana göre ayırt edilir. Partisyonun tekrar işaretleri açılmaz.
- **Durdur** sesleri keser, kayıtlı konumu siler ve ilk sayfaya döner. Başka PDF açmak da eski sesleri, seçimleri ve geç kalan çizimleri iptal eder.
- Belirsiz veya desteklenmeyen işaretler ve N.C. akor sesi üretmez ve süren nota çalımını duraklatmaz. Yalnız akor ve söz içeren belgede açık akorları tek tek dinlemek mümkündür. Nota çalma ve MusicXML indirme kapalı kalır.

Çalma zamanı Web Audio saatinden alınır. Duraklatınca henüz başlamamış sesler de iptal edilir. Devam edildiğinde yarım kalan notalar yalnız kalan süre ve ses düzeyiyle yeniden zamanlanır. Aynı anda tek bir ses akışı çalışır. Otomatik takip klavye odağını değiştirmez.

`npm test` ses zamanlamasını, `npm run test:browser` gerçek PDF ve ses olaylarını, odak ve düğme durumlarını denetler. Tarayıcıdaki erişilebilirlik kontrolü fiziksel iPhone ve tablet üzerindeki VoiceOver denemesinden ayrıdır.

## VPR-04A · Satır başındaki akorun değiştirici işaretleri

İlk akorun önündeki birden çok işaret, her biri aynı anda başlayan ayrı bir nota başıyla açıkça eşleşiyorsa ölçüde kalır. Okuyucunun porte bazında doğruladığı ton donanımı korunur. Bu işlem seslendirme ve görsel takip için kullanılan ortak okuma aşamasındadır. Yazılı akor adlarının davranışı değişmez.

[Motoru hazırlayıp derledikten](benchmark.md#kurulum-ve-çalıştırma) sonra `node tests/wasm.mjs` ile MusicXML ve sayfadaki nota işaretlerini birlikte denetleyin. Örnekler donanımı, akora ait işaretleri, ölçü içindeki tekrarı, natüreli ve sonraki ölçüye geçişi kapsar. Yerel karşılaştırmada aynı PDF ve referans özetlerini kullanın. Derlenen motorun özeti değiştiği için sonuçları yeni bir rapora kaydedin.

## VPR-04B · Çok sesli yazıda uzatma bağları

Ölçü çizgisini aşan bas sesi sürerken üst ses aynı perdeye uğrayabilir. Okuyucu eğrinin iki ucunu, nota saplarının yönünü ve iki sesin ölçü sonuna kadar aynı süreyi doldurduğunu denetler. Üst sesin bağımsız vuruşu korunur. Portenin çok altındaki akorlarda arama alanı, yazılı en alt nota başlarına göre genişler. Bu alanda bağın iki ucu ardışık akorların aynı yükseklikteki bas notalarına ulaşmalıdır.

Sonraki ölçü tek sese düştüğünde Copyist bası ikinci sesten birinci sese geçirebilir. Çalıcı, aynı partide ve portede iki sesten tek sese geçişi yalnızca ölçü çizgisinde kabul eder. Bağın iki işareti, yazılı perde ve zamanlar uyuşmalıdır. MusicXML ve sayfadaki nota başları özgün ses numaralarını korur.

`node tests/wasm.mjs` ses süresini belirleyen `tie` ile yazılı bağı gösteren `tied` işaretlerini denetler. Araya başka bir bas notası, sus veya boşluk giren örnekler yanlış uzatma bağını sınar. `npm run test:browser` üç kez yazılmış beş sesli akorda her sesin yalnız bir kez başladığını ve halkaların sonraki ölçüye taşındığını doğrular. Üst sesin aynı perdeyi ayrıca çaldığı örnekler, sonraki ölçüde bir ve iki sesle denenir. Özel karşılaştırmada bir bağın başlangıcı ve bitişi iki ayrı işaret olarak sayılır.

## VPR-04C · Aynı sapta iki ünison nota

Bir gitar akorunda iki tel aynı sesi verebilir. Bu durumda iki nota başı aynı sapın iki yanında durabilir. Okuyucu, eşit süreli ve kirişli bir dizide bu çiftin her iki yanında başka akorlar arar. Ortak sapı bir kez saydığında ölçü tam doluyorsa ve çelişen bir işaret yoksa iki notayı aynı ses hattına yazar. Sonraki notaya giden ifade bağını korur. Ayrı sap, ek nota kuyruğu veya tek nota başına gelen uzatma bağı varsa mevcut ses ayrımını sürdürür.

`node tests/wasm.mjs` iki nota başının MusicXML’de aynı ses ve sürede kaldığını, ikinci notada `<chord/>` bulunduğunu ve ifade bağının uzatma bağına dönüşmediğini denetler. `npm run test:browser` iki sesin aynı anda başladığını ve işaretlerin birlikte görünüp sonraki notaya geçtiğini sınar. Yazım, süre veya konumlar uyuşmadığında okuyucu yalnız ölçüyü vurgular.

## VPR-04D · Tek sesli eserlerde eksik ve uzayan ölçüler

Okuyucu, tek porteli eserde ölçüleri önce normal kurallarla çözer. Sürelerin uyuşmadığı iki özel durumda yazılı notaları yeniden değerlendirir.

- **Kısa ölçüler.** Çift çizginin ayırdığı iki bölüm bir tam ölçüyü doldurmalı. İkinci bölümün süresi, eserin notalarla yazılı eksik girişinin süresiyle eşleşmeli. Tekrarın bitiminden sonra başlayan kısa bölüm için de aynı giriş süresi aranır. Ölçü birimi değiştiğinde bu bilgi bırakılır.
- **Uzayan ölçü.** İki puandorg arasındaki küçük notalar ancak okuyucu bunlara bağımsız süre verebiliyorsa hesaba katılır. Her küçük notanın altında kendi hecesi olmalı veya nota en az bir dörtlük uzunluğunda olup ardından üç porte aralığından fazla boşluk gelmeli. Normal boydaki notalar tek başına ölçüyü doldurmalı ve sonraki ölçüde aynı zaman işareti yeniden basılmış olmalı. Okuyucu seslerin gerçek sürelerini korur. PDF’de görünmeyen yeni bir zaman işareti eklemez.

**Başlangıç susu bir tahmindir.** 3/4’lük bir eserin başında tekrar işaretinden önceki tam ölçü susunun süresi işaretten tek başına anlaşılamaz. Okuyucu ilk ölçünün kullanılabilir genişliğini aynı satırda arkasından gelen üç düzenli sus ölçüsüyle karşılaştırır. Bir dörtlük girişe uyan dar aralıkta öğretmene uyarı gösterir. Bu aralık MuseScore Studio 4.6.5 ile üretilen alıştırmalarda sınandı. Elle sıkıştırılmış ölçülerde veya başka bir baskıda süreyi öğretmen doğrulamalıdır. Uygun örüntü yoksa tam ölçü süresi değişmez. Tahmin, başka kısa ölçüleri doğrulamak için kullanılmaz.

`node tests/wasm.mjs` nota ve sus sürelerini, tekrar işaretini ve belirsiz örnekleri sınar. `npm run test:browser` tahmin uyarısının belgeyle birlikte değiştiğini ve çözülemeyen ölçüde çalma ile indirmenin kapalı kaldığını doğrular.

**Tekrar parantezi ve takip.** Ölçünün başında, portenin üstündeki kısa çizgi numaralı bir tekrar parantezinin sol ucuyla çakışıyorsa okuyucu bu çizgiyi eksik bir notanın sapı olarak işaretlemez. Yatay çizgi ölçüyü kaplamalı ve altında bitiş numarası bulunmalıdır. Başka bir şüpheli çizgi varsa yalnızca ölçü vurgulanır. Tekrarlar çalma sırasında açılmaz.

## VPR-04E · Çok partili eserlerde seslerin ayrılması

Bir nota sapının yönü, notanın hangi sesle devam ettiğini tek başına belirlemez. Birden fazla parti birlikte yazıldığında okuyucu önce her porteyi zamanlar. Sonra iki ses arasındaki basılmamış boşlukları, nota başlarını, kirişleri ve sapları karşılaştırır.

- **Seslerin devamı.** Ana sesin boşluğuna tam sığan, porte ortasında veya üstünde başlayan bir grup bu sesle devam edebilir. Okuyucu basılı bir susu doldurmaz. Kirişi kesmez ve düzenli, kirişli eşliği alt seste tutar. Birbirini zaman bakımından tamamlayan ve aynı yönde sapları olan akor dizilerini ayrıca denetler.
- **İki portedeki suslar.** Aynı sütunda basılı iki dörtlük sus ve sonraki eşzamanlı girişler, geç başlayan sesin yerini doğrulayabilir. Üst çizgideki sus üst seste kalır.
- **Üst üste binen saplar.** PDF’de aynı düşey çizgi üzerinde iki ayrı sap bulunabilir. Okuyucu dörtlük ile kirişli sekizliği ancak ayrı başlangıç ve bitişleri gösteren iki çizgi varsa ayırır. Birleşik çizginin kendisi yeterli kanıt sayılmaz. Devam eden uzatma bağı korunur.
- **Kılavuz notalar.** Üst partideki küçük, ince saplı ikinci bir çizgi ana sesle birlikte ilerlediğinde okuyucu bu notaları kılavuz olarak yorumlayabilir. Tahmin özette belirtilir. MusicXML’deki `<cue/>` zaman alır, PDF’de izlenir ve ses üretmez. Küçük nota başı tek başına yeterli kanıt değildir. Öğretmen bu yorumu baskıyla karşılaştırmalıdır.
- **Oktav işareti.** MusicXML’in [octave-shift](https://www.w3.org/2021/06/musicxml40/musicxml-reference/elements/octave-shift/) işareti baskıdaki yer değişimini belirtir. Okuyucu aynı partide ve portede eşleşen bir oktavlık işaretlerde XML’deki ses yüksekliğini korur. Eksik veya çakışan işaretlerde, transpozisyonda ve perdesiz notalarda öğretmen kontrolü gerekir.

`node tests/wasm.mjs` özgün alıştırmalarda farklı yazımları karşılaştırır. `npm test` kılavuz notaların zamanını, `npm run test:browser` oktav işaretlerini ve belge değiştiğinde uyarının temizlenmesini denetler. Bağımsız karşılaştırma kuralları değişmedi. Kaynakta nota başı ve sapı gizli sessiz bir kılavuz kayıt varsa bunun PDF’den geri kazanılabileceği varsayılmaz. Bu fark tam eşleşme sayılmaz.

## VPR-04F · Çok partili eserlerde nota takibi

Okuyucu vurguyu PDF’deki nota başına yerleştirir. Ses yüksekliği, uzatma bağları ve çalma süreleri MusicXML’den gelir. Bu adım üretilen MusicXML’i değiştirmez.

- **Ünison.** Aynı perdede birlikte başlayan iki farklı sesin sapları karşıt yöndeyse ve süreleri ayırt edilebiliyorsa her baş kendi süresince vurgulanır. İki sap tek bir nota başını paylaşıyorsa vurgu uzun ses bitene kadar kalır. Aynı saptaki çift nota başlarının ayrı denetimi korunur.
- **Ek çizgi.** İki porte arasındaki orta çizgiyi biraz geçen bir nota için sapın üst porteye dönmesi ve üst portedeki en az iki ayrı nota konumunun ek çizgideki perdeyi doğrulaması gerekir. Bu izin aynı partinin komşu porteleriyle sınırlıdır.
- **Oktav.** Eşleşen oktav işaretlerinin kapsadığı notaların sayfadaki yerini yazılı oktav belirler. İşaret kapandığında takip normal oktava döner.
- **Üçleme.** Motorun tek bir noktalı süreyle ifade edemediği üçleme değerleri kesir olarak taşınır. Örneğin `q1/3` bir dörtlüğün üçte biridir. Aynı ana denk gelen bitiş ve başlangıç tek seferde çizilir.

Eksik, çelişkili veya belirsiz konumlarda okuyucu yalnızca doğrulanmış ölçüyü vurgular. `node --test tests/position.test.mjs` eşleştirme sınırlarını, `node tests/wasm.mjs` PDF’den alınan işaretleri, `npm run test:browser` ise ekrandaki vurguların yerini ve süresini denetler.

Ekran güncellemesi bir saniye kadar geciktiğinde birlikte başlayan seslerin zamanını korumak için okuyucu 1,25 saniyelik sesi önceden planlar. Vurgu ses saatini izler. Durdurma ve akor dinleme işlemleri bekleyen sesleri iptal eder. `node --test tests/playback.test.mjs` gecikmeyi, vurguyu ve iptali birlikte sınar.

## VPR-04G · Çok partili PDF’lerde ölçü sınırları ve ses ayrımı

Bir ölçü çizgisi görünmüyorsa sonraki satırın ölçü numarası tek başına yeterli değildir. Üst partinin yazılı süreleri ve başka bir portedeki tam ses hattı da aynı sınırı desteklemelidir. Okuyucu yalnız bir eksik sınırı, tek bir konumda doğrulayabildiğinde geri getirir. Başları sapın iki yanında duran akoru veya aynı kiriş altındaki notaları bölmez. Satır sonunda tamamlanan ölçü için de süreleri denetler. Bu işlem PDF okunurken yapılır. Karşılaştırma aracı ölçüleri kaydırmaz.

- **Piyano.** Aynı anda başlayan üç ses, üst üste çizilmiş saplar ve iki porte arasında geçen sesler için sap, kiriş, bağ ve süreleri birlikte denetler. Bir sus işaretiyle görünmeyen bekleme süresini ayırır. Boş porteye denk gelen uzatma işaretini yalnız aynı partinin hizalı, ölçü boyu süren sesine taşır.
- **Bağlı bas sesi.** Copyist, piyano alt portesindeki iki sesi 5 ve 6 olarak numaralandırabilir. Sonraki ölçüde yalnız 5 kalırsa 6’dan gelen bağlı notalar yeniden vurulmadan sürer. Her nota için aynı portede perde, nota yazımı ve bitiş anı doğrulanır. Başka bir ses çizgisi de devam ediyorsa okuyucu bu değişimi varsaymaz.
- **Porteler arası uzatma bağı.** Alt portedeki kirişli grubun son notası üst portede yazılabilir. Kısa bağın iki ucu nota başlarına uyuyorsa ve tam bitiş anında aynı perdede tek bir hedef varsa ses oraya kadar uzar. MusicXML’de hedef akor daha önce yazılmış olsa bile sesler müzikal sırada işlenir. Ekrandaki iki nota başı kendi ses numaralarını korur.
- **Küçük notalar.** Küçük yazı tek başına sessizlik anlamına gelmez. Aynı perdede uzatma bağıyla gelen tam boy nota sürerken, ayrı sapı ve eşlikte doğrulanan başlangıcı olan küçük nota kendi süresinde çalar. Ana sesin ritmini tekrarlayan kılavuzlar ayrı bir seste sürelerini korur ve ses üretmez. Zamanı belirsiz süsleme varsa öğretmen incelemesi gerekir.
- **Parmak numarası.** Önceki parmak işareti ve son notanın bağımsız sapı doğrulanırsa, parmak numarası olarak okunan 5 aynı zamanda sahipsiz beşleme sayılmaz. Tek başına kalan rakam incelemede kalır.
- **Kiriş üstündeki parmak dizileri.** Porteler arası geçişin ardından gelen 1 ve 4, yanlış bir süre oranı oluşturabilir. İki kirişteki rakamlar ayrı ayrı nota başlarına hizalanıyorsa ve yazılı süreler ölçüyü tam dolduruyorsa okuyucu parmak numaralarını korur. Eksik dizi bu düzeltme için yeterli olmaz.

`node tests/wasm.mjs` sentetik PDF’lerden üretilen MusicXML’de ölçüleri, sesleri, süreleri ve bağları denetler. `npm run test:browser` iki sayfadaki başlangıç zamanlarını, bağlı sesin devamını, küçük notanın ayrı başlangıcını ve sessiz kılavuzları sınar. Karşılaştırmada görünür izi olmayan referans notaları da sayılır. Okuyucu bu notaları tahmin etmez.
