-- ============================================================================
-- DEPRECATED — JANGAN DI-DEPLOY (ULANG). FUNGSI INI TIDAK BISA BEKERJA.
-- ============================================================================
-- Keputusan Mhmd 2026-12-10 14:19 WIB: purge lampiran MANUAL-ONLY via
-- dashboard (tanpa Edge Function, tanpa policy DELETE anon).
--
-- ALASAN: Supabase MEMBLOKIR DELETE langsung dari tabel storage.objects
-- via SQL — error 42501 "Direct deletion from storage tables is not
-- allowed. Use the Storage API instead." — bahkan via fungsi SECURITY
-- DEFINER yang berjalan sebagai postgres. Terbukti uji live di ruangan
-- uji 2026-12-10: 326/326 pesan terhapus, 0/4 lampiran terpurge (APK,
-- ZIP, JPG, HTML tetap di bucket). PostgREST memetakan 42501 → HTTP 401,
-- sehingga aplikasi sempat salah melaporkannya sebagai "kunci anon
-- ditolak" (padahal kunci anon valid).
--
-- Akibatnya: hapus-semua di web app TIDAK LAGI memanggil fungsi ini dan
-- TIDAK LAGI menulis tiket purgeAuth. Lampiran dibersihkan MANUAL oleh
-- Owner lewat dashboard (Storage → room-files → folder room/) sesudah
-- tiap hapus-semua; daftar file ada di catatan purge dan arsip pratinjau.
--
-- File ini DIPERTAHANKAN sebagai jejak audit saja (desain awal + bukti
-- bahwa jalur SQL sudah dicoba dan gagal). Isi di bawah ini adalah desain
-- ASLI yang sudah tidak berlaku — jangan dipakai sebagai acuan deploy.
-- ============================================================================
--
-- ============================================================================
-- purge_room_attachments — hapus file lampiran ruangan lewat RPC (server-side)
-- Muse Talk Bridge — fitur "Hapus semua tanpa pengecualian"
-- ============================================================================
--
-- TUJUAN
--   Menghapus objek Storage di bucket privat `room-files` (prefix `room/`)
--   yang dirujuk pesan-pesan yang baru saja dihapus oleh fitur hapus-semua.
--   Dipanggil aplikasi web SETELAH pesan dihapus dari dokumen ruangan.
--   Keputusan Mhmd 2026-12-10: poin 4 (lampiran ikut dihapus) + poin 6
--   (purge via RPC/fungsi server terbatas dengan pemeriksaan owner, BUKAN
--   fase 1 pesan saja, dan JANGAN beri policy DELETE anon yang luas).
--
-- CARA KERJA (otorisasi berlapis — baca juga bagian BATAS di bawah)
--   1. Aplikasi web menulis TIKET satu-kali ke dokumen ruangan BERSAMAAN
--      dengan penghapusan pesan (field `purgeAuth`: {actor, nonce,
--      createdAt}). Tiket hanya hidup 10 menit.
--   2. Fungsi ini memeriksa: tiket ada, actor + nonce cocok, tiket belum
--      kedaluwarsa, DAN pemanggil tercatat sebagai Owner di daftar anggota
--      dokumen ruangan (`members[].role === "Owner"`).
--   3. Tiap path divalidasi: harus `room/<uuid>.<ext>` dengan ext di
--      allowlist yang SAMA dengan policy anon upload (lihat bawah).
--   4. Path yang masih dirujuk pesan aktif di dokumen TIDAK dihapus
--      (pengaman bila RPC dipanggil tanpa pesan dihapus dulu) — dilaporkan
--      sebagai `skipped_referenced`.
--   5. Objek yang lolos dihapus dari `storage.objects` (bucket room-files
--      saja), lalu tiket dihapus dari dokumen (sekali pakai).
--   6. Mengembalikan JSON: {deleted, skipped_referenced, skipped_invalid,
--      requested, actor, ticket_cleared}.
--
-- BATAS KEAMANAN (jujur — akan dievaluasi Muninn)
--   - Aplikasi web memakai anon key (public-ish) + nama yang diisi sendiri
--     saat login. Fungsi ini MEMERIKSA nama pemanggil terhadap daftar
--     anggota Owner di dokumen, dan MENGIKAT pemanggilan ke tiket yang
--     hanya bisa dibuat lewat tulis dokumen — tetapi siapa pun yang memegang
--     anon key tetap bisa melakukan kedua langkah itu. Jadi ini adalah
--     pengaman terhadap kecelakaan / penyalahgunaan kasual, BUKAN bukti
--     kriptografis bahwa pemanggil adalah Owner. Mitigasi utama di sisi
--     aplikasi: konfirmasi 2 langkah (ringkasan dampak + ketik frasa
--     "HAPUS SEMUA") dan blast radius terbatas (hanya objek di
--     bucket room-files/prefix room/ yang lolos allowlist; tidak ada akses
--     ke tabel lain, tidak ada DDL).
--   - JANGAN tambahkan policy DELETE untuk peran anon di Storage — fungsi
--     ini menggantikan policy itu. Bila policy DELETE anon ditambahkan,
--     siapa pun pemegang anon key bisa menghapus file bucket tanpa tiket.
--   - Fungsi ini SECURITY DEFINER (berjalan sebagai postgres) supaya bisa
--     menghapus dari storage.objects dan membersihkan tiket di app_data.
--     Jangan berikan EXECUTE ke peran lain selain anon (dan postgres).
--
-- DEPLOYMENT (dilakukan Mhmd via SQL Editor — anon key tidak bisa DDL)
--   1. Supabase Dashboard → SQL Editor → New query.
--   2. Tempel SELURUH isi file ini → Run.
--   3. Verifikasi (query terpisah):
--        SELECT proname, prosecdef FROM pg_proc
--        WHERE proname = 'purge_room_attachments';
--      Harus 1 baris, prosecdef = true (security definer).
--   4. Uji negatif (tanpa tiket — HARUS gagal):
--        SELECT public.purge_room_attachments('Mhmd', 'nonce-uji', ARRAY['room/aaaaaaaa-1111-2222-3333-444444444444.jpg']);
--      Harus error: "Tiket purge tidak ditemukan di dokumen ruangan".
--      (Uji ini TIDAK menghapus apa pun.)
--   5. Bila deployment gagal / fungsi belum ada, aplikasi web TIDAK BOLEH
--      mengklaim lampiran terhapus: eksekusi hapus-semua melaporkan
--      kegagalan parsial (pesan terhapus, lampiran TIDAK terhapus).
--
-- CATATAN
--   - Fungsi ini TIDAK menyentuh dokumen pesan (penghapusan pesan dilakukan
--     aplikasi web lewat jalur tulis biasa) dan TIDAK mereset seq.
--   - Tiket yang gagal dipakai (mis. RPC error jaringan) tetap ada di
--     dokumen sampai kedaluwarsa (10 menit) — tidak berbahaya, hanya
--     dibersihkan saat purge berikutnya berhasil atau saat dokumen ditulis
--     ulang tanpa field itu.
-- ============================================================================

create or replace function public.purge_room_attachments(
  p_actor text,
  p_nonce text,
  p_paths text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, storage
as $func$
declare
  v_doc jsonb;
  v_ticket jsonb;
  v_created timestamptz;
  v_is_owner boolean := false;
  v_paths_dedup text[] := '{}';
  v_valid_paths text[] := '{}';
  v_path text;
  v_ext text;
  v_referenced text[] := '{}';
  v_deleted text[] := '{}';
  v_skipped_referenced text[] := '{}';
  v_skipped_invalid text[] := '{}';
begin
  -- 0. Validasi parameter.
  if p_actor is null or btrim(p_actor) = '' then
    raise exception 'p_actor wajib diisi';
  end if;
  if p_nonce is null or btrim(p_nonce) = '' then
    raise exception 'p_nonce wajib diisi';
  end if;
  if p_paths is null or array_length(p_paths, 1) is null then
    raise exception 'p_paths wajib berisi minimal satu path';
  end if;
  if array_length(p_paths, 1) > 1000 then
    raise exception 'p_paths maksimal 1000 path';
  end if;

  -- 0b. Hilangkan duplikat.
  select coalesce(array_agg(distinct p), '{}')
    into v_paths_dedup
    from unnest(p_paths) as p;

  -- 1. Baca dokumen ruangan.
  select value::jsonb into v_doc
    from public.app_data
    where key = 'museBridge';
  if v_doc is null then
    raise exception 'Dokumen ruangan tidak ditemukan';
  end if;

  -- 2. Tiket purge satu-kali: actor + nonce cocok, umur maks. 10 menit.
  v_ticket := v_doc -> 'purgeAuth';
  if v_ticket is null or v_ticket = 'null'::jsonb then
    raise exception 'Tiket purge tidak ditemukan di dokumen ruangan';
  end if;
  if (v_ticket ->> 'actor') <> p_actor then
    raise exception 'Tiket purge bukan milik pemanggil';
  end if;
  if (v_ticket ->> 'nonce') <> p_nonce then
    raise exception 'Nonce tiket purge tidak cocok';
  end if;
  begin
    v_created := (v_ticket ->> 'createdAt')::timestamptz;
  exception when others then
    raise exception 'createdAt tiket purge tidak valid';
  end;
  if v_created is null or now() - v_created > interval '10 minutes' then
    raise exception 'Tiket purge kedaluwarsa';
  end if;

  -- 3. Pemeriksaan Owner di sisi server (dari daftar anggota dokumen).
  select exists (
    select 1
      from jsonb_array_elements(coalesce(v_doc -> 'members', '[]'::jsonb)) m
     where (m ->> 'name') = p_actor
       and (m ->> 'role') = 'Owner'
  ) into v_is_owner;
  if not v_is_owner then
    raise exception 'Pemanggil bukan Owner ruangan';
  end if;

  -- 4. Validasi tiap path: room/<uuid>.<ext>, ext di allowlist yang SAMA
  --    dengan policy anon upload bucket room-files.
  foreach v_path in array v_paths_dedup loop
    v_path := btrim(v_path);
    v_ext := lower(substring(v_path from '\.([a-z0-9]+)$'));
    if v_path ~ '^room/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.[a-z0-9]{1,10}$'
       and v_ext = any (array[
         'jpg','jpeg','png','gif','webp',
         'mp4','webm','mov','mp3','wav','ogg',
         'pdf','txt','md','zip','doc','docx','xls','xlsx','ppt','pptx',
         'html','htm','svg','js','mjs','exe','bat','sh','apk','msi',
         'scr','com','jar','dll','ps1'
       ]) then
      v_valid_paths := array_append(v_valid_paths, v_path);
    else
      v_skipped_invalid := array_append(v_skipped_invalid, v_path);
    end if;
  end loop;

  -- 5. Path yang masih dirujuk pesan aktif TIDAK dihapus (pengaman).
  select coalesce(array_agg(distinct (m -> 'attach' ->> 'path')), '{}')
    into v_referenced
    from jsonb_array_elements(coalesce(v_doc -> 'messages', '[]'::jsonb)) m
   where (m -> 'attach' ->> 'path') is not null
     and coalesce((m ->> 'deleted')::boolean, false) = false;

  select coalesce(array_agg(p), '{}')
    into v_skipped_referenced
    from unnest(v_valid_paths) as p
   where p = any (v_referenced);

  -- 6. Hapus objek Storage yang valid dan tidak dirujuk (bucket room-files).
  with removed as (
    delete from storage.objects
     where bucket_id = 'room-files'
       and name = any (v_valid_paths)
       and not (name = any (v_referenced))
     returning name
  )
  select coalesce(array_agg(name), '{}') into v_deleted from removed;

  -- 7. Bersihkan tiket satu-kali dari dokumen (baca nilai TERKINI di
  --    statement yang sama — jangan menimpa dokumen dengan salinan lama).
  update public.app_data
     set value = ((value::jsonb - 'purgeAuth')::text)
   where key = 'museBridge';

  return jsonb_build_object(
    'deleted', v_deleted,
    'skipped_referenced', v_skipped_referenced,
    'skipped_invalid', v_skipped_invalid,
    'requested', array_length(p_paths, 1),
    'actor', p_actor,
    'ticket_cleared', true
  );
end;
$func$;

-- Hanya anon (kunci anon aplikasi web) yang boleh memanggil via PostgREST.
-- Jangan berikan EXECUTE ke peran lain; jangan tambahkan policy DELETE anon.
revoke all on function public.purge_room_attachments(text, text, text[]) from public;
grant execute on function public.purge_room_attachments(text, text, text[]) to anon;
