# Sürüm notları (Türkçe)

[CHANGELOG.md](../CHANGELOG.md) dosyasındaki sürüm notlarının çevirisi; güncellemeden sonra “Whispmind'daki yenilikler”
penceresinde gösterilir. Bu dosyada bulunmayan bir sürüm İngilizce gösterilir.

## [6.4.1] - 2026-12-29

Whispmind 6.4.1 Türkçe ve Arapça konuşuyor: arayüzün tamamında, e-postalarında, bilgisayar ve telefon uygulamalarında.
Tarihler “yarın 9'da” veya “غدًا الساعة 9” diye yazılabilir, arama sözcükleri insanların yazdığı gibi bulur, asistan da
her iki dilde kısa komutları anlar. Arapçada her şey sağdan sola gider. Artık her dilde, bir sayfadaki her blok ilk
harfinin yönüne göre sağdan veya soldan başlar. Almanca, Fransızca, İspanyolca ve İtalyancada yaklaşık 2.600 metin
yeniden okundu ve daha anlaşılır hale getirildi. Ayrıca iPhone ve iPad için, kendi Apple hesabınızla imzaladığınız bir
uygulama var; ancak çoğu kişi için orada daha iyi yol, Whispmind'ı ana ekrana eklemektir. Bu sürümde yalnızca
Whispmind'ın kendi değişiklikleri var: 6.4.1 numarası kendisine ait, içerdiği en yeni Nootion sürümü ise hâlâ 6.4.0.

Güncellemeden önce bilinmesi gerekenler: Her güncellemeden önce olduğu gibi veri klasörünü yedekleyin. Bu sürümde
veritabanı geçişi yok ve arama dizini yeniden oluşturulmuyor: Sayfalarınız, veritabanlarınız, sohbetleriniz ve
ayarlarınız olduğu gibi kalır, kimsenin yeniden oturum açması gerekmez. Herkesin dili aynı kalır; Türkçe ve Arapça
**Hesabım › Dil** bölümünden seçilir. Yalnızca oturum açmamış kişiler, örneğin herkese açık bir sayfanın ziyaretçileri,
tarayıcıları bu dillerden birini istiyorsa onu seçmeden de görebilir. Güncellemeden sonra açık olan tüm sekmeleri
yeniden yükleyin: Eski bir sekme yeni dilleri tanımaz ve başka bir pencerede bunlardan birini seçerseniz hata verip
durabilir. Almanca, Fransızca, İspanyolca ve İtalyancada bazı düğmelerin ve ayarların adı değişti. Türkçe bir sayfadaki
Arapça veya İbranice bir paragraf artık sağda durur; yalnızca görünüşü değişir, sayfanın içeriğine dokunulmaz. Birlikte
gelen eklentiler sunucuyla birlikte güncellenir. 6.4.0 sürümünün Android ve masaüstü uygulamaları yeni sunucuyla
çalışmaya devam eder; sunucu listesi, menüler ve widget'lar gibi kendi metinlerinin de Türkçe veya Arapça olması için
onları da güncelleyin.

6.4.0 sürümüne geri dönebilirsiniz, bunun için o yedek gerekmez. Dönmeden önce, Türkçe veya Arapça kullananlar başka bir
dil seçmeli: 6.4.0 bu iki dili tanımaz. Başka bir dil seçilene kadar bu kişilere uygulamayı İngilizce gösterir, e-posta
göndermez ve biri onlardan bahsettiğinde haber vermez. Geri döndükten sonra açık olan tüm sekmeleri yeniden yükleyin.

### Added

- Diller: Türkçe ve Arapça; arayüzde, asistanda, birlikte gelen eklentilerde, e-postalarda, hazır şablonlarda, demo
  sayfasında ve bilgisayar, Android, iPhone ve iPad uygulamalarında. Emojilerin adları bu dillerde İngilizce kalıyor.
  Sürüm notları bu sürümden itibaren çevriliyor (docs/TRANSLATING.md).
- Arapça: Kenar çubuğu sağda olmak üzere arayüzün tamamı sağdan sola gider; tablolar, takvimler, zaman çizelgeleri ve
  e-postalar da öyle. Kod, formüller ve web adresleri soldan sağa kalır. Tarihlerde ve sayılarda 0'dan 9'a kadar olan
  rakamlar ve miladi takvim kullanılır; sayı hücrelerinde Arapça klavyenin rakamları da okunur (docs/TRANSLATING.md,
  docs/DATABASES.md).
- Sözcüklerle yazılan tarihler: “yarın 9'da”, “3 gün sonra”, “غدًا الساعة 9” ve “بعد يومين”, bir tarihin sözcüklerle
  yazılabildiği her yerde anlaşılır; uygulamayı hangi dilde kullandığınız fark etmez (docs/TRANSLATING.md).
- Onay kutuları: “evet” ve “نعم”, bir CSV dosyası içe aktarılırken, bir sütun onay kutusu sütununa dönüşürken veya
  bunları bir düğme ya da rutin yazdığında, “yes” gibi kutuyu işaretler.
- Asistan: Yapay zekâ hizmetine sormadan tanıdığı sözler, örneğin evet ve hayır, “geri al” (“تراجع”) ve “hatırlat”
  (“ذكرني”), artık Türkçe ve Arapça da çalışıyor, ister yazın ister söyleyin. Bu iki dilde, “Buna webde bakılsın mı?”
  sorusuna verilen evet, başka bir şey söylemeyen bir mesajdır; daha uzun bir mesaj yeni bir soru sayılır. Sesli sohbet
  her iki dilde de dinleyebilir. Sizi ne kadar iyi anladığı konuşma hizmetine, tarayıcıya veya telefona bağlıdır
  (docs/AI_ASSISTANT.md).
- iPhone ve iPad uygulaması: Sürümde imzasız bir dosya var, `Whispmind_6.4.1_ios-unsigned.ipa`. Bilgisayarınızdaki bir
  araç onu kendi Apple hesabınızla imzalar; ücretsiz bir hesapla uygulama 7 gün çalışır, sonra yeniden imzalanması
  gerekir. Android uygulamasındaki gibi bir sunucu listesi vardır, ama bildirim göndermez ve bağlantı olmadan hiçbir
  sayfayı açmaz. Çoğu kişi için ana ekran daha iyi yoldur: Safari'de **Paylaş**, sonra **Ana Ekrana Ekle**. Bu
  ücretsizdir, kalıcıdır ve bildirimlerin geldiği tek yoldur. Uygulama GitHub'da derlenip kontrol ediliyor, iPhone ve
  iPad simülatörlerinde de açıldı, ama henüz hiçbir cihazda denenmedi: Çalışmayan bir şey görürseniz lütfen bildirin
  (docs/DESKTOP.md).
- README: iki yeni klip. Birinde asistan sileceği her satırı adıyla gösterir ve **Uygula** düğmesine basılmasını bekler;
  diğerinde biri onunla sesli sohbette konuşur.

### Changed

- Sayfalar: Her dilde her blok, ilk harfinin yönüne göre başlar: Türkçe bir sayfadaki Arapça paragraf sağdan, Arapça bir
  sayfadaki Türkçe paragraf soldan. Listelerin işaretleri, kutuları ve okları da onunla birlikte yer değiştirir.
  Başlıklar, yorumlar, hücreler ve asistanın yanıtları aynı kurala uyar; siz yazarken metin kutuları da öyle. Herkese
  açık bir sayfa ve herkese açık bir form, her ziyaretçiye yazıldığı dilin yönünde gösterilir; yalnızca böyle bir
  sayfadaki veritabanları ziyaretçinin diline uyar.
- Metinler: Almanca, Fransızca, İspanyolca ve İtalyancada yaklaşık 2.600 metin daha anlaşılır oldu veya aynı şeyi her
  yerde aynı adla anıyor. Bazı düğmelerin ve ayarların yeni adları var: Örneğin Yönetim'deki marka bölümünün adı
  Almanca, Fransızca, İspanyolca ve İtalyancada artık “ad ve logo”.
- Arama: İnsanların birbirinin yerine yazdığı harfler aynı sayılır. “ışık” araması “isik” yazılışını da bulur; uygulama
  Türkçeyken “isik” araması da “ışık” sözcüğünü bulur. “احمد” araması “أحمد”, “مدرسة” araması da “المدرسة” sözcüğünü
  bulur. Veritabanlarındaki arama kutusu ve filtreler de bu harfleri aynı sayar, ama Arapça bir sözcüğün belirlilik
  takısı olan ve olmayan biçimlerini aynı saymaz. Bu yüzden bir metin filtresi eskisinden birkaç satır fazla
  gösterebilir (docs/DATABASES.md).

### Fixed

- Rutinler: Android uygulamasında, rutin düzenleyicisindeki iki bağlantı (**Hakkımda** ve bildirim ayarları) sayfasını
  düzenleyicinin yerine açıyordu ve kaydedilmemiş olanlar hiç sorulmadan kayboluyordu. Uygulama artık önce soruyor.
- Asistan: Webde bir şeye bakılıp bakılmayacağını sorduğunda, İngilizce “yes, leave it” (evet, boş ver) gibi bir yanıt
  artık evet sayılmıyor. İtalyanca “non annullare” ve İspanyolca “no deshacer” (ikisi de “sakın geri alma” demek) artık
  son değişikliği geri almıyor.
- Onay kutuları: İtalyanca “sì”, bir CSV dosyası içe aktarılırken, bir sütun onay kutusu sütununa dönüşürken veya onu
  bir düğme ya da rutin yazdığında kutuyu işaretliyor. Önceden kutu boş kalıyordu, “sì” ve “no” içeren bir CSV sütunu da
  metin sütunu oluyordu.
- Telefonlar: Uzun bir alan adı, **Tüm sayfalar** bölümündekiler gibi açılır listeleri artık ekranın dışına itmiyor.
  **Yönetim** bölümündeki kullanıcı tablosu son sütununa kadar yana kaydırılabiliyor, **Bağlı hizmetler** bölümünde de
  bir hizmetin nasıl bağlanacağı baştan sona okunabiliyor.
- Görünümler ve listeler: Liste görünümünde sütun adları artık bir iki harften sonra kesilmiyor. Uzun bir sayfa başlığı,
  bir bildirimin veya asistanla yapılan bir sohbetin saatini artık gizlemiyor.
- Diller: Almancada menülerin yanındaki tuşlar klavyedeki adlarını taşıyor: “Strg” ve “Umschalt”. İspanyolcada
  hatırlatıcıların, sürümlerin ve yedeklerin saati artık her yerde olduğu gibi “09:00” diye yazılıyor, “9:00” diye
  değil. Fransızcada arayüzün hiçbir satırı artık iki nokta, soru işareti veya kapanış tırnağıyla başlamıyor.
