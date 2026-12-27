# Arsitektur: Fuenzer Lock

## Gambaran

```mermaid
flowchart LR
  U[Pengguna] -->|deposit| V[Vault + library fuenzer-lock]
  V -->|1. baca hash saat ini| S[Kontrak strategi]
  V -->|2. hash cocok: kirim dana| S
  V -->|2. hash berubah: tolak| X[Transaksi batal]
  CLI[CLI] -->|baca lewat RPC| S
  CLI --> F[fuenzer.lock.json]
```

## Struktur repo

```text
crates/fuenzer-lock/        library Rust (produk utama)
crates/test-dependency/     kontrak kecil khusus tes library
crates/demo-tests/          tes kontrak demo terhadap Wasm hasil build
contracts/strategy-honest/  strategi jujur yang bisa di-upgrade
contracts/strategy-evil/    versi jahat, khusus demo
contracts/vault-plain/      vault tanpa pengaman
contracts/vault-locked/     vault dengan fuenzer-lock
contracts/demo-factory/     membuat satu set demo per pengunjung
contracts/shared-code/      dua strategi yang memakai satu referensi kode Protocol 28
packages/core/              pembaca hash (TypeScript), dipakai CLI dan web
packages/cli/               CLI fuenzer-lock
apps/web/                   website demo (Vite)
scripts/demo.ts             menjalankan seluruh skenario di testnet (`npm run demo`)
scripts/record-runs.ts      merekam kedua demo website (`npm run record`)
scripts/test-cli-testnet.ts menguji CLI terhadap kontrak sungguhan (`npm run test:testnet`)
scripts/deploy-testnet.sh   build, deploy, dan mengisi deployments/testnet.json
scripts/verify-hashes.sh    mencocokkan hash hasil build dengan testnet, dipakai CI
deployments/testnet.json    contract ID dan hash Wasm
deployments/recorded-runs.json  hasil demo asli, cadangan saat testnet bermasalah
DESIGN.md                   tampilan website
AGENTS.md                   aturan dan referensi untuk semua AI agent
CLAUDE.md                   penunjuk singkat ke AGENTS.md
.mcp.json                   server MCP dokumentasi Stellar
.claude/skills/             skill resmi Stellar yang relevan
docs/                       rencana, PRD, arsitektur, tinjauan keamanan, cara merilis. `.id.md` berbahasa Indonesia
```

## Stack

| Bagian | Pilihan |
|---|---|
| Kontrak | Rust, soroban-sdk 30.x, target `wasm32v1-none` |
| Build dan deploy | Stellar CLI v30 atau lebih baru |
| CLI dan core | TypeScript, Node 22.12+, `@stellar/stellar-sdk` 17.x |
| Website | TypeScript + Vite, situs statis |
| Hosting dan CI | GitHub Pages, GitHub Actions |
| Lisensi | MIT |

Kunci versi persisnya di `Cargo.lock` dan `package-lock.json`.

## Library

```rust
pub fn approve(env: &Env, admin: &Address, dep: &Address, expected: &BytesN<32>) -> Result<(), LockError>;
pub fn approve_next(env: &Env, admin: &Address, dep: &Address, next: &BytesN<32>) -> Result<(), LockError>;
pub fn check(env: &Env, dep: &Address) -> Result<(), LockError>;
pub fn check_all(env: &Env, deps: &Vec<Address>) -> Result<(), LockError>;
pub fn revoke(env: &Env, admin: &Address, dep: &Address);
pub fn current_hash(env: &Env, dep: &Address) -> Result<BytesN<32>, LockError>;

pub enum LockError {
    NotApproved  = 7001,
    CodeChanged  = 7002,
    NotAContract = 7003, // akun, token bawaan (SAC), atau alamat kosong
    HashMismatch = 7004, // hash yang ditinjau bukan hash yang sedang berjalan
}
```

Aturan:

- `approve`, `approve_next`, dan `revoke` memanggil `admin.require_auth()`. **Kontrak pemakai wajib membaca admin dari storage miliknya sendiri**, bukan menerima alamat admin dari pemanggil. Jika tidak, siapa pun bisa menyetujui kode.
- `approve` menerima hash yang sudah ditinjau. Ini mencegah kode diganti di antara peninjauan dan persetujuan.
- `check` dipanggil tepat sebelum memanggil dependensi, tanpa panggilan lain di antaranya.
- Hash dibaca dengan `Address::executable()`. Fungsi ini menelusuri referensi kode Protocol 28 sampai ke hash aslinya.
- Persetujuan disimpan di persistent storage kontrak pemakai, dengan key `LockKey::FuenzerLock(Address)`. Hash berikutnya disimpan di `LockKey::FuenzerNext(Address)`.
- `approve_next` hanya berlaku untuk dependensi yang sudah disetujui. Saat `check` menemukan hash berikutnya sudah aktif, hash itu menjadi hash yang disetujui dan slot berikutnya dihapus. Kembali ke kode lama akan ditolak.
- Karena itu `check` bisa menulis ke storage satu kali setelah upgrade yang direncanakan. Jika transaksinya batal, tulisan itu ikut batal.
- `approve` dan `revoke` juga menghapus hash berikutnya yang tersisa.
- Library menerbitkan event `LockApproved`, `LockNextApproved`, dan `LockRevoked`.
- Kontrak pemakai tidak boleh memanggil `require_auth` lagi untuk admin yang sama di fungsi yang sama, karena host akan menolaknya.
- Hasil `check_all` hanya berlaku sampai panggilan berikutnya ke kontrak lain. Jika beberapa dependensi dipanggil berurutan, panggil `check` lagi tepat sebelum setiap panggilan, karena A bisa memicu perubahan kode B:

  ```rust
  fuenzer_lock::check_all(&env, &vec![&env, a.clone(), b.clone()])?; // gagal lebih awal
  fuenzer_lock::check(&env, &a)?;
  AClient::new(&env, &a).deposit(&vault, &amount);
  fuenzer_lock::check(&env, &b)?; // hasil pertama sudah tidak berlaku
  BClient::new(&env, &b).deposit(&vault, &amount);
  ```
- `check_all` berhenti di kegagalan pertama. Batasi jumlah dependensi sesuai batas resource jaringan.
- Perpanjang TTL saat `approve` dan `approve_next`. Data yang hilang harus menghasilkan penolakan, bukan izin.

Contoh pemasangan:

```rust
pub fn deposit(env: Env, user: Address, amount: i128) -> Result<(), Error> {
    user.require_auth();
    // validasi amount, pindahkan token ke vault, beri allowance ke strategi
    fuenzer_lock::check(&env, &strategy)?;
    StrategyClient::new(&env, &strategy).deposit(&env.current_contract_address(), &amount);
    Ok(())
}
```

## Kontrak demo

Token yang dipakai adalah XLM testnet lewat kontrak token bawaannya, jadi tidak perlu trustline.

| Kontrak | Fungsi utama |
|---|---|
| strategy-honest | `deposit`, `withdraw`, `balance`, `upgrade` (khusus operator) |
| strategy-evil | Fungsi dan key storage sama, tetapi dana dikirim ke operator dan saldo tidak dicatat. `withdraw` juga mengirim ke operator, jadi dana lama bisa dicuri |
| vault-plain | `deposit`, `withdraw`, `balance` |
| vault-locked | Sama, ditambah `approve_strategy`, `approve_next_strategy`, `revoke_strategy`, `emergency_withdraw` |
| demo-factory | `create(owner, operator)` membuat dua strategi dan dua vault, satu set per owner |
| shared-code | `create(owner, operator)` membuat dua strategi yang memakai satu referensi kode, masing-masing dengan vault terkunci. `replace(owner, hash)` mengganti kode keduanya sekaligus (khusus operator) |

Keputusan penting:

- **Alur token.** Vault memberi allowance sebesar jumlah deposit dengan masa berlaku pendek, lalu strategi mengambilnya dengan `transfer_from`. Jika `check` gagal, seluruh transaksi batal termasuk allowance.
- **Satu strategi per vault.** Jika strateginya dipakai bersama, kerugian vault tanpa pengaman ikut menghabiskan dana vault satunya dan demo jadi menyesatkan.
- **Penarikan saat kode berubah.** `withdraw` ikut ditolak. `emergency_withdraw` melewati pemeriksaan, hanya untuk saldo milik penanda tangan. Fungsi ini tetap memanggil kode baru, jadi keberhasilannya tidak dijamin. Jika strategi mengirim kurang dari yang diminta, vault gagal dengan `StrategyShortfall` dan saldo pengguna tidak berubah.
- **Batas resource.** Empat kontrak muat dalam satu transaksi: sekitar 3,7 juta dari batas 400 juta instruksi di testnet.
- **Alamat set demo** hanya bergantung pada `owner`, jadi pengunjung yang datang bersamaan tidak berebut storage.
- **Masa hidup.** TTL awal di testnet sekitar 7 hari, jadi skrip deploy memperpanjang factory dan semua kode menjadi sekitar 120 hari.

## CLI

```text
fuenzer-lock hash <contract>
fuenzer-lock add <nama> <contract>
fuenzer-lock check [--json]
fuenzer-lock update <nama> [--yes]
Opsi umum: --network testnet|mainnet   --rpc-url <url>
```

Cara `packages/core` membaca hash:

1. `server.getContractInstance(id)`.
2. Jika jenisnya `contractExecutableWasm`, ambil hash-nya.
3. Jika `contractExecutableExternalRef`, panggil `server.getExternalRefWasmHash(ref)`.
4. Jika token bawaan, laporkan bahwa tidak ada kode Wasm untuk dikunci.
5. Sebelum membaca, pastikan server RPC memang melayani jaringan yang dimaksud.

Isi `fuenzer.lock.json`:

```json
{
  "version": 1,
  "network": "testnet",
  "contracts": {
    "strategy": {
      "id": "C...",
      "wasmHash": "64 karakter hex",
      "source": "wasm",
      "recordedAt": "2026-12-28T00:00:00Z"
    }
  }
}
```

`source` bernilai `wasm` atau `externalRef`. CLI memakai exit code 0, 1, dan 2 sesuai PRD. Jika satu kontrak berubah dan kontrak lain gagal dibaca, hasilnya 1. Perubahan `source` dengan hash yang sama juga dianggap berubah, karena pihak yang bisa mengganti kodenya mungkin berbeda. Mainnet wajib memakai `--rpc-url` karena SDF tidak menyediakan RPC mainnet publik. Membaca mainnet aman karena CLI tidak mengirim transaksi.

`history` membaca event sistem `executable_update` lewat `getEvents`. Satu permintaan hanya memindai 10.000 ledger, jadi CLI mengikuti cursor sampai ledger terbaru dan gagal (exit code 2) jika pencarian terputus. Perubahan referensi Protocol 28 tidak menghasilkan event, jadi untuk kontrak yang memakainya hasil terbaiknya 2.

## Website

1. Browser membuat dua akun testnet sementara: pengunjung dan operator strategi.
2. Friendbot mengisi keduanya.
3. `demo-factory` membuat satu set kontrak untuk pengunjung itu.
4. Pengunjung menyetujui hash, lalu deposit ke kedua vault.
5. Operator mengganti kode kedua strategi ke versi jahat.
6. Deposit berikutnya: vault biasa kehilangan dana, vault terkunci menolak.
7. Halaman juga menampilkan bahwa deposit pertama di vault terkunci masih berisiko, sesuai batasan di PRD.

Penolakan biasanya sudah terlihat saat simulasi, sehingga tidak menghasilkan transaksi di ledger. Tampilkan error `CodeChanged` dari simulasi dan jelaskan hal itu. Jangan membuat link transaksi palsu.

Setiap transaksi dicatat sebelum dikirim. Jika jawabannya hilang, percobaan berikutnya mencari transaksi itu dulu, jadi deposit tidak terkirim dua kali. Halaman yang dimuat ulang melanjutkan dari langkah terakhir.

Demo kedua (`#shared`) memakai kontrak `shared-code`: satu transaksi mengganti kode dua kontrak, lalu kedua vault menolak.

"Check a contract" (`#check`) membaca hash kontrak testnet apa pun lewat `packages/core`. Hanya ID kontrak yang valid yang dikirim, dan halaman tidak memberi penilaian.

Jika testnet bermasalah, halaman menawarkan "Try again" dan rekaman dari `deployments/recorded-runs.json` yang diberi label.

Rilis: GitHub Actions men-deploy `apps/web` ke GitHub Pages setelah semua tes lulus. Base path mengikuti pengaturan Pages: `/` di domain sendiri, `/fuenzer-lock/` di alamat bawaan. Untuk build manual, pakai variabel `BASE_PATH`. Halaman privasi (`privacy.html`) tersedia di `/privacy`.

Tag `v*.*.*` menjalankan `.github/workflows/release.yml`: npm, crates.io, dan GitHub Release. Lihat [RELEASING.md](RELEASING.md).

Akun sementara hanya disimpan di `sessionStorage`. Tidak ada secret di repo atau di hasil build.

## Risiko keamanan

| Risiko | Penanganan |
|---|---|
| Orang lain menyetujui kode jahat | Admin dari storage sendiri, `require_auth`, dan ada tesnya |
| Kode diganti setelah ditinjau | Parameter `expected` |
| Factory disalahgunakan | Hanya untuk demo testnet, tidak menyimpan dana |
| RPC memberi jawaban salah ke CLI | CLI adalah pemeriksaan awal, penjaga utamanya library |
| Allowance tersisa | Jumlah pas dan masa berlaku pendek |

## Yang sudah dan belum diuji

**Sudah, secara lokal dengan soroban-sdk 30.1.0:** keempat error, wajib tanda tangan admin, deteksi kode yang diganti langsung, deteksi saat satu perubahan mengganti kode dua kontrak sekaligus lewat referensi Protocol 28, `check_all`, dan alur `approve_next` termasuk penolakan kembali ke kode lama.

**Sudah, di testnet (Fase 0):** build Wasm dan deploy hello-world, `getContractInstance` untuk membaca hash Wasm, serta akses RPC dan Friendbot dari browser.

**Sudah, di testnet (Fase 3):** CLI terhadap kontrak yang mengganti kodenya sendiri dan kontrak yang memakai referensi Protocol 28 (`getExternalRefWasmHash`).

**Sudah, di testnet (Fase 2):** factory, kedua vault, dan skenario lengkap lewat `npm run demo`.

**Sudah, di testnet lewat browser (Fase 4):** kedua demo website, termasuk satu perubahan referensi Protocol 28 yang membuat dua vault menolak.

**Belum:** membaca mainnet lewat CLI.
