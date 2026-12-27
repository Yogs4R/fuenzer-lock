# Rencana kerja: Fuenzer Lock

Target submit: **29 Desember 2026, 18.00 WIB**. Deadline resmi: 30 Desember, 03.00 WIB.

## Aturan untuk AI agent

- Baca `AGENTS.md`, `PRD.id.md`, dan `ARCHITECTURE.id.md` sebelum mulai. Jika bertentangan dengan kenyataan, perbarui dokumennya dan beri tahu saya.
- Kerjakan fase secara berurutan. Centang tugas di file ini, lalu commit dan push setiap tugas selesai.
- **BERHENTI** hanya di tiga titik yang ditandai, atau jika ada hambatan yang butuh tindakan saya.
- Jangan mencentang tugas yang belum dijalankan. Sertakan bukti: hasil tes, contract ID, atau hash transaksi.
- Hanya testnet. Jangan pernah meminta secret key wallet asli atau menyimpan secret di repo.
- Saya bekerja dari HP. Lapor singkat dalam bahasa Indonesia. Kode, README, dan website memakai bahasa Inggris.

## Persiapan oleh saya

- [x] Repo publik `fuenzer-lock` dibuat dan terhubung ke AI agent
- [x] `AGENTS.md`, PRD, ARCHITECTURE, dan PLANNING ada di repo (tiga yang terakhir dipindah ke `docs/` pada 27 Des)
- [x] Allowed domains berisi `*.stellar.org` dan `static.rust-lang.org`
- [x] Sudah menekan Register di halaman DoraHacks

## Fase 0: Referensi dan bukti jaringan (27 Des, pagi)

- [x] Buat `.mcp.json` sesuai isi di `AGENTS.md`
- [x] Salin empat skill resmi yang disebut di `AGENTS.md` ke `.claude/skills/`, beserta lisensinya
- [x] Commit dan push keduanya. MCP aktif di sesi berikutnya
- [x] Catat versi SDK dan CLI yang benar-benar dipakai di `AGENTS.md`
- [x] Pasang Stellar CLI v30+ dari rilis resmi GitHub dan target `wasm32v1-none`
- [x] Build, danai, deploy, dan panggil kontrak hello-world di testnet
- [x] Baca hash kontrak itu lewat `@stellar/stellar-sdk`
- [x] Uji RPC dan Friendbot mengizinkan akses dari browser (CORS)

Bukti (hello-world, testnet):

- Contract ID: [`CCSDJXTWLDHQJ7KAMRUXYMVI526PWGDLLRS4XIZK54GPZYOGBLYBDFKN`](https://stellar.expert/explorer/testnet/contract/CCSDJXTWLDHQJ7KAMRUXYMVI526PWGDLLRS4XIZK54GPZYOGBLYBDFKN)
- Deploy: [`0d66f62f...`](https://stellar.expert/explorer/testnet/tx/0d66f62f3b0902eebb64de08183f2f155b01d8812b905501009de8f4fea98d3b), ledger 6456138
- Panggil `hello`: [`537de114...`](https://stellar.expert/explorer/testnet/tx/537de1146952d24f6fc8dca05a9f089579c2efd70e152ff517f1fb29c4a46a2e), ledger 6456139
- Hash Wasm lewat JS SDK sama dengan SHA-256 file lokal: `dbafc31afc83ac36ee48ef6c2e94682dacec6f1e51bd687a80033e6f91ea7266`
- CORS: RPC, Friendbot, dan Horizon berhasil dipanggil dari Chromium

**Selesai jika:** ada contract ID dan hash transaksi yang bisa dibuka.
**BERHENTI 1:** laporkan hasilnya. Jika gagal, jangan lanjut ke fase berikutnya.

## Fase 1: Library (27 Des, siang)

- [x] Struktur repo, lisensi MIT, dan CI dasar (format, lint, tes)
- [x] `approve`, `check`, `check_all`, `approve_next`, `revoke`, `current_hash`, dan `LockError`
- [x] Tes untuk keempat error dan tanda tangan admin
- [x] Tes kode diganti langsung, lalu disetujui ulang
- [x] Tes satu perubahan Protocol 28 terdeteksi di dua kontrak
- [x] Tes `check_all`: semua cocok, satu berubah, dan satu belum disetujui
- [x] Tes `approve_next`: sebelum upgrade, sesudah upgrade, kembali ke kode lama, dan upgrade yang tidak direncanakan

Bukti: [CI hijau](https://github.com/Yogs4R/fuenzer-lock/actions/runs/51981738419), 19 tes library lulus.

**Selesai jika:** semua tes lulus di CI.

## Fase 2: Kontrak demo (27 Des, malam)

- [x] strategy-honest dan strategy-evil
- [x] vault-plain dan vault-locked
- [x] Tes vault: jumlah nol atau negatif, saldo kurang, dan persetujuan oleh bukan admin
- [x] Tes skenario utama: vault biasa rugi, vault terkunci menolak
- [x] Tes `emergency_withdraw` hanya untuk saldo sendiri
- [x] demo-factory, dipecah jika melewati batas resource
- [x] Deploy ke testnet dan isi `deployments/testnet.json`
- [x] Tinjau keamanan semua kontrak dengan checklist `security.md` dari skill Stellar
- [x] `npm run demo` menjalankan skenario lengkap di testnet

Bukti:

- [CI hijau](https://github.com/Yogs4R/fuenzer-lock/actions/runs/51982758021): 38 tes lulus (19 library, 19 kontrak demo), dan hash build CI sama dengan testnet
- Factory: [`CC7LVVLL...`](https://stellar.expert/explorer/testnet/contract/CC7LVVLLU6E3IBQ62PJ2TJ2FWGQRB2O5DWOGCQXDCHIUABP6JARDEONK), dibuat di [`6fa7d2bc...`](https://stellar.expert/explorer/testnet/tx/6fa7d2bc8ac43b821fc12c7bfbe0b06c9eba2fd7ddd47133e9a5adef2c92a8cb)
- `npm run demo`: [set demo dibuat](https://stellar.expert/explorer/testnet/tx/a99e6dace9bdd5de1f0d714397c516b350e40bad26a61b85151690596d203c00), [kode diganti](https://stellar.expert/explorer/testnet/tx/e7dd064e3d3fdb6f6ce3cda16415ab69358eafb6c5508ec5fa524db8d4cb5aba), [vault biasa rugi 50 XLM](https://stellar.expert/explorer/testnet/tx/ec988cb5ab18d93319a95b6b01755445ee74735c1b25e2ad76de3b06ef00a23a). Vault terkunci menolak dengan `CodeChanged` (7002) saat simulasi, jadi tidak ada link.
- Tinjauan keamanan: `docs/SECURITY-REVIEW.md`

**Selesai jika:** `npm run demo` mencetak link transaksi yang asli.
**BERHENTI 2:** tunjukkan hasilnya dan tunggu persetujuan saya.

## Fase 3: CLI (28 Des, siang)

- [x] `packages/core` membaca hash, termasuk referensi Protocol 28
- [x] Perintah `hash`, `add`, `check`, dan `update`
- [x] Tes exit code 0, 1, dan 2, termasuk saat jaringan mati
- [x] Uji nyata: `add`, ganti kode strategi, lalu `check` menghasilkan 1

Bukti:

- [CI hijau](https://github.com/Yogs4R/fuenzer-lock/actions/runs/51987164508): 43 tes Rust dan 15 tes CLI lulus
- `npm run test:testnet`: [kode strategi diganti](https://stellar.expert/explorer/testnet/tx/2dd36f8c13d4ed18112d0b9e84187a5f3bc8f2fc6aaa16aab3543dcd80756714), lalu `check` menghasilkan 1
- Referensi Protocol 28 di [`CA6SDCNM...`](https://stellar.expert/explorer/testnet/contract/CA6SDCNMVSWJ3QDM67NQMAOM7Q4NCQL2LJKYLVG45OJMACEVE2WZAEOU): `hash` benar, dan setelah [referensi diubah](https://stellar.expert/explorer/testnet/tx/e34c4c950671b22fe0309c3cd346af0d17b45c8054248282c842bfc7415861ff) `check` menghasilkan 1
- Clone baru: `npm ci`, `hash`, `add`, dan `check` berjalan sesuai README

**Selesai jika:** CLI bisa dijalankan dari clone baru dengan perintah di README.

## Fase 4: Website (28 Des malam sampai 29 Des pagi)

- [x] Alur empat langkah, dirancang untuk layar HP lebih dulu
- [x] Akun sementara dan satu set kontrak per pengunjung
- [x] Status loading, error, dan tombol coba lagi
- [x] Rekaman hasil sebagai cadangan, diberi label jelas
- [x] Bagian "How to install" dan "Limits"
- [x] Rilis ke GitHub Pages dan uji alur penuh dari link publiknya (27 Des, https://lock.fuenzer.web.id: kedua demo selesai di 390, 980, dan 1280px lewat HTTPS)

Bukti:

- Kedua demo selesai di Chromium pada lebar 390px dan 1280px dengan testnet asli, tanpa scroll horizontal
- Friendbot gagal, RPC mati, dan jawaban yang hilang setelah transaksi terkirim: "Try again" berhasil, deposit tidak terkirim dua kali
- Navigasi keyboard dan reduced motion diuji
- Perintah Install dijalankan dari folder kosong: library ter-compile, CLI `hash`, `add`, dan `check` menghasilkan 0
- Skenario Protocol 28: [satu perubahan](https://stellar.expert/explorer/testnet/tx/2adf10a1f3444b8db87f393272a11eebe52181e585fcdf901761439135b91709) mengganti kode dua kontrak, kedua vault menolak

**Selesai jika:** skenario selesai dari link publik tanpa wallet.

## Fase 5: Siap submit (29 Des, siang)

- [x] README: masalah, pengguna, cara pasang, cara menjalankan, contract ID, hash transaksi, batasan, roadmap, perbandingan
- [x] Clone ke folder kosong, lalu ikuti README dari awal (commit `9adb8fa`: CLI, `npm run demo`, 47 tes Rust, 15 tes CLI, build website; [CI hijau](https://github.com/Yogs4R/fuenzer-lock/actions/runs/52039591901))
- [x] Periksa tidak ada secret di riwayat git
- [x] Terjemahkan PRD dan ARCHITECTURE ke bahasa Inggris di `docs/`
- [x] Siapkan teks submission DoraHacks

Tambahan sebelum rilis (27 Des):

- [x] SEO: title, description, canonical, Open Graph, Twitter card, JSON-LD, `robots.txt`, `sitemap.xml`, `llms.txt`, favicon dari logo
- [x] Halaman `/privacy` sesuai kode: diuji di Chromium, tanpa cookie dan `localStorage`, hanya menghubungi GitHub API, Stellar RPC, dan Friendbot
- [x] Semua teks utama terbaca tanpa JavaScript
- [x] README, CONTRIBUTING, SECURITY, dan CODE_OF_CONDUCT
- [x] Alur rilis `release.yml` ditulis. Paket npm dipasang dan dijalankan dari folder kosong, `cargo publish --dry-run` lulus
- [x] `fuenzer-lock history`: di testnet kode [diganti](https://stellar.expert/explorer/testnet/tx/21ea9d7843fdc1f6080dba535163e62269b72d6d67cc0acf22077a44081078ac) lalu [dikembalikan](https://stellar.expert/explorer/testnet/tx/5b413ca05832c9d86ef6d9215cb93d4aaeb88b22c317c91d87b8dce1bad8cee0), `check` menghasilkan 0 dan `history` menampilkan keduanya. Perubahan referensi Protocol 28 terbukti tidak menghasilkan event dan ditulis sebagai batasan
- [x] [Rilis `v0.1.0`](https://github.com/Yogs4R/fuenzer-lock/releases/tag/v0.1.0) ke GitHub, npm, dan crates.io. `npx fuenzer-lock` dan `cargo add fuenzer-lock` dijalankan dari folder kosong
- [x] "Check a contract" di website: kontrak biasa, kode bersama, token bawaan, ID salah, kontrak tidak ada, dan jaringan mati diuji di 390 dan 1280px. Hanya ID yang valid yang dikirim
- [x] Animasi scroll tidak menyembunyikan apa pun: opacity terendah 1 selama scroll, screenshot satu halaman penuh lengkap di 390 dan 1280px

**BERHENTI 3:** saya mencoba website dari HP dan memeriksa README.

- [ ] Saya submit di DoraHacks sebelum 18.00 WIB

## Jika waktu kurang

Buang dari atas ke bawah:

1. Video, subdomain, dan contoh GitHub Action
2. Skenario Protocol 28 di website (tesnya tetap ada)
3. Perintah `update` di CLI
4. `approve_next` di library, dipindah ke Roadmap README
5. Satu set kontrak per pengunjung, diganti rekaman ditambah `npm run demo`

Jangan dibuang: library beserta tesnya, `hash`, `add`, dan `check` di CLI, `npm run demo`, serta bagian batasan di README.

Batas keras: jika Fase 2 belum selesai pada 28 Desember pukul 15.00 WIB, langsung terapkan nomor 1, 2, dan 5.
