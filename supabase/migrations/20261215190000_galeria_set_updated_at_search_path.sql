-- 2026-12-15: aviso de seguridad de Supabase «function_search_path_mutable».
-- Fija el search_path de la función del trigger de galería (no cambia su comportamiento: now() es pg_catalog).
alter function public.galeria_set_updated_at() set search_path = '';
