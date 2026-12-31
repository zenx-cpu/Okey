# Okey

Arkadaşlarla internet üzerinden Düz Okey ve 101 Okey (Android).

**İndir:** [Releases](../../releases/latest) sayfasındaki `Okey.apk`.

## Nasıl oynanır
1. Bir kişi **Oda Kur** der ve 6 haneli kodu paylaşır.
2. Diğerleri **Odaya Katıl** deyip kodu yazar.
3. Kurucu **Oyunu Başlat** der. Boş koltuklarda bot oynar (Kolay / Orta / Zor).

Oyunu kurucunun telefonu yönetir; oyun bitene kadar uygulama açık kalmalıdır.
Bağlantı ücretsiz genel MQTT sunucuları (EMQX, HiveMQ, Mosquitto) üzerinden aynı anda yedekli kurulur.

## Testler
`node test/engine.test.js` · `node test/net.test.js` · `node test/ui.test.js` (Playwright gerekir)
