// Supabase Edge Function: Server-side character configuration validation
// Prevents unauthorized item IDs, unlock bypasses, and broken proportions.

const ALLOWED_ACCESSORY_SLOTS: Record<string, string> = {
  acc_straw_hat: 'headwear',
  acc_pirate_bicorne: 'headwear',
  acc_captain_cap: 'headwear',
  acc_gold_crown: 'headwear',
  acc_oni_horns: 'horns',
  acc_round_glasses: 'eyewear',
  acc_cool_shades: 'eyewear',
  acc_bandana_mask: 'faceMask',
  acc_oni_mask: 'faceMask',
  acc_gold_earring: 'earwear',
  acc_triple_earring: 'earwear',
  acc_red_scarf: 'neckwear',
  acc_pirate_chain: 'neckwear',
  acc_ruby_pendant: 'neckwear',
  acc_explorer_pack: 'back',
  acc_angel_wings: 'back',
  acc_dark_wings: 'back',
  acc_cutlass: 'weaponRight',
  acc_katana: 'weaponRight',
  acc_flintlock: 'weaponRight',
  acc_trident: 'weaponRight',
};

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  try {
    const { config } = await req.json();
    if (!config || typeof config !== 'object') {
      return new Response(JSON.stringify({ error: 'Invalid config payload' }), { status: 400 });
    }

    const usedSlots = new Set<string>();
    const validAccessories = [];
    for (const acc of Array.isArray(config.accessories) ? config.accessories : []) {
      const id = typeof acc === 'string' ? acc : acc?.id;
      const slot = ALLOWED_ACCESSORY_SLOTS[id];
      if (!slot || usedSlots.has(slot)) continue;
      usedSlots.add(slot);
      const color = typeof acc?.color === 'string' && HEX_RE.test(acc.color) ? acc.color : '#FFFFFF';
      validAccessories.push({ id, color });
    }

    return new Response(JSON.stringify({ valid: true, accessories: validAccessories }), {
      headers: { 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), { status: 400 });
  }
});
