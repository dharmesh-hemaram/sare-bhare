/** Each set pairs a board and a miniature. Neither choice affects a player's moves. */
function set<const B extends string, const C extends string>(
  id:B, name:string, coin:C, title:string, detail:string, motion:string,
  palette:string, duration:number, note:number,
) {
  const [ground, edge, path, bank, pad, accent, ornament] = palette.split(' ').map(hex => '#' + hex)
  return { id, name, coin, title, detail, motion, duration, note, ground, edge, path, bank, pad, accent, ornament }
}

export const COLLECTIONS = [
  set('diwali','Diwali Night','diya','Diyas','Rangoli and brass inlay','A flickering glide','511344 230f34 ffb944 8a3429 70214d ffdb80 ef5670',680,523),
  set('corsair','Pirate Cove','ship','Galleons','Trade winds and treasure','Rocking under sail','0b697b 083748 f5cf80 694433 874a29 ffe0a0 42c4b8',860,294),
  set('orbit','Alien Orbit','rocket','Rockets','Starlight and docking bays','A jet-assisted leap','12173c 060c24 65f5ee 195184 203268 a8fffb 9776ff',800,740),
  set('sorcery','Dragon Court','dragon','Dragons','Amethyst and arcane seals','Banking on swept wings','362063 180d37 f0c4ff 8552c1 311752 ffdf88 c777ff',940,185),

  set('frost','Polar Drift','penguin','Penguins','Sea ice and snowflakes','A quick side-to-side waddle','478cc4 183764 ebffff 276ca0 305482 c2ffff a1dafa',740,622),
  set('reef','Coral Reef','octopus','Octopuses','Coral fans and pearls','Pulsing tentacles','103b67 081537 81ead3 1c827d 264978 ffd49e eb6c77',820,392),
  set('sugar','Candy Lane','sweet','Wrapped sweets','Mint icing and sprinkles','A bouncing twist','d68494 892c58 fff6bb c4466c b43164 fff1c6 83dfd8',610,880),
  set('winter','Christmas Eve','snowman','Snowmen','Snow-dusted pine and holly','A gentle snowy hop','145044 092b2b ffe9ae 86413b 962538 ffe1a3 e65954',760,659),

  set('nile','Nile Temple','mummy','Mummies','Sun disks and lapis tiles','A bandaged shuffle','bb7a3e 472821 103f58 714322 133855 ffd986 29babe',830,220),
  set('regal','Royal Marble','crown','Crowns','Malachite and gold veins','A measured royal bow','15554a 092b2a f9d392 6f512d 174039 ffe7ac 4ca08b',640,494),
  set('agra','Taj Gardens','lotus','Lotuses','Marble domes and fountains','Petals open on landing','e5ccab 855f49 077b86 b18454 195565 ffe1a3 d75b72',900,587),
  set('fort','Iron Bastion','hammer','Hammers','Stone ramparts and steel','A heavy arcing strike','45444c 191c2a ffb659 643932 373340 ffde81 b87844',710,147),

  set('neon','Disco Pulse','visor','Masked heroes','Neon rails and mirror tiles','A swift dash','20104c 100e2d 53e7ff 1754a1 2c125c ff68d5 7f64ff',490,831),
  set('haunt','Haunted Hollow','pumpkin','Pumpkins','Cobwebs and candlelight','A spooky tumble','291d39 140e22 ffa03c 752e33 602945 ffc456 bb6bdf',730,247),
  set('loom','Indigo Loom','ninja','Ninjas','Stitched silk and woven stars','A spinning vault','224574 122647 f1cc94 873944 852b46 ffe3a2 63bcae',650,349),
  set('fair','Balloon Fair','balloon','Balloons','Bunting and sunbursts','Drifting on the breeze','347e9d 183b64 ffe191 9d4740 bc404d fff4bb ee8776',950,698),

  set('oval','Cricket Oval','cricket','Cricket balls','Mown grass and boundary ropes','A rising delivery','287451 0a402e fff0c0 3b512f 19573d ffeab6 9fce63',570,330),
  set('rain','Monsoon Lake','boat','Paper boats','Rain ripples and water lilies','A bobbing sail','28537c 122a51 a0f1ff 3c7993 20426d d5ffff 7abb9a',870,440),
  set('lanterns','Lantern Walk','lantern','Sky lanterns','Silk lights and gilded clouds','A warm rising swirl','871d30 410f27 ffca58 862625 731b32 ffdf88 f97a36',890,554),
  set('fjord','Viking Fjord','viking','Viking helms','Runes and northern lights','A shield-wall stride','214253 0d263c 8ce2ca 266267 26394b f6c681 56c59f',770,196),
] as const

export type Collection = typeof COLLECTIONS[number]
export function boardSet(id:string) { return COLLECTIONS.find(item => item.id === id) }
export function coinSet(id:string) { return COLLECTIONS.find(item => item.coin === id) }
