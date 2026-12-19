import { COLLECTIONS } from './collections'
/** Cosmetic materials and motion are independent of board rules and network state. */
export const SKINS = [
  { id: 'manuscript', name: 'Manuscript', description: 'Lapis & aged gold · inspired by illuminated pages', material: 'carved', colors: { P1: 'Ivory', P2: 'Vermilion' }, motion: { duration: '360ms', easing: 'cubic-bezier(.2,.8,.25,1)' } },
  { id: 'water', name: 'Water garden', description: 'Mountain border · flowing rivers · wooden docks', material: 'water', colors: { P1: 'Pearl', P2: 'Coral' }, motion: { duration: '480ms', easing: 'cubic-bezier(.16,1,.3,1)' } },
  { id: 'classic', name: 'The original', description: 'Matte ceramic · a crisp, gentle slide', material: 'ceramic', colors: { P1: 'Forest green', P2: 'Terracotta' }, motion: { duration: '280ms', easing: 'cubic-bezier(.22,.7,.2,1)' } },
  { id: 'wood', name: 'Woodland', description: 'Warm walnut · a weightier, settled slide', material: 'wood', colors: { P1: 'Walnut', P2: 'Honey' }, motion: { duration: '380ms', easing: 'cubic-bezier(.18,.8,.3,1)' } },
  { id: 'glass', name: 'After hours', description: 'Luminous glass · a smooth, floating glide', material: 'glass', colors: { P1: 'Jade', P2: 'Amber' }, motion: { duration: '460ms', easing: 'cubic-bezier(.16,1,.3,1)' } },
  { id: 'grass', name: 'Grassland', description: 'Raised grass · stepping-stone paths · stone landings', material: 'grass', colors: { P1: 'Ivory', P2: 'Clay' }, motion: { duration: '380ms', easing: 'cubic-bezier(.2,.8,.25,1)' } },
  { id: 'lava', name: 'Lava fields', description: 'Volcanic peaks · lava channels · basalt platforms', material: 'lava', colors: { P1: 'Steel', P2: 'Ember' }, motion: { duration: '380ms', easing: 'cubic-bezier(.2,.8,.25,1)' } },
  { id: 'trees', name: 'Trees', description: 'Tree groves · woodland paths · stump landings', material: 'trees', colors: { P1: 'Ivory', P2: 'Apple' }, motion: { duration: '380ms', easing: 'cubic-bezier(.2,.8,.25,1)' } },
  { id: 'mountains', name: 'Mountains', description: 'Alpine peaks · river channels · wooden docks', material: 'mountains', colors: { P1: 'Snow', P2: 'Sunset' }, motion: { duration: '380ms', easing: 'cubic-bezier(.2,.8,.25,1)' } },
  { id: 'rocks', name: 'Rocks', description: 'Rock formations · stone paths · rock landings', material: 'rocks', colors: { P1: 'Quartz', P2: 'Copper' }, motion: { duration: '380ms', easing: 'cubic-bezier(.2,.8,.25,1)' } },
  { id: 'beach', name: 'Beach', description: 'Ocean surrounds · sandy paths · island landings', material: 'beach', colors: { P1: 'Pearl', P2: 'Coral' }, motion: { duration: '380ms', easing: 'cubic-bezier(.2,.8,.25,1)' } },
  { id: 'forest', name: 'Forest', description: 'Dense trees · forest trails · stump landings', material: 'forest', colors: { P1: 'Ivory', P2: 'Berry' }, motion: { duration: '380ms', easing: 'cubic-bezier(.2,.8,.25,1)' } },
  { id: 'buildings', name: 'Buildings', description: 'Raised buildings · roads · plaza landings', material: 'buildings', colors: { P1: 'Ivory', P2: 'Brick' }, motion: { duration: '380ms', easing: 'cubic-bezier(.2,.8,.25,1)' } },
  ...COLLECTIONS.map(set => ({
    id: set.id, name: set.name, description: set.detail, material: 'inlay',
    colors: { P1: 'Pearl', P2: 'Ruby' }, motion: { duration: '380ms', easing: 'cubic-bezier(.2,.8,.25,1)' },
  })),
] as const
export type SkinId = typeof SKINS[number]['id']

export const COIN_STYLES = [
  { id: 'classic', name: 'Classic coins', description: 'Sculpted discs · a smooth glide' },
  { id: 'animal', name: 'Animals', description: '3D cats · bounding steps and wagging tails' },
  { id: 'robot', name: 'Robots', description: '3D robots · mechanical marching steps' },
  { id: 'human', name: 'Humans', description: '3D people · walking arms and legs' },
  { id: 'bird', name: 'Birds', description: '3D birds · wingbeats and landing motion' },
  { id: 'skull', name: 'Skulls', description: '3D skulls · a hovering, swirling glide' },
  ...COLLECTIONS.map(set => ({ id: set.coin, name: set.title, description: set.motion })),
] as const
export type CoinStyle = typeof COIN_STYLES[number]['id']

/**
 * The game ships one look: the Woodland board with classic coins. Every other board and
 * coin stays in the code; set STYLE_CHOICE to true to bring back the Board & stones picker.
 */
export const STYLE_CHOICE: boolean = false
export const FIXED_SKIN: SkinId = 'wood'
export const FIXED_COIN: CoinStyle = 'classic'
