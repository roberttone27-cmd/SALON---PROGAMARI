import { createClient } from "@supabase/supabase-js";

// Un singur client Supabase, folosit în paginile de login și panou.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_KEY!
);