-- Botão "Limpar resolvidos" no painel "Erros da app" do BI Estúdio.
-- Apaga só os erros que já estão marcados como resolvidos. Corre no SQL Editor do Supabase.

create or replace function public.bi_admin_erros_limpar(p_gh text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    l text := bi_quem(p_gh);
    n integer;
begin
    delete from public.bi_erros_app where resolvido;
    get diagnostics n = row_count;
    return n;
end;
$$;

revoke all on function public.bi_admin_erros_limpar(text) from public;
grant execute on function public.bi_admin_erros_limpar(text) to anon, authenticated;

notify pgrst, 'reload schema';
