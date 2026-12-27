# Yerel PDF incelemesi

**Hedef** Bir öğretmenin dijital nota PDF'sinde yazılı akorları bulması, belirsiz sonuçları sayfa üzerinde kontrol etmesi ve uygun belgelerde MusicXML elde etmesi.

**Sınırlar** Yalnızca bu depo kullanılır. PDF yerel bellekte kalır. Üretim bağlantısı, otomatik eşlik ve melodiden akor tahmini yoktur. PDF'de ölçülen yatay mesafe vuruşa çevrilmez.

## Geliştirme sırası

- [ ] VPR-01. Önce akor ayrıştırma ve sayfa türü için bağımsız örnekler yaz. Sonra PDF.js metinlerinin koordinatlarını, bas sesini ve şüpheli küçük harfleri koruyan tarayıcı modüllerini ekle. Boş sayfa, tarama ve karışık içerikte güvenli kararı denetle.
- [ ] VPR-02. Copyist'i sabit kaynak sürümü ile ayrı bir Web Worker içinde çağır. Okunamayan ölçü, hatalı XML veya zaman aşımında dışa aktarmayı engelle. Derlenmiş motorun yokluğunu belirt.
- [ ] VPR-03. Sayfa gezinme, yazılı akor seçimi ve yerel rapor ekle. Masaüstü ile telefon genişliğinde gerçek Chromium ve sentetik PDF ile dene. Farklı belgeye geçişte eski rapor kalmadığını ve dışarı istek gitmediğini doğrula.
- [ ] VPR-04. Bağımsız referansı bulunan izinli 30 eserle iki motoru karşılaştır. Sentetik örnekleri bu sayıya ekleme.
- [ ] VPR-05. Gerçek cihaz ve öğretmen değerlendirmesinden sonra sonuçları ayrı kaydet. Uygulama entegrasyonu bu planın dışındadır.
