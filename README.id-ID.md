# G-LLM Client

[简体中文](./README.md) | [繁體中文](./README.zh-TW.md) | [English](./README.en-US.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Español](./README.es-ES.md) | [Português (Brasil)](./README.pt-BR.md) | [Deutsch](./README.de-DE.md) | [Français](./README.fr-FR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md)

Versi kode saat ini: [V2.0.46](docs/releases/v2.0.46.md)

> Meja kerja AI desktop lintas platform yang dikembangkan sendiri: bawa model dan kunci API milik Anda sendiri, dan selesaikan percakapan, pemahaman berkas, referensi pengetahuan, pertanyaan tangkapan layar, serta tugas ruang kerja dalam satu klien yang mengutamakan lokal.

[Unduh klien](https://llm.gprophet.com/download) · [Microsoft Store](https://apps.microsoft.com/detail/9MVD547V4ZN9) · [Mac App Store](https://apps.apple.com/app/id6830715482) · [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases)

## Mengapa memilihnya

- **Konsisten di tiga platform, sepenuhnya dikembangkan sendiri**: pengalaman yang sama di Windows / macOS / Linux, dengan tray dan obrolan cepat melayang di Windows; build macOS ditandatangani Developer ID dan dinotarisasi Apple, bukan klien lain yang dihias ulang.
- **Model dan data di bawah kendali Anda**: bawa kunci API sendiri; mendukung gateway G-LLM, penyedia kompatibel OpenAI, serta protokol native Anthropic / Gemini. Percakapan, asisten, basis pengetahuan, dan memori disimpan secara lokal lebih dulu — percakapan, kunci API, berkas, tangkapan layar, dan isi basis pengetahuan tidak pernah dikumpulkan.
- **Asisten dulu, bukan sekadar obrolan**: buat atau pilih asisten per skenario; asisten orkestrator "Weiwo" dapat memecah tugas rumit ke beberapa asisten spesialis yang bekerja paralel.
- **Agen ruang kerja yang benar-benar bertindak**: membaca dan mengubah berkas, menjalankan skrip, serta mengendalikan browser yang dikawasi di dalam direktori yang diotorisasi; Windows menyediakan sandbox isolasi tulis di level OS, setiap tindakan disetujui satu per satu, dan aturan izin yang diingat dapat dilihat serta dicabut.

## Untuk siapa / bukan untuk siapa

- **Untuk**: individu dan tim yang ingin membawa model sendiri, mengutamakan data lokal dan privasi, serta butuh pengalaman desktop yang konsisten di tiga platform; dan perusahaan yang membutuhkan white label, OEM, atau penerapan privat (lihat [lisensi komersial](./COMMERCIAL_LICENSE.md)).
- **Bukan untuk**: pengguna yang mengharapkan nol konfigurasi dan layanan obrolan terhosting dari satu vendor — proyek ini mengharuskan Anda menyediakan penyedia model dan kunci API sendiri.

## Lisensi dan versi

Sejak V1.1.0 proyek memakai [BUSL-1.1](./LICENSE): penggunaan pribadi dan penggunaan bisnis internal gratis; white label, OEM, penjualan ulang, distribusi oleh kompetitor, serta menyediakan layanan hosting atau pengelolaan kepada pihak ketiga memerlukan [lisensi komersial](./COMMERCIAL_LICENSE.md). Tanggal konversi setiap versi mengikuti `LICENSE` yang disertakan. Versi publik Microsoft Store saat ini adalah V2.0.45 (V2.0.46 sedang dalam sertifikasi), lihat [halaman Store](https://apps.microsoft.com/detail/9MVD547V4ZN9).

## Fitur utama

- Asisten berbasis peran dengan model, Skills, alat, dan asisten kolaborasi yang dapat dikonfigurasi.
- Membaca, mengubah, dan membuat berkas di folder yang diizinkan pengguna, dengan proses kerja yang terlihat.
- Mode tujuan otonom untuk merencanakan langkah, menggunakan alat, bekerja berkelanjutan, dan memverifikasi hasil.
- Mendukung API OpenAI-compatible di cloud, komputer lokal, dan jaringan LAN.
- Pencarian web, model pembuatan gambar, basis pengetahuan, percakapan cepat, dan statistik penggunaan lokal.
- Percakapan, pengaturan, dan data kerja disimpan secara lokal secara bawaan.

## Instalasi

Unduh versi yang sesuai untuk sistem Anda dari [halaman unduhan](https://llm.gprophet.com/download) atau [GitHub Releases](https://github.com/filwu8/G-LLM-Client/releases).

## Dokumentasi dan lisensi

Untuk dokumentasi lengkap yang terus diperbarui, lihat [README bahasa Tionghoa](./README.md) atau [README bahasa Inggris](./README.en-US.md). Mulai V1.1.0, proyek menggunakan BUSL-1.1; tanggal konversi ditetapkan dalam `LICENSE` setiap rilis. V1.0.10 dan versi sebelumnya tetap menggunakan AGPL-3.0-only sesuai tag masing-masing.
