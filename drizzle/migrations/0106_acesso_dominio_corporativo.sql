-- Só profissionais com e-mail @cronoslogistics.com.br permanecem ativos e passam em is_active_user.

UPDATE public.profiles
SET is_active = false
WHERE is_active
  AND lower(btrim(email)) !~ '^[^[:space:]@]+@cronoslogistics\.com\.br$';

CREATE OR REPLACE FUNCTION public.is_active_user(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = _user_id
      AND is_active
      AND lower(btrim(email)) ~ '^[^[:space:]@]+@cronoslogistics\.com\.br$'
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, employee_id, is_active)
  VALUES (
    NEW.id, lower(NEW.email),
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    NULLIF(NEW.raw_user_meta_data->>'employee_id', ''),
    lower(btrim(COALESCE(NEW.email, ''))) ~ '^[^[:space:]@]+@cronoslogistics\.com\.br$'
  ) ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'funcionario')
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
