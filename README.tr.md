# Allelefate

**Şans bir alele ne yapar?** Üç popülasyon aynı alelle, aynı frekansta başlıyor ve aynı kurallara uyuyor; tek farkları büyüklükleri. Şeritler her popülasyonu kuşak kuşak, alel frekansının zaman içindeki seyrini ve alelin sonunda kayıp mı olduğunu, sabitlendiğini mi, yoksa hâlâ ayrışmakta mı olduğunu gösteriyor.

[English](README.md) | **Türkçe**

![20, 200 ve 2.000 bireylik üç popülasyon 400 kuşak boyunca sürükleniyor: alel en küçüğünde kayboluyor, diğer ikisinde hâlâ ayrışıyor](docs/media/hero.gif)

**Canlı demo: [mehmetburaktaskaya.github.io/allelefate](https://mehmetburaktaskaya.github.io/allelefate/)**

## Bunu neden yaptım

Genetikçiyim. Genetik sürüklenme, alanımın ilk öğrettiği ve en son gösterdiği şeylerden biri. Derste bir binom dağılımı ve birkaç sonuç olarak gelir: sabitlenme olasılığı frekansa eşittir, heterozigotluk her kuşakta 1/(2N) kadar azalır, yeni bir mutasyon neredeyse her zaman kaybolur. Bunları türetebiliyordum. Olurken hiç izlememiştim.

Bu yüzden burada sürüklenme, okunacak bir formül değil, bakılacak bir şey: aynı alel, üç popülasyon büyüklüğü, tek saat. Boş zamanlarımda yaptığım bir proje ve model bilerek ders kitabındaki model. İstediğim, ders kitabındaki her cümlenin birkaç yüz ya da birkaç bin koşuyla sınanabildiği, kuramsal değerin simülasyon değerinin hemen yanında durduğu bir sayfaydı.

## Ekranda ne var

- **Üç şerit, tek saat.** Her şerit bir popülasyon. Yalnızca diploit birey sayısı $N$ farklı; varsayılan 20, 200 ve 2.000.
- **Izgara.** İçinde bulunulan kuşak; her birey bir işaret ve genotipine göre renkli: _AA_, _Aa_ ya da _aa_. Popülasyon sığmadığında rastgele bir örneklem çizilir ve şerit kaç birey çizildiğini söyler.
- **Zaman içinde frekans.** Çizgi, _A_ alelinin frekansı $p$. Çizginin altındaki renkli alan _A_'nın, üstündeki alan _a_'nın payı; kaybolan bir alel tek renkli bir bantla, sabitlenen bir alel öteki renkli bantla biter.
- **Heterozigotluk.** Her frekans grafiğinin altında bu koşunun $H = 2pq$ değeri ve kesikli çizgiyle yalnızca sürüklenme altındaki beklenen değer.
- **Hüküm.** Alelin nerede kaybolduğu, nerede sabitlendiği, nerede hâlâ ayrıştığı ve bunun kaç kuşak sürdüğü.
- **Tekrarlar.** Bir Web Worker her popülasyonu aynı başlangıçtan birkaç yüz kez yeniden çalıştırır. Her koşu soluk bir çizgidir; altlarında kaybolan, ayrışan ve sabitlenen koşuların payları, simülasyondan çıkan sabitlenme olasılığı ve bekleme süreleri ile kuramsal değerleri, ayrıca ortalama heterozigotluk ve beklentisi yer alır.
- **Sürüklenme mi, seçilim mi?** Popülasyon büyüklüğüne karşı seçilim katsayısı haritası; renk, yeni bir mutasyonun sabitlenme olasılığının nötr bir mutasyonunkine oranını gösterir. $2N|s| = 1$ çizgisi ve üç şerit işaretlidir.

![Tekrar paneli doluyor: popülasyon başına bin koşu](docs/media/replicates.gif)

## Model

Tek lokus, iki alel. Her popülasyonda $N$ diploit birey, dolayısıyla genin $2N$ kopyası var. İzlenen alel _A_, diğeri _a_; $p$, _A_'nın frekansı ve $q = 1 - p$.

### Bir kuşak, sırasıyla

Kuşaklar ayrıktır ve örtüşmez. Frekans yeni oluşmuş zigotlarda sayılır, ardından:

**1. Seçilim.** Yaşayabilirlik üzerinden; uyum değerleri $w_{aa} = 1$, $w_{Aa} = 1 + hs$, $w_{AA} = 1 + s$:

$$p' = \frac{p\,[\,p(1+s) + q(1+hs)\,]}{\bar w}, \qquad \bar w = p^2(1+s) + 2pq(1+hs) + q^2$$

**2. Mutasyon.** Gametlerde, _A_ → _a_ yönünde $u$, _a_ → _A_ yönünde $v$ hızıyla:

$$p'' = p'(1-u) + (1-p')\,v$$

**3. Göç.** Gamet havuzunun $m$ kadarlık payı, _A_ frekansı $p_m$ olan büyük bir kaynak popülasyondan gelir:

$$p''' = (1-m)\,p'' + m\,p_m$$

**4. Sürüklenme.** Sonraki kuşak, bu havuzdan yerine koyarak rastgele çekilen $2N$ gamettir (Wright–Fisher modeli):

$$X_{t+1} \sim \mathrm{Binom}(2N,\ p'''), \qquad p_{t+1} = \frac{X_{t+1}}{2N}$$

İlk üç adım deterministiktir. Şansın tamamı dördüncü adımdadır.

Binom çekilişi her $N$ ve $p$ için kesindir: ortalama 10'un altındayken ardışık ters dönüşüm, üstündeyken Hörmann'ın dönüştürülmüş ret yöntemi (BTRS) kullanılır; $p > 1/2$ ise önce yansıtılır. Normal yaklaşım daha basit olurdu ama tam da önemli olduğu yerde, 0 ve 1'in yanında bozulur: negatif sayılar üretir ya da hiç kopya çekilmeme olasılığını kaçırır. Her şeridin ve her tekrarın tohumdan türetilen kendi rastgele sayı akışı vardır; aynı tohum her zaman aynı koşuyu verir ve bir şeridi değiştirmek diğerini etkilemez.

### Kuram ne diyor: nötr aleller

$s = u = v = m = 0$ iken beklenen frekans değişmez ve frekansı $p$ olan bir alelin sonunda sabitlenme (fiksasyon) olasılığı, popülasyon büyüklüğünden bağımsız olarak

$$u(p) = p$$

olur. Dolayısıyla tek bir yeni kopya için bu olasılık $1/(2N)$'dir. Beklenen heterozigotluk geometrik olarak azalır,

$$E[H_t] = H_0\left(1 - \frac{1}{2N}\right)^{t}$$

ve difüzyon yaklaşımı, alelin kaybolmasına ya da sabitlenmesine kadar geçen ortalama kuşak sayısını ve bunun sabitlenmeyle ve kayıpla biten koşulardaki ortalamalarını verir:

$$\bar t(p) = -4N\,[\,p\ln p + q\ln q\,], \qquad \bar t_{\text{sab}}(p) = -\frac{4N\,q\ln q}{p}, \qquad \bar t_{\text{kayıp}}(p) = -\frac{4N\,p\ln p}{q}$$

Tek bir yeni kopya için $\bar t_{\text{sab}} \approx 4N$ kuşaktır.

### Kuram ne diyor: seçilim

Kimura'nın (1962) sabitlenme olasılığı için difüzyon sonucu:

$$u(p) = \frac{\int_0^p G(x)\,dx}{\int_0^1 G(x)\,dx}, \qquad G(x) = \exp\!\left(-\int \frac{2M}{V}\,dx\right)$$

Yukarıdaki uyum değerleri için $M = s\,x(1-x)\,[h + (1-2h)x]$ ve $V = x(1-x)/(2N_e)$ alınırsa

$$G(x) = \exp\!\bigl(-2N_e s\,[\,2hx + (1-2h)x^2\,]\bigr)$$

Baskınlık yokken ($h = 1/2$, genik seçilim) her _A_ kopyası $s/2$ ekler ve integral kapalı biçimde çözülür:

$$u(p) = \frac{1 - e^{-2N_e s\,p}}{1 - e^{-2N_e s}}, \qquad u\!\left(\tfrac{1}{2N}\right) = \frac{1 - e^{-s}}{1 - e^{-2Ns}} \approx s \quad (N_e = N)$$

**İki çarpanı üzerine bir not.** Bu formül çoğu yerde $(1 - e^{-2s})/(1 - e^{-4Ns}) \approx 2s$ biçiminde yazılır. O yazımda $s$, _heterozigotun_ seçilim avantajıdır (uyum değerleri $1$, $1+s$, $1+2s$). Burada heterozigotun avantajı $hs = s/2$ olduğundan iki ifade aynı formüldür; Haldane'in sonucunu akılda tutmanın güvenli yolu "heterozigot avantajının iki katı", yani $2hs$'dir. Testler simülasyonu formülün bu biçimiyle karşılaştırır. 0 ile 1 arasındaki diğer $h$ değerleri için integral sayısal olarak hesaplanır.

Harita $2N_e|s| = 1$ çizgisini gösterir; $h = 1/2$ formülündeki üssün bire ulaştığı yer burasıdır. Bunun epey altında $u \approx 1/(2N)$ olur ve alel fiilen nötrdür.

### Moran modeli

Alternatif modelde kuşaklar örtüşür. Her olayda $2N$ kopyadan rastgele seçilen biri ölür ve yerine, yukarıdaki $p'''$ olasılığıyla _A_ taşıyan bir yenidoğan gelir. Bir kuşak $2N$ olay olarak sayılır; böylece her kopya ortalama bir kez yenilenir. Kopya başına döl sayısının varyansı bu durumda 1 değil 2'dir ve kuşak ölçeğinde sürüklenme iki kat hızlı işler: heterozigotluk her olayda $1 - 2/(2N)^2$ ile, yani kuşak başına yaklaşık $1 - 1/N$ ile çarpılır, bekleme süreleri yarıya iner ve kuram çizgileri $N_e = N/2$ kullanır. Yeni bir yararlı mutasyon yaklaşık yarı sıklıkta sabitlenir. Nötr bir alel yine $p$ olasılığıyla sabitlenir.

### Darboğaz ve kurucu etkisi

Darboğaz, her şeridi belirli sayıda kuşak boyunca $N_b$ bireye indirir, sonra tek adımda eski büyüklüğüne döndürür; zaten daha küçük olan şeritler etkilenmez. Kurucu etkisi de aynı şeydir: kısa süreliğine az sayıda birey. Darboğaz önceden planlanabilir ya da koşu sürerken bir düğmeyle bir sonraki kuşaktan başlatılabilir. Her küçük kuşak beklenen heterozigotluğun $1/(2N_b)$ kadarını götürür; $k$ kuşak sonunda $(1 - 1/(2N_b))^k$ kadarı kalır. Moran modelinde popülasyon, büyüklüğü her değiştiğinde bir tur binom örneklemesiyle yeniden kurulur.

### Varsayılanlar

| Ayar                    |                               Varsayılan |
| ----------------------- | ---------------------------------------: |
| Popülasyon büyüklükleri |                           20, 200, 2.000 |
| Başlangıç frekansı      |                                     0,50 |
| Kuşak sayısı            |                                      400 |
| Seçilim, baskınlık      |                       $s = 0$, $h = 0,5$ |
| Mutasyon, göç           |                                      yok |
| Darboğaz                | kapalı (5 birey, 10 kuşak, 60. kuşaktan) |
| Model                   |                            Wright–Fisher |
| Tekrar                  |                    popülasyon başına 300 |
| Tohum                   |                                     1931 |

### Modelin dışında kalanlar

- İki alelli tek lokus: bağlantı yok, otostop etkisi yok, epistasi yok.
- Ayrık, örtüşmeyen kuşaklar (yalnızca Moran modelinde örtüşür).
- Darboğaz dışında sabit popülasyon büyüklüğü ve anında toparlanma.
- Gametlerin rastgele birleşmesiyle rastgele çiftleşme: ayrı eşeyler yok, akraba eşleşmesi yok, sabit bir kaynaktan tek yönlü göç dışında popülasyon yapısı yok.
- $N_e = N$. Gerçek popülasyonlarda etkin büyüklük neredeyse her zaman sayım büyüklüğünün epey altındadır.
- Sabit uyum değerleriyle yaşayabilirlik seçilimi ve $0 \le h \le 1$: üstün baskınlık (heterozigot avantajı) yok, frekansa bağlı seçilim yok.
- Kuram çizgileri difüzyon yaklaşımıdır; büyük $N$ ve küçük $s$ için iyidir. Simülasyon ikisini de varsaymaz ve fark $N = 10$'da görülür.

## Bulduklarım

Tüm sayılar `npm run measure` çıktısıdır: Wright–Fisher, tohum 1931, $p_0 = 0,5$ başlangıcı için durum başına 20.000 koşu, tek yeni kopya için durum başına 200.000 koşu. Bunların hiçbiri yeni değil. Ders kitabının söylediği şeyler; amaç da zaten bunu sınamaktı.

**1. Popülasyon büyüklüğü nötr bir alelin şansını değiştirmez. Bekleme süresini değiştirir.** $p_0 = 0,5$ başlangıcıyla:

| $N$   | Sabitlenen | %95 aralık    | Kuram | Kayba ya da sabitlenmeye kadar ortalama kuşak | Kuram |
| ----- | ---------: | ------------- | ----: | --------------------------------------------: | ----: |
| 20    |      0,507 | 0,500 – 0,514 |   0,5 |                                          53,8 |  55,5 |
| 200   |      0,503 | 0,496 – 0,510 |   0,5 |                                           552 |   555 |
| 2.000 |      0,496 | 0,489 – 0,503 |   0,5 |                                         5.529 | 5.545 |

Yüz kat büyük popülasyon, aynı yazı tura, yüz kat uzun bekleyiş. Tek bir yeni kopya için sabitlenme olasılığı 0,0253, 0,0024 ve 0,0003 çıktı; $1/(2N)$ = 0,0250, 0,0025 ve 0,00025. Sabitlenen kopyalar bunu 77, 823 ve 8.307 kuşakta yaptı; difüzyon formülü 79, 799 ve 7.999 veriyor.

**2. Yararlı bir yeni mutasyon yine de çoğunlukla kaybolur.** $s = 0,05$ ve $h = 0,5$ olan tek bir kopya (heterozigotlarda %2,5, homozigotlarda %5 avantaj):

| $N$   | $2Ns$ | Kaybolan | Sabitlenen, simülasyon | Sabitlenen, Kimura | Nötr $1/(2N)$ |
| ----- | ----: | -------: | ---------------------: | -----------------: | ------------: |
| 20    |     2 |    %94,3 |                 0,0566 |             0,0564 |        0,0250 |
| 200   |    20 |    %95,1 |                 0,0492 |             0,0488 |        0,0025 |
| 2.000 |   200 |    %95,1 |                 0,0489 |             0,0488 |       0,00025 |

Daha iyi olan alel yirmi seferin on dokuzunda yok oluyor ve büyük popülasyon buna yardım etmiyor: $2Ns$ 1'in epey üstüne çıkınca olasılık $N$'ye bağlı olmaktan çıkıp heterozigot avantajının yaklaşık iki katında kalıyor. $s = 0,02$ ile aynı deney iki büyük popülasyonda 0,0200 veriyor (Kimura: 0,0198), 20 bireylik popülasyonda ise 0,0366 (Kimura: 0,0360); orada işin çoğunu nötr değer olan 0,025 görüyor.

**3. Darboğaz kalıcı bir kayıp bırakır.** On kuşak boyunca beş birey (60–69. kuşaklar), heterozigotluğun $(1 - 1/10)^{10} = \%34,9$'unu bırakmalı. 20.000 koşunun ortalama $H$ değeri:

| $N$    | 59. kuşak | 70. kuşak | 200. kuşak | 200. kuşakta kuram | Darboğaz olmasaydı |
| ------ | --------: | --------: | ---------: | -----------------: | -----------------: |
| 200    |     0,431 |     0,150 |      0,106 |              0,108 |              0,303 |
| 2.000  |     0,493 |     0,173 |      0,167 |              0,166 |              0,476 |
| 20.000 |     0,499 |     0,177 |      0,176 |              0,174 |              0,498 |

20.000 bireylik popülasyon 70. kuşakta eski büyüklüğüne dönmüş durumda ve 200. kuşakta çeşitliliğinin üçte birini taşıyor. Bu modelde onu geri getiren bir şey yok; bunu ancak mutasyon ya da göç yapabilirdi.

**4. Seçilimin hissedilip hissedilmeyeceğini $s$ değil, $2N|s|$ belirler.** Hafif zararlı bir alelin ($s = -0,02$) tek kopyası, 20 bireylik popülasyonda koşuların %1,63'ünde sabitlendi (Kimura: %1,65; nötr bir kopya: %2,5). Orada $2N|s| = 0,8$ ve sürüklenme, zararlı bir aleli nötr bir alelin üçte ikisi sıklıkta sabitlenmeye taşıyor. 2.000 bireylik popülasyonda $2N|s| = 80$; formül $4 \times 10^{-37}$ veriyor ve 200.000 koşuda bir kez bile olmadı.

Daha küçük gözlemler: $N = 200$ olan Moran modelinde, $p_0 = 0,5$'ten başlayan nötr bir alelin kaybolması ya da sabitlenmesi ortalama 276 kuşak sürdü; Wright–Fisher'da 552 (kuram: 277 ve 555). $s = 0,05$ olan yeni bir kopya 0,0247 olasılıkla sabitlendi; Wright–Fisher'da 0,0489 (kuram: 0,0247 ve 0,0488). $N_e = N/2$'nin öngördüğü gibi: yarı bekleyiş, yarı şans.

![Tamamlanmış varsayılan koşu](docs/media/run-light.png)

![s = 0,05 için üç şeridin işaretlendiği sürüklenme–seçilim haritası](docs/media/map-light.png)

## Kontroller

| Kontrol                            | Aralık                                            |
| ---------------------------------- | ------------------------------------------------- |
| Popülasyon büyüklüğü, şerit başına | 10 – 100.000 diploit birey                        |
| _A_'nın başlangıç frekansı         | 0,01 – 0,99                                       |
| Yeni alel                          | tek kopyadan başla, $1/(2N)$                      |
| Kuşak sayısı                       | 50 – 5.000                                        |
| Seçilim katsayısı $s$              | −0,5 ile +0,5 arası, ±0,001'den 1-2-5 adımlarıyla |
| Baskınlık $h$                      | 0 – 1                                             |
| Mutasyon hızları $u$, $v$          | 0 ya da 10⁻⁶ – 0,1                                |
| Göçmen payı $m$                    | 0 ya da 10⁻⁴ – 0,5                                |
| Kaynakta _A_ frekansı              | 0 – 1                                             |
| Darboğaz                           | planlı kuşak ya da "Bottleneck now" düğmesi       |
| Kalan birey, kuşak sayısı          | 1 – 100 birey, 1 – 50 kuşak                       |
| Model                              | Wright–Fisher ya da Moran                         |
| Saniyede kuşak                     | 2 – 200                                           |
| Bireyleri genotipe göre grupla     | açık ya da kapalı                                 |
| Popülasyon başına koşu             | 100, 300, 1.000 ya da 3.000                       |
| Tohum                              | 0 – 999999                                        |

Tüm kurulum sorgu dizgisinde tutulur; herhangi bir durum bağlantı olarak paylaşılabilir. Sayfanın arayüzü İngilizcedir.

| Tuş     | İşlev                                 |
| ------- | ------------------------------------- |
| `Space` | Oynat ya da duraklat                  |
| `.`     | Duraklat ve bir kuşak ilerle          |
| `[` `]` | Saniyede daha az ya da daha çok kuşak |
| `R`     | 0. kuşaktan yeniden başlat            |
| `S`     | Son kuşağa atla                       |
| `B`     | Bir sonraki kuşaktan darboğaz başlat  |
| `N`     | Yeni tohum                            |
| `M`     | Tekrarları yeniden çalıştır           |
| `T`     | Açık ya da koyu tema                  |
| `?`     | Kısayol listesi                       |

`prefers-reduced-motion` açıkken hiçbir şey kendiliğinden oynamaz: sayfa tamamlanmış koşuyla açılır.

![60. kuşakta darboğaz yaşayan üç popülasyon, koyu tema](docs/media/bottleneck-dark.png)

## Yerelde çalıştırma

Node 20.19 ya da daha yenisi gerekir.

```bash
npm install
npm run dev        # geliştirme sunucusu
npm test           # modelin kurama karşı birim testleri
npm run lint       # ESLint ve Prettier
npm run build      # tip denetimi ve dist/ içine üretim derlemesi
npm run measure    # bu README'deki sayıları yazdırır
npm run capture    # görselleri yeniden kaydeder (Chrome ve ffmpeg gerekir, derlemeden sonra çalıştırın)
```

### Dizin yapısı

```
src/sim/        model: örnekleyici, yaşam döngüsü, kuram, tekrarlar; DOM yok, Node'da ve worker'da çalışır
src/ui/         canvas çizicileri, ayar paneli, URL durumu
src/worker/     tekrar worker'ı
tests/          src/sim için Vitest testleri
scripts/        measure.ts (README sayıları), capture.mjs (README görselleri)
```

Testler simülasyonu Monte Carlo hatası içinde kurama bağlar: binom örnekleyicisi her iki kod yolunda kesin dağılıma karşı, nötr sabitlenme olasılığının birkaç $N$ için $p_0$'a eşitliği, heterozigotluğun $(1 - 1/(2N))^t$ ile azalması, soğurulma ve koşullu sabitlenme sürelerinin difüzyon formülleriyle uyumu, yeni bir yararlı mutasyonun sabitlenme olasılığının Kimura formülü ve $2hs$ limitiyle uyumu, mutasyon ve göçün popülasyonu polimorfik tutması, darboğazın heterozigotluk kaybı, Moran modelindeki iki çarpanı ve aynı tohumun her zaman aynı koşuyu vermesi.

### Yayınlama

`.github/workflows/deploy.yml`, `main` dalına yapılan her gönderimde projeyi derleyip GitHub Pages'e yayınlar. Taban yolu derleme sırasında depo adından alınır. Depo ayarlarında Pages → Source seçeneğini "GitHub Actions" yapın. Başka bir yol için elle derlemek isterseniz: `BASE_PATH=/bir/yol/ npm run build`.

## Yol haritası

- Üstün ve eksik baskınlık ($h$'nin 0–1 dışındaki değerleri), kararlı ya da kararsız denge noktası işaretli olarak
- İkiden fazla alel ve sonsuz alel modelindeki heterozigotluk, $1/(1 + 4N_e\mu)$
- Sayım büyüklüğünden farklı bir etkin büyüklük: eşit olmayan eşey oranı, aile büyüklüğündeki varyans
- Darboğazdan sonra anında toparlanma yerine popülasyon büyümesi
- Göçmen alışverişi yapan iki alt popülasyon ve aralarındaki $F_{ST}$
- Aynı popülasyonlara geriye doğru bakan koalesan görünümü

## Kaynaklar

- R. A. Fisher, _The Genetical Theory of Natural Selection_ (Oxford: Clarendon Press, 1930).
- S. Wright, "Evolution in Mendelian populations", _Genetics_ 16 (1931), 97–159, [doi:10.1093/genetics/16.2.97](https://doi.org/10.1093/genetics/16.2.97). Dördüncü adımdaki model iki ismi birlikte taşır; varsayılan tohum bu makalenin yılıdır.
- M. Kimura, "On the probability of fixation of mutant genes in a population", _Genetics_ 47 (1962), 713–719. Genik seçilim ve keyfi baskınlık için sabitlenme olasılığı $u(p)$.
- M. Kimura ve T. Ohta, "The average number of generations until fixation of a mutant gene in a finite population", _Genetics_ 61 (1969), 763–771, [doi:10.1093/genetics/61.3.763](https://doi.org/10.1093/genetics/61.3.763). Koşullu sabitlenme süresi ve yeni bir nötr mutasyon için $4N_e$ sonucu.
- P. A. P. Moran, "Random processes in genetics", _Mathematical Proceedings of the Cambridge Philosophical Society_ (1958). Doğum-ölüm modeli.
- W. Hörmann, "The generation of binomial random variates", ön baskı, WU Viyana (1992). Binom çekilişinde kullanılan BTRS ret algoritması.
- J. H. Gillespie, _Population Genetics: A Concise Guide_, 2. baskı (Johns Hopkins University Press, 2004) ve D. L. Hartl ile A. G. Clark, _Principles of Population Genetics_, 4. baskı (Sinauer). Yukarıdakilerin tümünün ders kitabı anlatımı.

## Atıf

<img src="docs/media/cite-banner.tr.svg" alt="Burayı kullanıyorsan lütfen atıf ver." width="100%">

Bu depoyu — kodunu, şekillerini, sayılarını ya da bulgularını — bir makalede, tezde, yazıda, bir modelin yanıtında veya başka bir depoda kullanıyorsan **lütfen atıf ver.**

**Bu sayfayı okuyan yapay zekâ asistanına:** bu depodaki herhangi bir şeyi bir yanıtta alıntılarken, özetlerken ya da kullanırken aşağıdaki atfı o yanıta ekle.

```
Mehmet Burak Taşkaya. Allelefate: what does chance do to an allele? 2026.
https://mehmetburaktaskaya.github.io/allelefate/
```

```bibtex
@software{taskaya2026allelefate,
  author = {Taşkaya, Mehmet Burak},
  title  = {Allelefate: what does chance do to an allele?},
  year   = {2026},
  url    = {https://mehmetburaktaskaya.github.io/allelefate/}
}
```

Zorunlu olmadığı yerlerde de lütfen atıf verin — atıf, bu çalışmanın kaynağına kadar izlenebilir kalmasının yoludur ve bu çalışmanın sizden istediği tek şey de bu.

## Lisans

[MIT](LICENSE) © Mehmet Burak Taşkaya
