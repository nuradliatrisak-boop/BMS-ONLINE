// Import catatan "Pengeluaran Solar (SJ Solar)" ke Laporan Divisi > Stok Solar > Solar Keluar (tabel SolarTx, tipe KELUAR).
//
// CARA PAKAI (dari folder backend):
//   node scripts/importSolarKeluar.js                  -> DRY-RUN: cek ke database, tampilkan rencana, TIDAK menulis apa pun
//   node scripts/importSolarKeluar.js --apply          -> benar-benar menyimpan baris yang BARU saja
//   node scripts/importSolarKeluar.js --apply --tanpa-mirip
//                                                       -> baris "mirip" tidak disimpan (default: disimpan + diberi tanda CEK-DUPLIKAT)
//   node scripts/importSolarKeluar.js --rinci          -> dry-run + daftar tiap baris BARU dengan transaksi sistem di tanggal yang sama
//   node scripts/importSolarKeluar.js --parse --csv=preview.csv   -> hanya baca catatan, tanpa database (buat cek manual)
//
// ANTI-DOUBLE: sebelum menyimpan, tiap baris dicocokkan ke Solar Keluar yang SUDAH ada di sistem
// (tanggal + liter + lokasi/nama, satu-lawan-satu). Yang sudah ada dilewati. Aman dijalankan berulang.
import path from "path";
import fs from "fs";

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const PARSE_ONLY = args.includes("--parse");
const SERTAKAN_MIRIP = !args.includes("--tanpa-mirip");
const RINCI = args.includes("--rinci");
const CSV_OUT = (args.find((a) => a.startsWith("--csv=")) || "").slice(6);

// ---------- Pengaturan yang boleh Anda ubah ----------
const HARI_INI = "2026-12-09";   // tanggal setelah ini dianggap salah ketik -> ditahan
const AWAL_VALID = "2026-07-29"; // tanggal sebelum ini dianggap salah ketik -> ditahan
// nama (kolom "Nama" di Solar Keluar) per wilayah. Wilayah yang tidak ada di sini -> nama = nama wilayah.
const NAMA_PER_LOKASI = {
  Cipinang: "PT Aiko",
  Cimanggis: "PT LTM",
  Ciracas: "PT Djasipa",
  "Kp Rambutan": "PT Pitaco",
};
const TANDA = "Impor catatan SJ Solar";
const BATAS_BESAR = 500; // transaksi sistem >= ini yang belum cocok ke catatan manapun dianggap mungkin gabungan pengiriman (mis. Romi 700 L)
const TANDA_CEK = "[CEK-DUPLIKAT]";

// ---------- Catatan mentah (persis dari file) ----------
const RAW = `
5/12/2026: ke mandala bahari solar 400 lt(16 jerigen)
8/12/2026: cimanggis 500lt(20 jerigen)
29/11/2026: gabus 500 lt
3/12/2026: mandala bahari 300 lt (12 jerigen)
2/12/2026: gabus 500 lt (20 jerigen)
5/12/2026: kp rambutan 150lt( 6 jerigen)
5/12/2026: cimanggis 350 lt (14 jerigen)
2/12/2026: kp rambutan 550 lt( 22 jerigen)
24/9/2026: cipinang 200 lt(8 jerigen)
28/9/2026: PT AIKO cipinang 200 lt( 8 jerigen)
05/10/2026: PT AIKO CIPINNG 200LT (8 jerigen)
12/10/2026: 200 lt(8 jerigen)
19/10/2026: cipinang 100 lt
22/10/26: cipinang 200 lt
30/10/26: 8 jerigen 200 lt
cipinang'
9/11/26: cipinang 200 lt
11/12/26: PT LTM CIMANGGIS 400 LT
24/11/26: CIMANGGIS 200LT
27/11/26: KP RAMBUTAN 550 LT
27/11/26: PT DJASIPA 300 LT
26/11/26: BABELAN 300 LT
23/11/26: KP RAMBUTAN 100 LT
24/11/26: KP RAMBUTAN 200 LT
24/11/26: PT DJASIPA 300 LT
23/11/26: CIMANGGIS 400 LT
22/11/26: KP BAHARI 250 LT
26/11/26: MANDALA BAHARI 300 LT
14/11/26: GABUS 500 LT
21/11/26: GABUS 500
23/10/26: GABUS 450 LT
26/8/26: GABUS 500 LT
30/8/26: GABUS 450 LT
30/8/26: OLI HIDROLIK 20 LT GABUS
12/09/26: 400 LT GBUS
19/09/26: GABUS 500 LT
26/10/26: GABUS 500 LT
09/10/26: GABUS 500 LT
12/10/26: GABUS 500 LT
16/10/26: GABUS 500 LT
18/10/26: GABUS 300 LT
25/10/26: GABUS 500 LT
28/10/26: GABUS 500 LT
11/4/26: 300 LT KALI BEKASI
17/11/26: GABUS 500 LT
20/11/26: GABUS 300 LT
05/08/26: CIMANGGIS 100 LT
08/08/26: CIMANGGIS 200
13/08/26: CIMANGGIS 300
15/08/26: CIMANGGIS 500 LT
18/07/26: CIMANGGIS 150 LT
18/08/26: CIMANGGIS 300 LT
19/08/26: CIMANGGIS 200 LT
20/8/26: CIMANGGIS 200 LT
23/08/26: CIMNGGIS 325 LT
28/08/26; CIMANGGIS 100 LT
28/08/26: CIMANGGIS 350 LT
31/08/26: 500 LT CIMANGGIS
2/9/26: 500 LT CIMANGGIS
3/9/26: CIMANGGIS 400 LT
6/9/26: 400LT CIMANGGIS
23/8/26: CIMANGGIS OLI HIDROLIK 200 LT
6/9/26: OLI HIDROLIK 20 LT CIMANGGIS
2/9/26: CIMANGGIS OLI MESIN 10 LT
12/9/26: SOLAR CIMANGGIS 350 LT
15/9/26: 500LT CIMANGGIS
18/9/26: 500LT CIMANGGIS
22/09/26; 200 LT CIMANGGIS
24/9/26: CIMANGGIS 450 LT
28/09/26: 500 LT CIMANGGIS
1/10/26: CIMANGGIS 450 LT
3/10/26: 400LT CIMNGGIS
6/10/26: 250 LT CMNGS
8/10/26: 350 LT CMGS
10/10/26: 500LT CMNGS
13/10/26: 500 LT CMGS
17/10/26: 500 LT CMGS
21/10/26: CMGS 500LT
24/10/26: 500LT CMGS
28/10/26: 350 LT CMGS
3/11/26: 500LT CMGS
6/11/26: 500LT CMGS
10/11/26: 250 LT CMGS
14/11/26; 400 LT CMGS
17/11/26: CMGS 300 LT
15/11/26: MANDALA BAHARI 200 LT
16/11/26: MANDALA BAHARI 200 LT
10/8/26: PT DJASIPA CIRACAS 150 LT
11/8/26: PT DJASIPA CIRACAS 300 LT
14/8/26: DJASIPA 500 LT
16/8/26: PT DJASIPA 400 LT
18/8/26:PT DJASIPa 400 lt
20/8/26: PT DJASIPA 400 LT
22/8/26: PT DJASIP 400 LT
24/8/26: PT DJASIPA 400 LT
26/08/26: PT DJASIPA 400LT
28/8/26: PT DJASIPA 400 LT
30/8/26:PT DJASIPA 400 LT
1/9/26: PT DJASIPA 400LT
6/9/26: PT DJASIPA 400LT
8/9/26: PT DJASIPAA 400 LT
12/9/26: PT DJASIPA 600LT
12/9/26: PT DJASIPA 300LT
14/9/26: PT DJASIPA 600LT
18/9/26: PT DJASIPA 500LT
21/9/26: PT DJASIP 500lt
23/9/26: PT DJASIPA 500LT
25/9/26: 500LT DJASIPA
29/9/26: 500LT DJASIPA
2/10/26: PT DJASIPA 500LT
11/10/26: PT DJASIPA 500LT
14/10/26: PT DJASIPA 500LT
16/10/26: PT DJASIPA 500LT
20/10/26: PT DJASIPA 500LT
23/10/26: 500 LT PT DJASIPA
26/10/26: 500LT PT DJASIPA
1/11/26: 300 LTPT DJASIPA
4/11/26: 500PT DJASIPA
6/11/26: 250 LTPT DJASIPA
9/11/26: 400LTPT DJASIPA
14/11/26: 300LTPT DJASIPA
29/07/26: 100LT PT PITACO KP RAMBUTAN
31/7/26: 200LT PT PITACO KP RAMBUTAN
4/8/26: 250LTPT PITACO KP RAMBUTAN
6/8/26: 300LTPT PITACO KP RAMBUTAN
8/8/25: 200LTPT PITACO KP RAMBUTAN
10/8/26: 150LTPT PITACO KP RAMBUTAN
12/8/26: 300LTPT PITACO KP RAMBUTAN
13/8/26: 300LTPT PITACO KP RAMBUTAN
16/8/26: 100LTPT PITACO KP RAMBUTAN
19/8/26: 400LTPT PITACO KP RAMBUTAN
24/8/26: 500LTPT PITACO KP RAMBUTAN
27/8/26: 400LTPT PITACO KP RAMBUTAN
30/8/26 400LTPT PITACO KP RAMBUTAN
2/9/26: 400LTPT PITACO KP RAMBUTAN
4/9/26: 500LTPT PITACO KP RAMBUTAN
7/9/26: 500LTPT PITACO KP RAMBUTAN
11/9/26: 400LTPT PITACO KP RAMBUTAN
13/9/26: 350LTPT PITACO KP RAMBUTAN
17/9/26: 500LTPT PITACO KP RAMBUTAN
20/9/26: 300LTPT PITACO KP RAMBUTAN
21/9/26: 500LTPT PITACO KP RAMBUTAN
24/9/26: 500LTPT PITACO KP RAMBUTAN
27/9/26: 500LTPT PITACO KP RAMBUTAN
30/9/26: 500LTPT PITACO KP RAMBUTAN
3/10/26: 500LTPT PITACO KP RAMBUTAN
5/10/26: 500LTPT PITACO KP RAMBUTAN
6/10/26: 250LTPT PITACO KP RAMBUTAN
8/10/26: 300LTPT PITACO KP RAMBUTAN
11/10/26: 500LTPT PITACO KP RAMBUTAN
15/10/26: 500LTPT PITACO KP RAMBUTAN
19/10/26: 500LTPT PITACO KP RAMBUTAN
22/10/26: 500LTPT PITACO KP RAMBUTAN
26/10/26: 500LTPT PITACO KP RAMBUTAN
1/11/26: 400LTPT PITACO KP RAMBUTAN
4/11/26: 500PT PITACO KP RAMBUTAN
6/11/26: 250LTPT PITACO KP RAMBUTAN
9/11/26: 400LTPT PITACO KP RAMBUTAN
17/11/26: 500LTPT PITACO KP RAMBUTAN
14/11/26: 500LTPT PITACO KP RAMBUTAN
20/11/26: 450 LTPT PITACO KP RAMBUTAN
`;

// ---------- Parser ----------
const KLASIFIKASI = [
  [/PITACO/, "Kp Rambutan"],
  [/DJASIP/, "Ciracas"],
  [/AIKO|CIPINANG|CIPINNG/, "Cipinang"],
  [/CIMANGGIS|CIMNGGIS|CMNGS|CMGS/, "Cimanggis"],
  [/GABUS|GBUS/, "Gabus"],
  [/MANDALA\s*BAHARI/, "Mandala Bahari"],
  [/KP\s*BAHARI/, "Kp Bahari"],
  [/KP\s*RAMBUTAN/, "Kp Rambutan"],
  [/BABELAN/, "Babelan"],
  [/KALI\s*BEKASI/, "Kali Bekasi"],
];
const klasifikasi = (txt) => {
  const t = String(txt || "").toUpperCase();
  for (const [re, lokasi] of KLASIFIKASI) if (re.test(t)) return lokasi;
  return null;
};
const key = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const rapi = (s) => String(s || "").trim().replace(/\s+/g, " ");
const pad = (n) => String(n).padStart(2, "0");

function bacaCatatan(raw) {
  const entri = [];
  const tidakTerbaca = [];
  for (const barisAsli of raw.split("\n")) {
    const baris = barisAsli.trim();
    if (!baris) continue;
    const m = baris.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s*[:;]?\s*(.*)$/);
    if (!m) {
      // baris tanpa tanggal = lanjutan baris sebelumnya (mis. "cipinang'")
      const prev = entri[entri.length - 1];
      if (prev && !prev.placeTxt && klasifikasi(baris)) prev.placeTxt = baris;
      else tidakTerbaca.push(baris);
      continue;
    }
    let [, d, mo, y, rest] = m;
    d = Number(d); mo = Number(mo); y = Number(y);
    if (y < 100) y += 2000;
    const catatan = [];
    if (y === 2025 && mo >= 7) { y = 2026; catatan.push("tahun ditulis 25, dianggap 2026"); }

    let jerigen = null;
    rest = rest.replace(/\(?\s*(\d+)\s*jerigen\s*\)?/i, (_x, n) => { jerigen = Number(n); return " "; });
    const oli = /\bOLI\b/i.test(rest);
    let liter = null;
    const lm = rest.match(/(\d+(?:[.,]\d+)?)\s*(?:LT|LITER)/i);
    if (lm) { liter = Number(lm[1].replace(",", ".")); rest = rest.replace(lm[0], " "); }
    else {
      const fm = rest.match(/(\d{2,4})/);
      if (fm) { liter = Number(fm[1]); rest = rest.replace(fm[0], " "); }
    }
    const placeTxt = rest.replace(/[^A-Za-z\s]/g, " ").replace(/\b(SOLAR|KE)\b/gi, " ").replace(/\s+/g, " ").trim();

    const iso = `${y}-${pad(mo)}-${pad(d)}`;
    const valid = mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && !Number.isNaN(new Date(iso).getTime());
    entri.push({ raw: baris, iso, valid, liter, jerigen, oli, placeTxt, catatan });
  }

  // klasifikasi wilayah + nama; wilayah kosong -> ikut baris sebelumnya
  let prevLokasi = null;
  for (const e of entri) {
    let lokasi = klasifikasi(e.placeTxt);
    if (!lokasi && !e.placeTxt && prevLokasi) { lokasi = prevLokasi; e.catatan.push("wilayah tidak ditulis, mengikuti baris sebelumnya"); }
    e.lokasi = lokasi;
    e.nama = lokasi ? NAMA_PER_LOKASI[lokasi] || lokasi : null;
    if (lokasi) prevLokasi = lokasi;

    if (e.oli) e.status = "BUKAN_SOLAR";
    else if (!e.valid || !e.liter || !e.lokasi) e.status = "TIDAK_TERBACA";
    else if (e.iso > HARI_INI || e.iso < AWAL_VALID) e.status = "DITAHAN";
    else e.status = "OK";
  }
  return { entri, tidakTerbaca };
}

const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
function tulisCsv(entri, file) {
  const head = ["status", "tanggal", "nama", "lokasi", "liter", "jerigen", "catatan", "baris_asli"];
  const rows = entri.map((e) => [e.status, e.iso, e.nama, e.lokasi, e.liter, e.jerigen, e.catatan.join("; "), e.raw]);
  fs.writeFileSync(file, [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n"), "utf-8");
}

const { entri, tidakTerbaca } = bacaCatatan(RAW);
const hitung = (s) => entri.filter((e) => e.status === s);
const literSum = (arr) => arr.reduce((s, e) => s + e.liter, 0);
const fmt = (n) => n.toLocaleString("id-ID");

console.log(`Catatan terbaca : ${entri.length} baris`);
console.log(`  Siap dicek ke sistem : ${hitung("OK").length} baris (${fmt(literSum(hitung("OK")))} L)`);
if (hitung("BUKAN_SOLAR").length) {
  console.log(`  Dilewati (oli, bukan solar): ${hitung("BUKAN_SOLAR").length}`);
  hitung("BUKAN_SOLAR").forEach((e) => console.log(`     - ${e.raw}`));
}
if (hitung("DITAHAN").length) {
  console.log(`  DITAHAN (tanggal janggal, perlu Anda konfirmasi): ${hitung("DITAHAN").length}`);
  hitung("DITAHAN").forEach((e) => console.log(`     - ${e.raw}   (terbaca ${e.iso})`));
}
if (hitung("TIDAK_TERBACA").length || tidakTerbaca.length) {
  console.log(`  TIDAK TERBACA: ${hitung("TIDAK_TERBACA").length + tidakTerbaca.length}`);
  hitung("TIDAK_TERBACA").forEach((e) => console.log(`     - ${e.raw}`));
  tidakTerbaca.forEach((b) => console.log(`     - ${b}`));
}
const ditebak = entri.filter((e) => e.status === "OK" && e.catatan.length);
if (ditebak.length) {
  console.log(`  Dikoreksi/ditebak otomatis:`);
  ditebak.forEach((e) => console.log(`     - ${e.raw}  => ${e.catatan.join("; ")}`));
}
if (CSV_OUT) { tulisCsv(entri, CSV_OUT); console.log(`\nPreview CSV ditulis ke ${CSV_OUT}`); }
if (PARSE_ONLY) process.exit(0);

// ---------- Cek ke database + (opsional) simpan ----------
await import("dotenv/config");
const { PrismaClient } = await import("@prisma/client");
const prisma = new PrismaClient();

const canonLokasi = (v) => klasifikasi(v) || key(v);
const canonNama = (v) => {
  const k = key(v);
  const kl = klasifikasi(v);
  return kl ? key(NAMA_PER_LOKASI[kl] || kl) : k;
};
const tglKey = (d) => new Date(d).toISOString().slice(0, 10);

async function main() {
  const calon = entri.filter((e) => e.status === "OK");
  const tglMin = calon.reduce((m, e) => (e.iso < m ? e.iso : m), "9999-12-31");
  const tglMax = calon.reduce((m, e) => (e.iso > m ? e.iso : m), "0000-01-01");

  const ada = await prisma.solarTx.findMany({
    where: { tipe: "KELUAR", tanggal: { gte: new Date(`${tglMin}T00:00:00.000Z`), lte: new Date(`${tglMax}T23:59:59.999Z`) } },
    select: { id: true, no: true, tanggal: true, nama: true, lokasi: true, liter: true },
  });
  console.log(`\nSolar Keluar yang sudah ada di sistem pada ${tglMin} s/d ${tglMax}: ${ada.length} baris`);

  const dipakai = new Set();
  const baru = [], sudahAda = [], mirip = [];
  for (const e of calon) {
    const sama = (x) => !dipakai.has(x.id) && tglKey(x.tanggal) === e.iso && Math.abs(x.liter - e.liter) < 0.01;
    const kandidat = ada.filter(sama);
    const persis = kandidat.find((x) => canonLokasi(x.lokasi) === e.lokasi || canonNama(x.nama) === canonNama(e.nama));
    if (persis) { dipakai.add(persis.id); sudahAda.push({ e, x: persis }); continue; }
    if (kandidat.length) { dipakai.add(kandidat[0].id); mirip.push({ e, x: kandidat[0] }); continue; }
    baru.push(e);
  }

  for (const { e, x } of mirip) e.cek = `Tanggal & liter sama persis dengan ${x.no} (${x.nama}, ${x.liter} L) yang sudah ada di sistem`;
  for (const e of baru) {
    const besar = ada.filter((x) => !dipakai.has(x.id) && x.liter >= BATAS_BESAR && tglKey(x.tanggal) === e.iso);
    if (besar.length) e.cek = `Di sistem tanggal ini ada ${besar.map((x) => `${x.nama} ${x.liter} L (${x.no})`).join(", ")} yang mungkin sudah mencakup pengiriman ini`;
  }

  console.log(`\nHASIL PENGECEKAN`);
  console.log(`  Sudah ada di sistem (dilewati, tidak double): ${sudahAda.length}`);
  console.log(`  Mirip (tanggal+liter sama, lokasi/nama beda) : ${mirip.length}  ${SERTAKAN_MIRIP ? "-> IKUT disimpan, diberi tanda CEK-DUPLIKAT" : "-> dilewati (--tanpa-mirip)"}`);
  mirip.forEach(({ e, x }) => console.log(`     - catatan: ${e.iso} ${e.nama}/${e.lokasi} ${e.liter}L  |  di sistem: ${x.no} ${x.nama}/${x.lokasi} ${x.liter}L`));
  const akanSimpan = SERTAKAN_MIRIP ? [...baru, ...mirip.map((m) => m.e)] : baru;
  console.log(`  BARU, akan disimpan : ${akanSimpan.length} baris (${fmt(literSum(akanSimpan))} L)`);

  const dicurigai = akanSimpan.filter((e) => e.cek);
  console.log(`  Dari yang akan disimpan, ditandai ${TANDA_CEK} : ${dicurigai.length} baris (${fmt(literSum(dicurigai))} L)`);
  dicurigai.sort((a, b) => a.iso.localeCompare(b.iso)).forEach((e) => console.log(`     - ${e.iso} ${e.lokasi} ${e.liter}L : ${e.cek}`));

  const perLokasi = new Map();
  for (const e of akanSimpan) perLokasi.set(e.lokasi, (perLokasi.get(e.lokasi) || 0) + e.liter);
  [...perLokasi.entries()].sort((a, b) => b[1] - a[1]).forEach(([l, v]) => console.log(`       ${l.padEnd(16)} ${fmt(v)} L`));

  if (RINCI) {
    console.log(`\nRINCIAN baris BARU (beserta transaksi lain di sistem pada tanggal yang sama, untuk dicek mata):`);
    [...akanSimpan].sort((a, b) => a.iso.localeCompare(b.iso)).forEach((e) => {
      const harian = ada.filter((x) => tglKey(x.tanggal) === e.iso);
      console.log(`  ${e.iso}  ${e.lokasi.padEnd(15)} ${String(e.liter).padStart(4)} L   | di sistem tgl ini: ${harian.length ? harian.map((x) => `${x.nama}/${x.lokasi || "-"}/${x.liter}L`).join(", ") : "(kosong)"}`);
    });
  }

  if (!APPLY) { console.log(`\n[DRY-RUN] Tidak ada yang ditulis. Jalankan lagi dengan --apply untuk menyimpan.`); return; }
  if (!akanSimpan.length) { console.log("\nTidak ada data baru."); return; }

  // pakai ejaan nama/lokasi yang sudah ada di sistem (huruf besar/kecil), supaya laporan tidak terpecah
  const semua = await prisma.solarTx.findMany({ select: { nama: true, lokasi: true, no: true } });
  const ejaan = (daftar, v) => daftar.find((x) => key(x) === key(v)) || v;
  const namaAda = [...new Set(semua.map((s) => rapi(s.nama)))];
  const lokasiAda = [...new Set(semua.map((s) => rapi(s.lokasi)).filter(Boolean))];
  const urut = new Map();
  for (const s of semua) {
    const m = /^(SK-\d{6})-(\d+)$/.exec(s.no || "");
    if (m) urut.set(m[1], Math.max(urut.get(m[1]) || 0, Number(m[2])));
  }

  const data = akanSimpan
    .sort((a, b) => a.iso.localeCompare(b.iso))
    .map((e) => {
      const prefix = `SK-${e.iso.slice(2, 4)}${e.iso.slice(5, 7)}${e.iso.slice(8, 10)}`;
      const n = (urut.get(prefix) || 0) + 1;
      urut.set(prefix, n);
      return {
        no: `${prefix}-${pad(n)}`,
        tipe: "KELUAR",
        tanggal: new Date(e.iso),
        nama: ejaan(namaAda, e.nama),
        liter: e.liter,
        lokasi: ejaan(lokasiAda, e.lokasi),
        keterangan: `${e.cek ? `${TANDA_CEK} ${e.cek}. ` : ""}${TANDA}${e.jerigen ? ` (${e.jerigen} jerigen)` : ""}: "${e.raw}"${e.catatan.length ? ` [${e.catatan.join("; ")}]` : ""}`,
      };
    });
  const r = await prisma.solarTx.createMany({ data });
  console.log(`\nSELESAI: ${r.count} baris Solar Keluar tersimpan.`);
  console.log(`Titik peta belum terisi -> jalankan: node scripts/geocodeBackfill.js`);
  console.log(`Untuk memeriksa yang mencurigakan: cari kata CEK-DUPLIKAT di pencarian Solar Keluar (kolom keterangan).`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());