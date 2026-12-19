import { COLLECTIONS, type Collection } from './collections'
import type { SkinId } from './skins'

export interface SceneTheme {
  terrain: 'formal' | 'mountains' | 'volcano' | 'grass' | 'forest' | 'rocks' | 'beach' | 'city'
  route: 'inlay' | 'water' | 'lava' | 'stones' | 'trail' | 'sand' | 'road'
  landing: 'pedestal' | 'dock' | 'basalt' | 'stone' | 'stump' | 'island' | 'plaza'
  ground: string; edge: string; path: string; bank: string; pad: string; accent: string; vegetation: string
}
const inlaidBoards = Object.fromEntries<SceneTheme>(COLLECTIONS.map(set => [set.id, {
  ...set, terrain: 'formal', route: 'inlay', landing: 'pedestal', vegetation: set.ornament,
} satisfies SceneTheme])) as Record<Collection['id'], SceneTheme>

export const SCENE_THEMES: Record<SkinId, SceneTheme> = {
  ...inlaidBoards,
  manuscript: { terrain:'formal', route:'inlay', landing:'pedestal', ground:'#af8246', edge:'#684528', path:'#efd39a', bank:'#75502e', pad:'#d6b77b', accent:'#f7dfa4', vegetation:'#aa8746' },
  classic: { terrain:'formal', route:'inlay', landing:'pedestal', ground:'#d5dfcf', edge:'#8d9f89', path:'#7c9376', bank:'#b2c1a7', pad:'#e8ecdc', accent:'#c6d7b9', vegetation:'#92a582' },
  wood: { terrain:'formal', route:'inlay', landing:'pedestal', ground:'#b99057', edge:'#64492f', path:'#654729', bank:'#d3b077', pad:'#d7b481', accent:'#e6c593', vegetation:'#936d42' },
  glass: { terrain:'formal', route:'inlay', landing:'pedestal', ground:'#235448', edge:'#10342e', path:'#addcc0', bank:'#386859', pad:'#608e79', accent:'#cfefd4', vegetation:'#4b8d71' },
  water: { terrain:'mountains', route:'water', landing:'dock', ground:'#839d79', edge:'#526d5b', path:'#399db9', bank:'#b4b59d', pad:'#b48e62', accent:'#c5edeb', vegetation:'#547458' },
  mountains: { terrain:'mountains', route:'water', landing:'dock', ground:'#9aac97', edge:'#607567', path:'#4cadd0', bank:'#b9c8bc', pad:'#c3ab80', accent:'#e4f1ed', vegetation:'#687f6a' },
  lava: { terrain:'volcano', route:'lava', landing:'basalt', ground:'#393e45', edge:'#202a30', path:'#fc7626', bank:'#202b30', pad:'#53616a', accent:'#ffb452', vegetation:'#3a4046' },
  grass: { terrain:'grass', route:'stones', landing:'stone', ground:'#7ca854', edge:'#466b3c', path:'#c5c1a2', bank:'#657348', pad:'#ded7b9', accent:'#d9e78c', vegetation:'#86b94c' },
  trees: { terrain:'forest', route:'trail', landing:'stump', ground:'#8ba667', edge:'#4e7342', path:'#cbb78b', bank:'#7f8855', pad:'#d3b07e', accent:'#e4d5a6', vegetation:'#5d8e49' },
  forest: { terrain:'forest', route:'trail', landing:'stump', ground:'#496f46', edge:'#2a4c36', path:'#b7a17a', bank:'#5a7648', pad:'#c7a06a', accent:'#c3d68b', vegetation:'#326c48' },
  rocks: { terrain:'rocks', route:'stones', landing:'stone', ground:'#a6a994', edge:'#6b7569', path:'#d4cfb6', bank:'#8b9381', pad:'#e3dcc4', accent:'#d7caaa', vegetation:'#7d8b64' },
  beach: { terrain:'beach', route:'sand', landing:'island', ground:'#3da9b8', edge:'#227786', path:'#edd5a0', bank:'#e7efe0', pad:'#f2dda9', accent:'#e8faf1', vegetation:'#5e9f69' },
  buildings: { terrain:'city', route:'road', landing:'plaza', ground:'#9fab9d', edge:'#667b74', path:'#657780', bank:'#c4c9ba', pad:'#ddd9c5', accent:'#f0e3b8', vegetation:'#638769' },
}
