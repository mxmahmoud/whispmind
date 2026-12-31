# Sürüm notları (Türkçe)

[CHANGELOG.md](../CHANGELOG.md) dosyasındaki sürüm notlarının çevirisi; güncellemeden sonra “Whispmind'daki yenilikler”
penceresinde gösterilir. Bu dosyada bulunmayan bir sürüm İngilizce gösterilir.

## [6.5.0] - 2026-12-31

Whispmind 6.5.0'ın konusu asistanla konuşmak. Sesli komut siz düşünürken bekliyor: Duraksamak onu artık bitirmiyor,
çeyrek saat sürebiliyor. Sesli sohbette iş devam ederken istediğiniz an araya girebilir, mikrofonu kapatabilir ve sesin
ne kadar hızlı konuşacağını seçebilirsiniz. Asistan birkaç değişiklik önerdiğinde tek bir basış hepsini yapıyor;
notlarınız da yalnızca bir tabloda webden gelen satırlar var diye artık onayınızı beklemiyor. Çöp kutusu ne olduğunu
açıkça söylüyor: Oradaki bir sayfaya giden bağlantı bunu gösteriyor ve yanında **Geri yükle** var; önceden erişiminiz
olmadığını söylüyordu. 6.5.0 numarası Whispmind'ın kendisine ait, daha büyük yenilikler getiren bir sürüm için:
İçindeki en yeni Nootion sürümü hâlâ 6.4.0.

Güncellemeden önce bilinmesi gerekenler: Her güncellemeden önce olduğu gibi veri klasörünü yedekleyin. Veritabanı
geçişi yok ve kimsenin yeniden oturum açması gerekmiyor. Güncellemeden sonra açık olan tüm sekmeleri yenileyin.
6.4.3'ün uygulamaları yeni sunucuyla çalışmaya devam ediyor; Android uygulamasının kendi sesi, seçtiğiniz hıza
uygulamanın 6.5.0 sürümünden itibaren uyuyor. Güncellemeden önce dışarıdan gelmiş olarak işaretlenen bir sayfa
işaretini korur ve ona dayanan değişiklikler onayınızı beklemeye devam eder: Yazan sizseniz sayfanın **⋯** menüsündeki
**Artık dışarıdan gelmiş sayma…** ile işareti kaldırın. Güncellemeden önceki sohbetlerde sesli sorular, orada yeniden
başka bir düzey seçene kadar “Hızlı” düşünme düzeyiyle yanıtlanır. Ne bir tablonun ne de bir günün adını veren bir soru
için asistanın sayfalarınıza bir kez daha bakması gerekebilir; bu da bir istek sayılır.

Betik veya eklenti yazıyorsanız: Asistana sorulan 8.000 karakterden uzun, seçili bir bölüm hakkındaysa 2.000
karakterden uzun bir soru reddedilir (400 `too_long`); önceden sonu kesiliyordu. Sesli bir soru, `effort` değerinin
yanında `effortChosen: true` gönderilmedikçe veya bu değer sohbetle birlikte saklanmadıkça “Hızlı” düzeyiyle
yanıtlanır. `POST /api/ai/runs/:id/apply` ve `/dismiss`, önerilen birkaç değişikliğe bir seferde karar verir; bunu
oturum açmış kişi yapabilir, API jetonuyla yapılamaz (docs/AI_ASSISTANT.md).

6.4.3'e dönmek mümkün, bunun için o yedek gerekmez. Çöp kutusundaki sayfalara giden bağlantılar orada yine “Bu sayfaya
erişiminiz yok” der. Geri döndükten sonra açık olan tüm sekmeleri yenileyin.

### Added

- Sesli komut: Siz düşünürken bekliyor. Bir kez bastığınızda, onay işaretine basana veya yarım dakika boyunca tek söz
  edilmeyene kadar dinler; son on saniye alanın üstünde geri sayılır. Siz konuşurken sözcükler alanda belirir, en çok
  15 dakika boyunca; çarpı işareti onları siler. Konuşma hizmetiyle uzun bir kayıt parça parça gönderilir,
  anlaşılamayan parçanın yerinde de “…” durur (docs/AI_ASSISTANT.md,
  [#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Sesli sohbet: İstediğiniz an araya girebilirsiniz ve iş devam eder. Büyük düğmeye veya pencerede herhangi bir yere
  bastığınızda ses susar ve sizi hemen dinler. Bir yanıt üzerinde çalışılırken söyledikleriniz ondan hemen sonra ele
  alınır. İşi yalnızca “İptal” bitirir; ister düğmesine basın ister tek başına söyleyin (docs/AI_ASSISTANT.md,
  [#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Sesli sohbet: Bir düğme mikrofonu kapatıyor, klavyedeki M tuşu da öyle. Siz yeniden açana kadar hiçbir şey duyulmaz
  ve gönderilmez, asistan ise okumaya ve çalışmaya devam eder. Yarım kalan cümle pencerede durur; onu gönderebilir veya
  silebilirsiniz. Konuşma hizmetiyle bu cümle saklanamaz, pencere de gönderilmediğini söyler
  ([#67](https://github.com/mxmahmoud/whispmind/issues/67)).
- Sesli sohbet: Sesin ne kadar hızlı konuşacağını seçin, normal hızın 0,75 katından 1,75 katına kadar. Seçiminiz
  cihazda saklanır ve oradaki her ses için geçerlidir ([#68](https://github.com/mxmahmoud/whispmind/issues/68)).
- Sesli sohbet: Pencere, bir yanıt üzerinde ne kadar zamandır çalışıldığını, nelerin beklediğini ve düşünme düzeyini
  gösteriyor ([#66](https://github.com/mxmahmoud/whispmind/issues/66),
  [#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Asistan: Bekleyen birkaç değişiklik tek bir listede duruyor ve bir basış hepsini yapıyor: **Tümünü uygula (10)** veya
  bir işareti kaldırdıysanız **10 değişiklikten 9 tanesini uygula**. Yalnızca bir şey ekleyenler baştan işaretlidir.
  Bir değerin yerine yenisini yazan, çöp kutusuna giden veya dışarıdan gelen bir şeye dayananları siz işaretlersiniz.
  Yalnızca silinmesini isterseniz hepsi işaretlidir ve düğme kaç öğenin gideceğini söyler (docs/AI_ASSISTANT.md,
  [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Asistan: Bir sayfayı çöp kutusuna taşıyan değişiklik, altındaki kaç sayfanın onunla gittiğini söylüyor; birkaç
  değişikliğin düğmesi de öyle. Bir sayfa ile altındaki bir sayfa birlikte işaretliyse ikisi de gider ve **Tümünü geri
  al** her birini yerine koyar (docs/AI_ASSISTANT.md, [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Asistan: Değişikliklerin üstündeki bir satır, yanıtta ne yazarsa yazsın, bunların yapıldığını mı yoksa sizi mi
  beklediğini söylüyor ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Asistan: Bekleyen her değişiklik nedenini söylüyor ve dışarıdan okunanların adını veriyor. Değişikliği uyguladıktan
  sonra, böyle bir metni sizin yazdığınızı orada belirtebilirsiniz
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Çöp kutusu: Birkaç öğeyi veya bir alandakilerin hepsini işaretleyin ve birlikte geri yükleyin ya da kalıcı olarak
  silin. Silmeden önce, sayısıyla birlikte tek bir kez sorulur. Yapılamayan işaretli kalır ve nedeni yazar
  (docs/EDITOR.md, [#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Çöp kutusu: Bir sayfada art arda gelen ve çöp kutusundaki sayfalara giden üç veya daha çok satır tek satır olarak
  gösteriliyor: “Çöp kutusunda 10 sayfa”. Bu satır açılabiliyor, içinde de **Tümünü geri yükle** ve **Satırları
  kaldır** var (docs/EDITOR.md, [#72](https://github.com/mxmahmoud/whispmind/issues/72)).

### Changed

- Asistan: Dışarıdan gelen metinleri yalnızca onları sorduğunuzda okuyor. Bir rutinin webden getirdiği satırlar, takip
  edilen bir takvim, bir forma verilen yanıtlar ve içe aktarılan sayfalar; mesajınız tablolarının veya başlıklarının
  adını verdiğinde, bir günü ya da sırada ne olduğunu sorduğunda veya açık sayfa hakkında olduğunda ona veriliyor.
  Bunların dışında yalnızca kaç tanesinin dışarıda kaldığını öğreniyor ve gerektiğinde onlara bakıyor
  (docs/AI_ASSISTANT.md, [#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistan: Her yeni sohbet “Standart” düşünme düzeyiyle başlıyor; sesli bir soru ise, tam da o sohbette başka bir düzey
  seçmediyseniz, “Hızlı” ile yanıtlanıyor. Önceden bir kez seçilen “En yüksek”, ondan sonraki her sesli yanıtı
  yavaşlatıyordu ([#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Asistan: **Evet, hemen yap**, altında durduğu değişiklikleri de yapıyor. Bu ayarı bir sohbetin yanında açtığınızda
  kaç önerinin hâlâ beklediği yazıyor; bir düğme de işaretli olanları uyguluyor
  ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Sesli sohbet: Uzun süren bir işte ses, ne yaptığını bir kez, 20 saniye sonra da işin biraz daha süreceğini ve
  konuşmaya devam edebileceğinizi söylüyor. Sonra dinliyor. Bir yanıtın kendi sözleri yoksa ses, önerilen
  değişikliklerden en çok üçünün adını veriyor ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Sesli komut: Siz konuşurken alan kendi satırında duruyor, **Gönder** de komut bitene kadar bekliyor. Alan boşsa, gri
  görünen **Sesli sohbet** düğmesi o zamana kadar yerinde kalıyor; böylece hiçbir düğme parmağınızın altında yer
  değiştirmiyor ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Çöp kutusu: Oradaki bir sayfaya giden bağlantı, “Bu sayfaya erişiminiz yok” yerine sayfanın adını üstü çizili olarak
  ve **Geri yükle** düğmesiyle gösteriyor. Veritabanları, bağlı görünümler, senkronize bloklar, grafikler, takvimler ve
  diğer widget'lar da, kendi adresinde sayfanın kendisi de öyle. Sayfalarınızın metni değişmiyor: Bir sayfa geri
  yüklendiğinde ona giden tüm bağlantılar açık olan her sekmede yeniden çalışıyor (docs/EDITOR.md,
  [#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Çöp kutusu: Bir sayfayı geri yükleyemeyen ve ona bağlantı veren sayfaya da yazamayan kişiler bu satırları görmüyor.
  Herkese açık sayfalarda, dışa aktarımlarda ve kâğıtta da yer almıyorlar; cümle içindeki ad ise kalıyor. Herkese açık
  bir sayfa, bağlantısı oluşturulduğunda zaten çöp kutusunda olan bir sayfanın adını hiçbir zaman vermiyor
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Sizinle paylaşılmayan veya silinmiş bir sayfaya giden bağlantılarda “Silinmiş veya sizinle paylaşılmamış” yazıyor
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Proje: GitHub'daki iş akışları artık imaj derlemelerinin kaydını tutmuyor, kurulum dosyalarını da 90 gün yerine bir
  hafta saklıyor ([#112](https://github.com/mxmahmoud/whispmind/issues/112)).
- Bağımlılıklar: GHSA-ph72-6qx5-m2gq ve GHSA-w4g8-mp59-hhc3 için glob 15.0.14.
  Burada dışarıdan ona ulaşan bir şey yoktu.

### Fixed

- Asistan: **Asistanın değişikliklerini hemen uygula** açıkken, herhangi bir tabloda webden gelen satırlar olur olmaz
  notlar onayınızı bekliyordu ve eklendikleri sayfa o andan sonra dışarıdan gelmiş sayılıyordu. Zaten işaretli olan bir
  sayfa, açık olduğu sürece notları hemen alıyor ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistan: Bir not artık içindeki bir sözcük içe aktarılan bir sayfanın başlığı diye beklemiyor, örneğin “Kahvaltı
  salonunda kalorifer soğuk” notundaki “Kalorifer”. Yalnızca başı soruya benziyor diye de beklemiyor, örneğin İngilizce
  “When the guests arrive tomorrow, put flowers in room four” (Konuklar yarın gelince dört numaralı odaya çiçek koy)
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistan: Çöp kutusundaki veya kalıcı olarak silinmiş bir sayfaya giden bağlantı, bir yanıtın tüm değişikliklerini
  bekletiyordu. Asistana artık o sayfanın başlığı verilmiyor ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistan: Dışarıdan gelen bir şey hakkındaki yanıttan sonra söylenen “Bunu not et”, asistan “bunun” ne olduğunu
  bilmeden yerine getiriliyordu. Artık biliyor ve değişiklik sizi bekliyor
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistan: Yapay zekâ hizmetinden gelen boş bir yanıt artık her şeyi bitirmiyor. Sunucu kendiliğinden bir kez daha
  soruyor; bu da o günün isteklerinden biri sayılıyor ([#70](https://github.com/mxmahmoud/whispmind/issues/70)).
- Asistan: Yapay zekâ modeli bir notu yalnızca yazdığını söylediğinde, not hiçbir uyarı olmadan kayboluyordu. Artık
  modele bir kez daha soruluyor, yine bir şey gelmezse yanıt hiçbir şeyin değişmediğini söylüyor. Model bir şeyi zaten
  yazmış olduğunu söylediğinde ise bu henüz denetlenmiyor ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Asistan: Yeni sayfalar, bir sayfaya eklenecek metin veya silmeler onayınızı beklerken “devam et” dediğinizde, tıpatıp
  aynıları artık ikinci kez önerilmiyor. Yanıt, bunların zaten beklediğini söylüyor. Önceden bir sayfa iki kez
  oluşturulabiliyordu.
- Asistan: Listeyle biten açık bir sayfaya eklenen not, son maddenin hemen altında duruyor. Önceden notların arasına
  boş bir satır giriyordu.
- Asistan: 30 günden daha önce geri aldığınız bir değişiklik geri alınmış olarak gösterilmeye devam ediyor ve asistan
  onu artık yapılmış sanmıyor ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Asistan: Daha eski bir yanıtın değişikliğini uyguladığınızda, o yanıt için okunan bir şey bu arada işaretlendiyse,
  değişikliğin sayfası dışarıdan gelmiş olarak işaretleniyordu. Artık yalnızca yanıtın kendisine verilenler sayılıyor
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistan: Bir değişikliğin kartı artık çöp kutusundaki veya sizinle artık paylaşılmayan bir sayfaya götürmüyor.
- Asistan: Geri alma reddedildiğinde yanıt sayfanın adını veriyordu. Bu başlık dışarıdan geldiyse, asistana bir sonraki
  mesajla birlikte sizin kendi sözünüzmüş gibi veriliyordu. Böyle bir yanıt artık dışarıdan gelmiş sayılıyor.
- Asistan: Önerilen bir değişiklik uygulanırken sunucu, örneğin bir güncelleme için, durdurulursa değişiklik “Sunucuda
  bir hata oluştu” hatasıyla başarısız oluyordu. Artık açık kalıyor ve sunucu geri geldiğinde uygulama nelerin
  yapıldığını gösteriyor.
- Asistan: 8.000 karakterden uzun bir sorunun sonu hiçbir uyarı olmadan kayboluyordu. Böyle bir soru artık
  gönderilmiyor: Alanda kalıyor ve sohbette nedeni yazıyor. Seçili bir bölüm hakkındaki soru da aynı şekilde 2.000
  karakterde kesiliyordu. Artık nedeni belirtilerek reddediliyor
  ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Asistan: Yeni bir sohbet daha oluşturulurken basılan **Durdur** dikkate alınmıyor, soru yine de yanıtlanıyordu.
- Sesli sohbet: Tek söz edilmeden başarısız olan bir yanıt dinlemeyi bitiriyordu. Ses artık bunu söylüyor ve yeniden
  dinliyor ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Sesli sohbet: Asistan webde bir şeye bakıp bakamayacağını sormadan önce söylenen “evet”, hiçbir zaman bu sorunun
  yanıtı sayılmıyor ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Sesli sohbet: Sesli bir sorunun altındaki **Tekrar dene**, onu yine sesli bir soru olarak soruyor ve yanıt sesli
  okunuyor; önceki yanıt bir şeyi zaten değiştirmiş olsa bile.
- Sesli sohbet: Sesli sohbetin penceresi büyüdüğünde sohbetin sonu görünür kalıyor.
- Sesli komut: Konuşma hizmeti söylediklerinizi henüz anlamaya çalışırken sekme arka plana geçerse söyledikleriniz
  kayboluyordu ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Çöp kutusu: Bir şey geri yüklenemediğinde veya silinemediğinde nedeni yazıyor; önceden hiçbir şey olmuyordu
  ([#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Çöp kutusu: Kalıcı olarak silinen bir alt sayfa, bulunduğu sayfadaki satırını da beraberinde götürüyor
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Misafirler: Misafirlerin ve bir alanın yalnızca bazı sayfaları kendileriyle paylaşılan başka kişilerin açık
  sekmelerine, o alandaki diğer sayfaların adı değiştiğinde bu sayfaların kimlikleri gidiyordu; başlıkları hiçbir zaman
  gitmiyordu. Artık yalnızca kendileriyle paylaşılanlardan haber alıyorlar.
- Sayfalar: Bağlantısı **/page** ile oluşturulan bir alt sayfa taşındığında o bağlantı da onunla birlikte gidiyor
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Sayfalar: “Son ziyaret edilenler”, bir sayfa silindikten veya geri yüklendikten sonra da güncel
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Sayfalar: Bir veritabanının, bağlı görünümün, widget'ın veya takvimin neden gösterilemediğini söyleyen satır artık
  birkaç saniyede bir belirip kaybolmuyor ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Sayfalar: Telefonda, gösterilemeyen bir sayfada da menü düğmesi var
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).

## [6.4.3] - 2026-12-30

Whispmind 6.4.3 büyük içe aktarmaları kabul ediyor. Bir seferde ne kadar gönderilebileceğini yöneticiler seçiyor; büyük
bir çalışma alanının, birden çok arşiv içeren bir arşiv olarak gelen dışa aktarımı da artık eksiksiz aktarılıyor:
Önceden büyük parçaları dışarıda kalıyor, neredeyse hiçbir şey aktarılmıyordu. 6.4.3 numarası Whispmind'ın kendisine
ait: İçindeki en yeni Nootion sürümü hâlâ 6.4.0.

Güncellemeden önce bilinmesi gerekenler: Her güncellemeden önce olduğu gibi veri klasörünü yedekleyin. Veritabanı geçişi
yok ve kimsenin yeniden oturum açması gerekmiyor. Güncellemeden sonra açık olan tüm sekmeleri yenileyin. 6.4.2'ye dönmek
mümkün: Orada yine yalnızca `IMPORT_MAX_MB` geçerli.

### Added

- Dosyalardan içe aktarma: Yöneticiler bir seferde ne kadar gönderilebileceğini Yönetim › Güvenlik bölümünden, en çok
  50.000 MB olarak belirliyor. Alan boşken `IMPORT_MAX_MB` ya da 500 MB geçerli (docs/DEPLOYMENT.md,
  [#61](https://github.com/mxmahmoud/whispmind/issues/61)).
- Dosyalardan içe aktarma: Seçilen dosyalar birlikte çok büyükse, içe aktarma bunu göndermeden önce söylüyor.

### Changed

- Dosyalardan içe aktarma: 500 MB'tan fazlasına izin verilen yerlerde bir arşiv, aynı oranda 20.000'den çok dosya
  içerebiliyor.
- Bağımlılıklar: GHSA-p9q2-3w37-w9wr için minimatch 11.0.25. Burada dışarıdan ona ulaşan bir şey yoktu.

### Fixed

- Dosyalardan içe aktarma: Birden çok arşiv içeren bir arşiv olan dışa aktarım eksiksiz aktarılıyor. Ekli bir dosyanın
  olabileceğinden (`MAX_UPLOAD_MB`, varsayılan 50 MB) büyük parçalar dışarıda kalıyordu.
- Dosyalardan içe aktarma: Sunucunun diski dolduğunda içe aktarma duruyor ve bunu söylüyor. Önceden tüm sunucu
  durabiliyordu.
- Dosyalardan içe aktarma: Sunucu içe aktarmanın ortasında durdurulduysa, o ana kadar açılmış dosyalar bir sonraki
  başlatmada siliniyor. Önceden kalıcı olarak diskte kalıyordu.

## [6.4.2] - 2026-12-30

Whispmind 6.4.2 bir düğmenin formunda fotoğraf ve dosya alabiliyor: Telefonunuzla bir fişin fotoğrafını çekin, fotoğraf
yeni satıra eklensin. Bir harita artık veritabanının yalnızca bir görünümündeki satırları gösterebiliyor; örneğin uzun
bir listeden tek bir gezinin yerlerini. Bir şeyi sayfanın kenarına sürüklediğinizde veya kenarın ötesine doğru metin
seçtiğinizde sayfa kayıyor. Veritabanları da tüm satırları ve sütunlarıyla yazdırılıyor: Önceden dikey bir kâğıtta çoğu
zaman yalnızca ilk birkaç satır çıkıyordu. Bu sürümde, kendi değişikliklerinin yanında, Nootion'ın 6.4.0 sürümünden
sonra yaptıklarının bir bölümü de var, hepsi yeniden yazılmış olarak: sayfanın yanında açılan satırın bıraktığınız
yerden devam etmesi, uzun kod satırlarını alta kaydıran düğmenin üzerindeki yazı, bir şey sürüklenirken veya metin
seçilirken sayfanın kayması ve yapay zekâ ajanlarının bir sayfaya koyduğu dosyaların nasıl gösterildiği (Nootion'daki
7befff287b8f, 9f937d5bb09f, d82c42dd3ee1 ve e3e1da1e13c4 commit'leri). [borotj'un Nootion
çatalından](https://github.com/borotj/Nootion) da, yine bir bölümü ve yeniden yazılmış olarak, şunlar geliyor:
formlardaki dosyalar, tek bir görünümü gösteren harita, bir betiğin yazdığı düğmelerin denetlenmesi ve yalnızca değişen
blokları yazılan sayfalar (7bccc16ada97, 9aa7e6cd7cb0, 020f0a4e04d3 ve affa464c5082). 6.4.2 numarası Whispmind'ın
kendisine ait; içerdiği en yeni Nootion sürümü hâlâ 6.4.0.

Güncellemeden önce bilinmesi gerekenler: Her güncellemeden önce olduğu gibi veri klasörünü yedekleyin. Bu sürümde
veritabanı geçişi yok ve arama dizini yeniden oluşturulmuyor: Sayfalarınız, veritabanlarınız, sohbetleriniz ve
ayarlarınız olduğu gibi kalır, kimsenin yeniden oturum açması gerekmez. Birlikte gelen eklentiler sunucuyla birlikte
güncellenir. Güncellemeden sonra açık olan tüm sekmeleri yeniden yükleyin. Formu fotoğraf veya dosya isteyen bir
düğmeye, bu sürümden eski bir uygulamada veya önceden açık kalmış bir sekmede basılamaz: Orada “Yeniden yükleyin veya
uygulamayı güncelleyin” yazar ve üzerine kaydetmeden önce onayınız istenir. 6.3.4 sürümünden eski uygulamalar bunu
sormaz: Böyle bir düğmeyi ayarları olmadan gösterirler ve orada kaydederseniz ayarlar kaybolur; bu yüzden önce onları
güncelleyin. Android uygulamasında fotoğraf çekmek için uygulamanın bu sürümü gerekir; daha eskisi bunun yerine dosya
listesini açar, geri kalan her şey çalışır. Misafirlerin kapalı olduğu yerlerde, misafirlere yeniden izin verilene kadar
rutinleri çalışmaz ve kendilerine e-posta gitmez.

Eklenti yazıyorsanız: `ui.ai.consentWords` artık yalnızca tamamı onay sözlerinden oluşan bir mesaja “yes” yanıtını
verir. İngilizce “Yes, and then add it to my list” (evet, sonra da listeme ekle) 6.3.6 sürümünden beri evet sayılıyordu,
artık sayılmıyor. Herkese açık bir uç nokta (`{ public: true }`) da oturum açmamış birinden en çok 256 KB kabul eder
(docs/PLUGINS.md). Betik veya yapay zekâ ajanı kullanıyorsanız: Düzenleyicinin JSON'u olarak gönderilen bir sayfa, bir
blok düzenleyicinin kabul edemeyeceği bir yerdeyse veya bir `content` liste değilse reddedilir. API jetonuyla yazılan
bir düğme, ayarları okunamıyorsa reddedilir. `?insert=true` veya `insertIntoPage` ile eklenen bir dosya da, eskiden
bağlantı olduğu yerde artık bir dosya bloğu veya oynatıcıdır (docs/API.md, docs/MCP.md).

6.4.1 sürümüne geri dönebilirsiniz, bunun için o yedek gerekmez. Orada, formu fotoğraf veya dosya isteyen bir düğmeye
basılamaz ve herkese açık formu açılamaz; tek bir görünümü gösteren harita da tüm yerleri gösterir. Orada kimse düğmenin
üzerine kaydetmediği sürece iki ayar da saklı kalır ve bir sonraki güncellemeden sonra yeniden geçerli olur. Geri
döndükten sonra açık olan tüm sekmeleri yeniden yükleyin.

### Added

- Düğmeler: Bir formdaki soru, bir seferde en çok 10 olmak üzere fotoğraf veya dosya isteyebilir. Bunlar düğmenin
  eklediği satırın dosya sütununa konur; telefonda fotoğraf hemen orada çekilebilir. Gönderilemeyen bir dosyanın adı
  gösterilir ve düğme ikinci kez çalışmadan yeniden gönderilebilir. Herkese açık bir form dosya istemez
  (docs/BUTTONS.md).
- Harita: Bir harita, veritabanının bir görünümündeki satırları o görünümün filtreleriyle gösterebilir. Sayfayı
  düzenleyebilen herkes bu görünümü haritanın altında, **Gösterilen** yazısının yanında seçer (docs/MAP.md).
- Düzenleyici: Bir bloğu, satırı, kartı, takvim kaydını veya seçili metni sayfanın üst veya alt kenarının yakınına
  sürüklediğinizde sayfa kayar; kenara ne kadar yakınsanız o kadar hızlı (docs/EDITOR.md).
- Düzenleyici: Fareyle metin seçip fareyi kenarda veya kenarın ötesinde tuttuğunuzda sayfa yukarı veya aşağı, uzun
  satırlı bir kod bloğu ise yana kayar. Seçim, görünen yeni yerlerde devam eder; yalnızca okuyabildiğiniz sayfalarda da
  öyle (docs/EDITOR.md).
- API ve MCP: `PUT /api/pages/:id/content` ve `replace_page_content` artık `expectedRevision` alıyor ve sayfa
  okunduğundan beri değiştiyse isteği reddediyor. Yanıt, bir sonraki değişiklik için `revision` değerini verir
  (docs/API.md, docs/MCP.md).
- MCP: `upload_attachment` artık AVIF görsellerini, Markdown, CSV ve JSON dosyalarını, satır sonları veya `data:` ön eki
  içeren base64'ü de alıyor. Bir şeyi reddettiğinde ne yapılması gerektiğini söylüyor (docs/MCP.md).

### Changed

- Yan panel: Sayfasının yanında açılan bir satıra Geri, İleri veya bir sekme üzerinden döndüğünüzde onu bıraktığınız
  yerde bulursunuz (docs/DATABASES.md).
- Asistan: “Buna webde bakılsın mı?” diye sorduğunda artık her dilde yalnızca açık bir evet geçerli. “Evet, sonra da
  listeme ekle” yeni bir soru sayılır ve asistan bir şeye bakmadan önce yeniden sorar (docs/AI_ASSISTANT.md).
- Kod blokları: Uzun satırları alta kaydıran düğmenin üzerinde, blok yeterince genişse **Satırları kaydır** yazar.
- Sayfa geçmişi: Eski bir sürümü geri yüklemek yalnızca farklı olan blokları yazar. Böylece diğer bloklardaki yorumlar
  yerinde, başkalarının imleçleri ve hatırlatıcıları da olduğu gibi kalır.
- API ve MCP: Düzenleyicinin JSON'u olarak geri gönderilen bir sayfa da yalnızca farklı olan blokları yazar. Diğer
  bloklardaki bahsetmeler ve hatırlatıcılar eskiden kime aitse ona ait kalır; aynı içeriği geri göndermek hiçbir şeyi
  değiştirmez (docs/API.md, docs/MCP.md).
- API ve MCP: `?insert=true` veya `insertIntoPage` ile bir sayfaya eklenen dosya, onu oraya kendiniz bırakmışsınız gibi
  görünür: görsel görsel olarak, video veya ses bir oynatıcıda, geri kalan her şey dosya bloğu olarak, PDF ise
  sayfalarıyla. Önceden görsel ve ses dışındaki her şey bağlantı oluyordu. Sayfa Markdown'dan yeniden yazılırsa böyle
  bir blok korunur; yazma işlemi onu değiştirecek veya silecekse reddedilir (docs/API.md, docs/MCP.md).
- İçe aktarma: İçe aktarılan bir sayfadaki SVG görseli artık bir dosya bloğu, çünkü görselin kendisi hiç
  gösterilmiyordu; Markdown'dan içe aktarılan bir videonun da oynatıcısı var.

### Fixed

- Yazdırma: Bir veritabanı artık tüm satırları ve sütunlarıyla yazdırılıyor. Dikey kâğıtta çoğu zaman yalnızca ilk
  birkaç satır, kartlar halinde çıkıyordu; yatay kâğıtta ise son sütunlar kesiliyordu. Geniş bir tablo artık daha küçük
  harflerle basılıyor, bu yetmezse her satır ikinci bir satırda devam ediyor. Sütun adları her kâğıtta, her toplam da
  kendi sütununun altında duruyor (docs/EDITOR.md).
- Yazdırma: Çok sütunlu bir pano artık kesilmek yerine aşağıda devam ediyor; bir galerinin kartı, bir listenin satırı ve
  bir takvimin günü iki kâğıda bölünmüyor. Zaman çizelgesi yandan hâlâ kesiliyor.
- Yazdırma: Firefox'un yeni sürümlerinde yan yana duran sütunlar kâğıtta yer olan noktada başlıyor ve bir sonraki
  kâğıtta yine yan yana devam ediyor. Önceden yeni bir kâğıtta başlıyorlardı ve o kâğıdın sonunda bir satır çoğu zaman
  ortasından kesiliyordu.
- Yazdırma: Yalnızca ilk satırlarını gösteren bir görünüm, toplam kaç satır olduğunu söylüyor (docs/EDITOR.md).
- Yazdırma: Uzun kod satırları artık kesilmiyor, alt satırda devam ediyor (docs/EDITOR.md).
- Yazdırma: Kod bloğu, dilini gösteren çubukla birlikte kalıyor. Önceden bu çubuk çoğu zaman bir kâğıdın sonunda tek
  başına kalıyor, kod bir sonraki kâğıtta başlıyordu.
- Yazdırma: Koyu temada kâğıdın kenar boşlukları beyaz kalıyor.
- Asistan: Koşul, kuşku veya başka bir yer içeren bir evet artık hiçbir dilde webde aramaya izin vermiyor; örneğin
  İngilizce “yes, if it is free” (evet, ücretsizse) veya Almanca “ja, in meinen Notizen” (evet, notlarımda). Asistan
  yeniden soruyor (docs/AI_ASSISTANT.md).
- Asistan: Webden yalnızca söz eden bir cümle artık orada arama isteği sayılmıyor; örneğin İngilizce “Add a task: search
  the web for hotels” (görev ekle: webde otel ara), “remind me to search the web” (webde aramamı hatırlat), “yes,
  disable the web search” (evet, web aramasını kapat), “I'll search the web myself” (webde kendim ararım) ve “ask me
  before you search the web” (webde aramadan önce bana sor) (docs/AI_ASSISTANT.md).
- Asistan: İngilizce “no undo”, Fransızca “non annuler” (ikisi de “geri alma” demek) ve soru olarak yazılan “undo?”
  (geri al?) artık hiçbir şeyi geri almıyor.
- Yan panel: Sayfasının yanında bir satır açıkken kenar çubuğundaki bir sayfaya, başka bir sekmeye veya satırın
  yanındaki bir bağlantıya hızlıca tıklamak sizi oraya götürüp hemen geri getiriyordu. Artık orada kalıyorsunuz, satır
  da ayrıldığınız sekmede açık duruyor.
- Dosya sütunu: Bir seferde birkaç dosya seçtiğinizde biri gönderilemezse gönderilebilenler korunuyor, mesaj da
  gönderilemeyenin adını veriyor.
- Misafirler: Yöneticiler misafirleri kapattığı anda misafirlere artık hiçbir mesaj gitmiyor; ne bahsetmeler, yanıtlar,
  hatırlatıcılar ve duyurular için e-posta ne de yeni parola bağlantısı. Bu arada gelen bir bahsetme, yanıt veya
  hatırlatıcı, misafirlere yeniden izin verildiğinde listelerinde durur ve sonradan ayrıca gönderilmez
  (docs/DEPLOYMENT.md).
- Misafirler: Misafirler kapalıyken bir misafir adına çalışan rutin atlanıyor, bir misafirin başlattığı yapay zekâ
  çalıştırması da durduruluyor. Nedeni rutinin geçmişinde yazıyor. Rutin açık kalıyor ve misafirlere yeniden izin
  verildiğinde bir sonraki zamanında devam ediyor (docs/ROUTINES.md).
- Misafirler: Misafirlerin oluşturduğu yükleme adresleri, veritabanı dışa aktarma adresleri ve takvim bağlantıları da
  misafirler kapalıyken çalışmıyor.
- Harita: Bir yerin açık kartı, bir şey değişmedikçe açık kalıyor; taşınamayan bir iğne de eski yerine dönüyor.
- Harita: Yerleriniz arasında arama yaparken artık “ı” ile “i” ve Arapçada hemzeli ile hemzesiz harfler aynı sayılıyor.
- Düzenleyici: Metin seçerken fare tekerleğini çevirmek artık seçimi sonlandırmıyor.
- Düzenleyici: Biçimlendirme menüsü, seçili metin pencerenin tamamını kapladığında da görünür kalıyor ve uzun bir kod
  satırı seçtiğinizde artık kenar çubuğunun üzerine gelmiyor.
- Düzenleyici: Blokları seçen dikdörtgen, sayfayı üst ve alt kenarın yakınında eşit hızla kaydırıyor.
- Açılır bölümler: Başlığında bir sayfa bağlantısı veya denklem olan bir bölüm, içe aktarmalarda ve betiklerin
  gönderdiği Markdown'da artık dağılmıyor. Başlık bunları metin olarak koruyor.
- Güvenlik: Hesabı olmayan birinin aynı anda gönderdiği çok sayıda çok büyük istek, küçük bir sunucunun belleğini
  doldurup onu durdurabiliyordu. Sunucu artık oturum açılmadan ve API jetonu olmadan gelen bir isteğin en çok 256 KB'ını
  okuyor; yüklenen dosyalar için bir şey değişmedi (docs/API.md).
- Linux'ta masaüstü uygulaması: Aynı bilgisayardaki başka bir programın özel olarak hazırladığı bir mesaj, uygulamanın
  masaüstüyle bağlantısını kesebiliyor veya çok fazla bellek kullanmasına yol açabiliyordu (RUSTSEC-2026-0740).
- API: JSON olarak gönderilen içerik, bir blok düzenleyicinin kabul edemeyeceği bir yerdeyse reddediliyor; örneğin
  grubunun dışında bir sütun veya satır dışında bir metin. Önceden kaydediliyordu; ardından sayfa düzenlenemiyor veya
  biri onu açtığında blokları kayboluyordu (docs/API.md).
- API: JSON olarak gönderilen içerik, bir bloğun veya sayfanın `content` değeri liste değilse de reddediliyor. Önceden
  oradaki bir metin hiç haber verilmeden atlanıyordu; sayfanın kendi listesinin yerindeyse sayfayı boşaltıyordu
  (docs/API.md).
- API jetonları: JSON olarak yazılan ve ayarları okunamayan bir düğme reddediliyor. Önceden, kimsenin basamadığı bir
  düğme olarak kaydediliyordu (docs/API.md).
- API: Bir betikle veya blokları taşıyarak, aslının zaten bulunduğu bir sayfaya kopyalanan düğme kendi adımlarını
  çalıştırıyor.
- API ve MCP: Türü belirtilmeden gönderilen bir dosya, adının sonundan tanınıyor; `curl` WebP, AVIF, MP4 ve WebM
  dosyalarını, Python'daki `requests` ise tüm dosyaları böyle gönderir. `?insert=true` veya `insertIntoPage` ile
  eklendiğinde, eskiden yalnızca bir bağlantıyken artık görsel olarak veya bir oynatıcıda görünüyor; PDF de metin olarak
  değil, PDF olarak saklanıyor (docs/API.md).
- API: Bir betik, bir emojinin ortasından kesilmiş bir metin, etiket, altyazı veya ad gönderdiğinde, `expectedRevision`
  içeren sonraki değişiklikler reddediliyordu. Artık kabul ediliyor.
- API: Bir sayfanın `keep` ile değiştirilmeden geri gönderilen bölümü, sayfa o sırada birinde açık olsa bile “Son
  düzenleme” bilgisini değiştirmiyor.
- Yedekler: Bir sayfaya eklenemeyen bir dosya artık süren bir yedeklemeyi başarısız kılamıyor.
- Test turları: İngilizcede “1 cases” yerine “Cases: 1” yazıyor, durumlar da koyu temada okunabiliyor.
- Diller: Fransızcada hazır şablonların ve demo sayfasının hiçbir satırı artık iki nokta, soru işareti veya kapanış
  tırnağıyla başlamıyor.
- Diller: Arapçada bir tablo artık kaç satırın değil, kaç sütunun gizli olduğunu söylüyor; haritanın listesinin
  üzerindeki satırda da Arapça virgül var.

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
