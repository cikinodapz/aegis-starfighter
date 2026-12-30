# AEGIS STARFIGHTER 3D: Analisis Game Feel & Retensi

Evaluasi end-to-end per 30 Des 2026, fokus ke satu pertanyaan: **kenapa orang belum ketagihan, dan apa yang harus dibenerin duluan?**

## 0. Status: Fase 1-3 udah live, Fase 4-5 selesai di lokal (30 Des 2026)

Analisis di bawah menggambarkan game **sebelum** perubahan ini. Angka "sesudah" dari bot `average`, 16 run per sector (`npm run sim -- --bots average --runs 16`).

| | Sebelum | Sesudah |
|---|---|---|
| Run campaign yang kalah | 0% | 16-18% dari 160 |
| Durasi sector (bot) | rata-rata 23 dtk | 52-73 dtk |
| Boss hidup | 1-3 dtk | 14 dtk (S1) sampai 35 dtk (S10) |
| Run Endless (bot, upgrade level 2) | jarang mati | sekitar 200 dtk, wave 20 |
| Geometry GPU setelah 36 dtk Endless | 1190 | 80 |
| Quit di tengah run | credits dan rekor hangus | tersimpan, termasuk kalau tab dimatikan |

**Fase 4 (Overclock Draft, Flow State, pasif kapal), diukur dengan bot yang milih modul secara acak:**

| | Hasil |
|---|---|
| Run campaign yang kalah | 17,5% dari 160 (Sector 1: 0%) |
| Flow State per sector | sekitar 2 kali |
| Endless | rata-rata wave 14 (Valkyrie) sampai 21 (Sovereign), 137-198 dtk, 8 run per kapal |

Angka modul ada di `src/data/modules.js`, sisanya di `src/data/balance.js`. Modul yang dipakai tiap run ikut kecatat otomatis dan muncul di kartu "OVERCLOCK MODULES" di `/stats`.

**Fase 5 (Threat Level, jurus boss, asteroid, Daily Ops):**

- **Threat I-V** buat sector yang udah clear. Aturannya numpuk, bounty dan skor +25% per level.
- **10 jurus khas boss**, satu per archetype. Boss setengah kebal pas jurusnya jalan, terus kebuka 2,4 detik (damage x1,5).
- **Asteroid beneran** di Sector 2, 4, 6, 8, 10, Endless, dan Daily Run. Bisa ditembak, ditabrak, dan dipakai berlindung.
- **Daily Ops:** satu run harian yang sama buat semua orang plus 3 kontrak. Posisi harian muncul otomatis, tanpa form.
- **Bug lama yang dibenerin:** boss yang mundur sedikit dianggap baru datang lagi, jadi gerakannya patah dan serangannya sering ketahan. Setelah beres, boss jauh lebih galak. Makanya `bossDamage` turun dari 1,5 ke 0,9 dan `enemyDamagePerLevel` dari 0,085 ke 0,055.

| Bot `average`, Valkyrie | Hasil |
|---|---|
| Campaign yang kalah | 19% dari 160 run (Sector 1: 0%, Sector 10: 10 dari 16) |
| Durasi sector | 61-79 dtk |
| Lama lawan boss | 16-33 dtk |
| Threat V di Sector 3 dan 6, upgrade masih rendah | 11 dari 16 kalah |

## 1. Kesimpulan

> **Game ini cakep banget tapi nggak pernah melawan balik.** Kapal, ultimate, dan audionya udah kelas atas. Masalahnya, player menang terus tanpa usaha, nggak pernah milih apa-apa, dan tamat dalam 4 menit.

Tiga hal yang paling merusak:

1. **Boss mati sebelum sempat nembak.** Di semua simulasi campaign dengan tuning sekarang, boss mengeluarkan **0** pola serangan.
2. **Nggak ada risiko.** Bot yang diem di tengah dan cuma nahan tombol tembak selalu clear Sector 1, 3, 7, dan 8. Dia baru kewalahan di Sector 5 (1 dari 4) dan Sector 10 (0 dari 3).
3. **Keluar dari Endless = semua hangus.** Credits dan best wave nggak kesimpan. Padahal Endless nyaris nggak bisa kalah, jadi keluar adalah cara normal buat selesai.

Kabar baiknya: ini masalah **tuning dan struktur**, bukan kualitas dasar. Fondasinya (kontrol, graze, combo, weapon tier) udah ada, tinggal dikasih alasan buat dipakai.

## 2. Cara ngukurnya

| Sumber | Isi |
| :--- | :--- |
| Data live | Query agregat read-only ke D1, 6–29 Des, 198 visitor, 522 launch |
| Simulasi bot | Engine asli dijalankan 60 fps tanpa render, 3–5 run per skenario. "Idle" = diem + nembak, "track" = ngikutin musuh tanpa menghindar, "dodge" = menghindar |
| Playtest | Screenshot desktop 1280×720 dan mobile 390×844, plus ukur frame time di GPU asli |
| Kode | Baca engine, senjata, musuh, VFX, audio, UI, worker |

**Batasan:** 3 visitor teratas menyumbang 40% launch (kemungkinan termasuk lo sendiri). Polanya tetap sama setelah mereka dikeluarkan: 219 clear vs 4 kalah, 93% rank S. Visitor yang nggak pernah launch bisa juga sebagian bot atau crawler. Bot simulasi bukan manusia, tapi durasinya dekat dengan data asli.

## 3. Bukti

### Funnel pemain asli

| Metrik | Angka | Artinya |
| :--- | ---: | :--- |
| Visitor yang pernah launch | 94 / 198 (47%) | Desktop 33%, mobile 66% |
| Launch cuma sekali | 47 / 94 (50%) | Separuh nggak nyoba lagi |
| Sector 1 ditinggal di tengah jalan | 26 / 94 (28%) | Nggak ada yang mati di sini, mereka **pergi** |
| Campaign: clear vs kalah | 300 vs 4 | 98,7% menang |
| Rank S | 281 / 300 (94%) | Rank nggak ada artinya |
| Endless yang tercatat selesai | 7 / 142 (5%) | 135 run hilang tanpa hasil |
| Balik di hari lain | 13 / 198 (6,6%) | Nggak ada alasan buat balik |
| Launch terbanyak setelah S1 | S10 (73x) | Player loyal kehabisan konten, jadi farming S10 |

### Tempo dan ancaman

| Sector | Durasi asli (avg) | Boss spawn → layar clear (asli) | Boss hidup (bot) | Serangan boss | Layar kosong | Ult aktif |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 25 dtk | 4,5 dtk | 1,1 dtk | 0 | 56% | 25% |
| 5 | 25 dtk | 3,6 dtk | 1,6 dtk | 0 | 39% | 39% |
| 8 | 26 dtk | 4,0 dtk | 2,2 dtk | 0 | 43% | 46% |
| 10 | 36 dtk | 5,2 dtk | 3,0 dtk | 0 | 40% | 54% |

- Angka "spawn → clear" sudah termasuk jeda victory sekitar 2 detik.
- Boss butuh ±2,6 dtk buat terbang ke posisi tempur, dan selama itu bisa dipukul tapi belum boleh nembak (`EnemyManager.js:618`). Hampir semuanya mati di jalan.
- **Seluruh campaign = 227 detik.** Total credits-nya 15.645, sedangkan semua upgrade Hangar cuma 15.074. Sekali tamat, ekonomi selesai.
- Endless tanpa upgrade: bot yang nggak menghindar nyampe **wave 41 dalam 4 menit**, kena 3 hit, HP penuh, dapat 42.815 credits.

## 4. Rapor

Skor ini penilaian gue, bukan hasil ukur.

| Aspek | Skor | Catatan |
| :--- | :---: | :--- |
| Identitas visual & kapal | 9 | Aset terkuat |
| Kontrol & movement | 7,5 | Responsif, banking enak, offset touch pas |
| Layout mobile | 7 | Playfield lega, ada beberapa teks kepotong |
| Audio | 6 | SFX punchy, musik monoton |
| Combat juice | 5,5 | Crit dan graze bagus; peluru tipis, bahaya nggak kerasa |
| Progression & meta | 3 | Abis dalam sekali tamat |
| Pilihan & build | 2,5 | Nggak ada satu pun keputusan dalam run |
| Tantangan & tensi | 2 | Hampir mustahil kalah |
| Boss | 2 | Modelnya keren, fight-nya nggak ada |
| Alasan buat balik | 2 | Nggak ada target jangka pendek |

## 5. Diagnosis per loop

Game yang nagih punya tiga loop yang saling nyambung. Sekarang tiga-tiganya putus.

### Loop detik: hindar → graze → kill → combo
- **Graze udah ada dan ini bibit terbaik game ini**, tapi nggak kepakai karena jarang ada peluru yang mengancam.
- Combo cuma teks kecil di pojok. Nggak ada bar sisa waktu, jadi nggak ada rasa "jangan sampai putus".
- Ultimate aktif 22–54% waktu dan bikin kebal penuh. Yang harusnya momen puncak jadi keadaan normal.

### Loop menit: makin kuat → pilih → diuji
- MK-I ke MK-VIII selesai dalam 13–18 detik di sector akhir, lalu diulang dari nol tiap sector. Terlalu cepat buat dinikmati.
- **Nggak ada pilihan sama sekali.** Semua run identik, jadi nggak ada cerita "build gue tadi gila".
- Enam kapal rasanya sama: senjata utama pakai kode yang sama, dan keenam ultimate sekarang berpola beam + tesla/rudal. Dua ultimate yang benar-benar beda (Phantom Overdrive dan Vector Reversal) justru sudah dilepas. Kodenya masih ada, sekitar 850 baris nggak terpakai.
- Deskripsi sector menjanjikan bahaya unik (asteroid padat, radiasi matahari), tapi mekaniknya sama. Asteroid murni hiasan.

### Loop hari: target → balik → kemajuan
- Nggak ada misi, mastery, atau tingkat kesulitan lanjutan.
- Layar hasil nggak nunjukin best score, jarak ke upgrade berikutnya, atau sisa HP boss. Padahal "dikit lagi!" itu bahan bakar utama *one more run*.

## 6. Yang perlu di-polish

### Bug & penghambat (kecil, dampak besar)
- [ ] Quit Endless atau campaign menghanguskan credits dan rekor (`main.js`, `onBackToTitle`). Terbukti: quit di wave 9 = 0 CR, best wave 0.
- [ ] HUD Endless selalu nulis `×1.0` karena `difficulty` nggak pernah dikirim `_emitHud` (`UIManager.js:380`).
- [ ] Rank cuma dihitung dari sisa HP. `damageTaken` dicatat tapi nggak dipakai.
- [ ] Geometry GPU bocor: 59 → 1.190 dalam 36 detik Endless, dan nggak turun setelah keluar. Musuh, pickup, ekor rudal, dan cincin bom nggak di-dispose. Risiko buat HP kentang.
- [ ] Ada hitch sampai ±0,7 dtk di awal combat dan di tengah Endless, kemungkinan kompilasi shader. Selain itu performa desktop aman (median 7 ms per frame).
- [ ] `ship_lumina.png` 3,1 MB, padahal kapal lain 54–184 KB.
- [ ] Satu test lama gagal (`phantom-overdrive.test.mjs`), dan README + AGENTS.md masih nyebut ultimate lama.

### Feel
- [ ] **Bahaya nggak kerasa.** Di HP 14/140 layar sama persis kayak HP penuh. Butuh vignette merah, detak jantung, dan musik diredam.
- [ ] **Mati nggak ada momennya.** Modal muncul di frame yang sama dan nutupin ledakan kapal sendiri. Butuh slow-mo ±0,8 dtk dulu.
- [ ] **Peluru player tipis dan pucat.** MK-VIII "God-Tier" keliatan kayak garis putus-putus. Butuh glow, ukuran naik per tier, dan muzzle flash.
- [ ] **Warna peluru tabrakan.** Beam boss cyan (`0x38f6ff`) mirip peluru player, aimed burst kuning mirip railgun. Aturan: musuh selalu hangat dengan inti putih, player selalu dingin.
- [ ] **Hitstop cuma ada di boss.** Tambah 30–60 ms buat kill besar dan turret.
- [ ] Banner ultimate nimpa HP bar boss, di desktop dan mobile.
- [ ] Angka damage numpuk sampai nggak kebaca di mobile. Gabungin hit beruntun jadi satu angka yang naik.
- [ ] Shockwave ultimate keliatan segi banyak, bintang dekat kamera jadi kotak besar.
- [ ] Mobile: label menu kepotong ("ENDLESS SURVIVA…") dan Valkyrie keluar frame di title.
- [ ] Musik: semua sector pakai arpeggio 8 not yang sama. Kasih nada dasar per sector dan layer yang nambah sesuai combo.
- [ ] Belum ada petunjuk kontrol di dalam game, dan auto-fire desktop default-nya mati.

## 7. Fitur yang bikin nagih

Urut dari dampak terbesar.

1. **Overclock Draft (wajib).** Tiap beberapa wave, waktu melambat dan player milih 1 dari 3 modul. Contoh: "Rudal pecah jadi 3", "Graze nembakin tesla", "HP maks -30%, damage +60%". Ini yang ngubah run identik jadi build.
2. **Flow State.** Rantai graze + kill ngisi meter. Pas penuh: 4 detik dunia melambat, musik kebuka, skor ×2. Kena hit = putus. Bikin main berani lebih menguntungkan daripada main aman.
3. **Boss sungguhan.** Intro singkat, fase di 66% dan 33%, plus satu jurus khas per archetype yang bisa dipelajari dan dihukum balik.
4. **Identitas kapal.** Satu pasif yang ngubah cara main. Contoh: Viper graze-nya dobel, Sovereign nyembuhin diri dari kill, Noctis mantulin peluru (pakai lagi kode Vector Reversal).
5. **Threat Level.** Sector yang udah clear bisa diulang di tingkat lebih kejam dengan bounty lebih gede. Nambah umur konten tanpa bikin sector baru, dan pas buat player yang sekarang farming S10.
6. **Layar hasil yang manggil balik.** Rekor baru, "Boss sisa 8%", "Kurang 340 CR buat Plasma Core LV.3", dan tombol retry instan.
7. **Daily Contract & Daily Run.** 3 misi harian plus satu run dengan seed yang sama buat semua orang. Hasilnya otomatis: "Lebih baik dari 82% pilot hari ini". Tanpa form, sesuai aturan project.
8. **Bahaya sector.** Asteroid yang bisa ditabrak dan ditembak, solar flare, badai ion.

## 8. Yang jangan dulu

- **Kapal atau ultimate baru.** Mayoritas commit terakhir ke sini, padahal ini bagian yang udah paling kuat.
- **Ngunci kapal yang udah kebuka.** Bertentangan dengan preferensi project. Pakai mastery per kapal.
- **Form nama atau leaderboard manual.** Sama, udah jelas dilarang di AGENTS.md.
- **FOMO, energi, atau streak yang menghukum.** Nagihnya harus dari jago dan penasaran, bukan rasa bersalah.
- **Iklan dan submit ke portal.** Dengan retensi 6,6%, traffic baru bakal bocor. Benerin core dulu.

## 9. Tuning yang udah diuji

Gue coba beberapa preset di engine asli. Preset B = boss kebal sampai tiba, HP boss ×8, HP musuh ×1,5, XP senjata ×0,45, charge ult ×0,45. Sector 5 dites dengan semua upgrade LV.1, Sector 10 LV.3.

| Sector | Boss hidup | Durasi sector | Serangan boss | Layar kosong |
| :--- | :--- | :--- | :--- | :--- |
| 1 | 1 → 14 dtk | 18 → 34 dtk | 0 → 4 | 56% → 29% |
| 5 | 2 → 25 dtk | 24 → 51 dtk | 0 → 10 | 39% → 16% |
| 10 | 3 → 30–36 dtk | 28 → 58–63 dtk | 0 → 16–20 | 40% → 16% |

**Penting:** bot tetap menang 100% di preset B, kebanyakan rank S. Jadi bikin musuh lebih tebal aja nggak cukup. Ancamannya juga harus naik (damage, pola, kebal ult dipotong), kalau nggak hasilnya cuma lebih lama, bukan lebih seru.

## 10. Target keberhasilan

| Metrik | Sekarang | Target |
| :--- | ---: | ---: |
| Durasi sector | 25 dtk | 75–120 dtk |
| Boss hidup | 1–3 dtk | 15 dtk (S1) sampai 40 dtk (S10) |
| Run campaign yang kalah | 1% | 15–25% |
| Rank S | 94% | 10–15% |
| Sector 1 ditinggal | 28% | < 15% |
| Endless yang tercatat selesai | 5% | > 80% |
| Balik di hari lain | 6,6% | > 12% |

Dengan ±200 visitor per bulan, angka retensi masih gampang goyang. Pakai buat lihat arah, bukan vonis.
