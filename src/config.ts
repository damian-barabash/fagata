export const SUPABASE_URL = "https://tifcymkxukywstbngppj.supabase.co";
// Klucz publiczny z założenia: dostęp do danych ogranicza RLS.
export const SUPABASE_KEY = "sb_publishable_uFOhRhco0GMcAqut12MKJg_D2H8Muhc";
export const TRACK_URL = `${SUPABASE_URL}/functions/v1/t`;

export type Settings = {
  target_url: string;
  delay_ms: number;
  cover: "bristol" | "klub";
  controller_name: string;
  controller_contact: string;
};
export const DEFAULTS: Settings = {
  target_url: "https://www.kupbilecik.pl/pl/event/234139/czestochowa/fagata",
  delay_ms: 2200,
  cover: "bristol",
  controller_name: "",
  controller_contact: "",
};

export async function loadSettings(timeout = 2500): Promise<Settings> {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/settings?select=target_url,delay_ms,cover,controller_name,controller_contact`, {
      headers: { apikey: SUPABASE_KEY },
      signal: AbortSignal.timeout(timeout),
    });
    const [s] = await r.json();
    return s?.target_url?.startsWith("https://") ? s : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}
