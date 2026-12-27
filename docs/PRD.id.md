# PRD: Fuenzer Lock

Status: disetujui untuk dibangun. Tanggal: 26 Desember 2026.
Lomba: Stellar Hacks: Full Orbit. Deadline: 30 Desember 2026, 03.00 WIB (29 Desember, 20.00 UTC).

## Ringkasan

Fuenzer Lock membuat smart contract Stellar menolak memanggil kontrak lain jika kode kontrak itu berubah sejak terakhir disetujui. Analoginya `package-lock.json`, tetapi untuk kontrak yang memegang uang.

Kalimat untuk juri: **"package-lock for smart contracts: if a dependency's code changes, your contract stops sending it money."**

## Masalah

Aplikasi DeFi sering mengirim dana ke kontrak buatan pihak lain. Jika kontrak itu punya fungsi upgrade, pemiliknya bisa mengganti kode tanpa sepengetahuan aplikasi pemakainya. Aplikasi tetap mengirim dana seperti biasa.

Protocol 28 memperluas risikonya: satu pemilik bisa mengganti kode banyak kontrak dengan satu perubahan.

## Pengguna

| Pengguna | Kebutuhan |
|---|---|
| Developer vault, escrow, atau agregator | Berhenti mengirim dana saat kode dependensi berubah |
| Tim yang memakai CI | Tahu ada perubahan sebelum merilis aplikasi |
| Juri dan publik | Melihat buktinya tanpa memasang wallet |

Pengguna akhir aplikasi ikut terlindungi, tetapi tidak memakai Fuenzer Lock secara langsung.

## Output

| Output | Fungsi | Kapan bekerja |
|---|---|---|
| **Library Rust** `fuenzer-lock` | Produk utama, dipasang di dalam kontrak | Saat transaksi berjalan |
| **CLI** `fuenzer-lock` | Mencatat dan memeriksa hash kontrak | Sebelum rilis, di terminal atau CI |
| **Website demo** | Bukti yang bisa dicoba publik | Demo di testnet |

CLI saja tidak cukup karena kode bisa berubah setelah pemeriksaan. Library memeriksa di dalam transaksi yang sama dengan panggilannya.

## Kebutuhan

### Library (wajib)

- L1. Admin menyetujui dependensi dengan menyebutkan hash yang sudah ia tinjau. Jika hash saat ini berbeda, persetujuan gagal.
- L2. Pemeriksaan gagal jika dependensi belum disetujui, kodenya berubah, atau alamatnya bukan kontrak Wasm.
- L3. Admin bisa mencabut persetujuan.
- L4. Perubahan lewat referensi kode Protocol 28 juga terdeteksi.
- L5. Setiap kegagalan punya kode error sendiri.
- L6. `check_all` memeriksa beberapa kontrak sekaligus, termasuk dependensi tidak langsung yang didaftarkan. Satu saja gagal, semuanya ditolak.
- L7. `approve_next` menyetujui hash versi berikutnya lebih awal, supaya upgrade yang direncanakan tidak menghentikan layanan. Setelah versi baru aktif dan diperiksa, versi lama tidak diterima lagi.

### CLI (wajib)

- C1. `hash <contract>` menampilkan hash kode dan asalnya.
- C2. `add <nama> <contract>` mencatat kontrak ke `fuenzer.lock.json`.
- C3. `check` membandingkan semua kontrak dengan catatan.
- C4. `update <nama>` memperbarui catatan setelah menampilkan hash lama dan baru serta meminta konfirmasi.
- C5. `history <nama>` menampilkan setiap pergantian kode yang masih disimpan server RPC, termasuk yang sudah dikembalikan, beserta rentang yang diperiksa. Exit code 0 hanya jika rentangnya mencakup sejak kontrak dicatat dan tidak ada pergantian.
- C5. Exit code: 0 cocok, 1 ada yang berubah, 2 gagal memeriksa. Gangguan jaringan tidak boleh dianggap cocok.
- C6. CLI hanya membaca data. CLI tidak pernah meminta atau menyimpan secret key.

### Website (wajib)

- W1. Bisa dicoba dari HP tanpa wallet dan tanpa akun.
- W2. Tiap pengunjung mendapat kontrak demo sendiri.
- W3. Menampilkan empat langkah: setujui, deposit, kode diganti, bandingkan kedua vault.
- W4. Setiap langkah punya link transaksi testnet.
- W5. Ada label "Testnet, no real money".
- W6. Jika testnet bermasalah, tampilkan rekaman hasil sebelumnya dan sebut jelas bahwa itu rekaman.
- W7. Bahasa Inggris saja.
- W9. Menampilkan hash kode kontrak testnet apa pun, tanpa skor atau penilaian.

### Jika sempat

Skenario Protocol 28 di website, contoh GitHub Action, subdomain `lock.fuenzer.web.id`, dan video 2 menit.

### Tidak dibuat

Token, fitur AI, backend, login, database, dukungan mainnet, dan perlindungan untuk kontrak yang tidak memasang library.

## Batasan yang wajib ditulis di README

1. Hanya melindungi kontrak yang memasangnya.
2. **Dana yang sudah tersimpan di dependensi sebelum kodenya berubah tetap berisiko.** Fuenzer Lock menghentikan dana baru.
3. Hash sama tidak menjamin perilaku sama, karena data dan pengaturan kontrak bisa berubah. Pemilik dependensi bisa memasang kode lain, memalsukan data, lalu mengembalikan kode yang disetujui, dan pemeriksaan tetap lolos.
4. Dependensi tidak langsung hanya diperiksa jika didaftarkan ke `check_all`. Fuenzer Lock tidak menemukannya secara otomatis.
5. Keamanannya bergantung pada kunci admin. Sarankan admin multisig.
6. `emergency_withdraw` menjalankan kode yang belum disetujui. Pengguna harus menolak izin tambahan, misalnya transfer token, yang muncul di simulasi.
7. `check` tidak bisa dipakai untuk memastikan identitas kontrak pemanggil.
8. Belum diaudit pihak ketiga.

## Roadmap (ditulis di README, tidak dibangun sekarang)

- Batas maksimal dana per dependensi, untuk memperkecil kerugian dana yang sudah tersimpan. Fitur ini perlu pencatatan dana di setiap vault, jadi tidak cocok dimasukkan ke library kecil dalam 2 hari.
- Penemuan dependensi tidak langsung secara otomatis di CLI.
- Audit pihak ketiga.

## Ukuran keberhasilan

| Kriteria juri | Poin | Bukti yang harus ada |
|---|---|---|
| Produk jalan | 30 | Satu perintah demo, website live, contract ID, hash transaksi |
| Inovasi | 25 | Perbandingan jujur dengan proyek terdekat, tes Protocol 28 |
| Kebutuhan pasar | 25 | Contoh pemasangan singkat dan penjelasan siapa penggunanya |
| Kualitas kode | 20 | Tes, CI hijau, struktur rapi, batasan tertulis |

## Posisi terhadap proyek lain

| Proyek | Fokus | Beda Fuenzer Lock |
|---|---|---|
| [Keyholder](https://github.com/bagusardin25/Keyholder) | Siapa yang bisa mengganti kode | Menghentikan panggilan setelah kode berubah |
| [Proofgate](https://github.com/Soro-merge/proofgate) | Persetujuan upgrade di sisi pembuat | Dipasang di sisi pemakai |
| [SoroGuard](https://github.com/bldalex21-hub/soroguard) | Catatan hasil pemindaian per hash | Memeriksa di dalam transaksi pemakai |
| [Asset Guard](https://github.com/dnxcore/asset-guard) | Identitas token dan penerbitnya | Memeriksa kode kontrak Wasm yang dipanggil |

Jangan mengklaim "yang pertama" atau menyebut angka kerugian di Stellar, karena keduanya tidak terbukti.
